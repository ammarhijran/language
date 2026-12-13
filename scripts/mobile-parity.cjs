// Exercise the built app over two simulated Capacitor bridges. No phone,
// credentials or network required. Set PARITY_SHOTS to keep screenshots.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { mkdirSync, readFileSync, readdirSync, statSync } = require('node:fs');
const path = require('node:path');
const site = 'https://verbuzo.invalid';
const output = process.env.PARITY_SHOTS;
const locales = ['tr-TR', 'uk-UA', 'ja-JP', 'ar-SA', 'ar-EG'];
const bundles = { ios: 'ios/App/App', android: 'android/app/src/main/assets' };
const root = path.join(__dirname, '..');
const phones = {
  ios: { width: 430, height: 932, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' },
  android: { width: 412, height: 915, ua: 'Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36' },
};

function verifyBundle(os) {
  const native = path.join(root, bundles[os]);
  const config = JSON.parse(readFileSync(path.join(native, 'capacitor.config.json')));
  assert.equal(config.appId, 'com.ammarmahdi.lisan');
  assert.equal(config.loggingBehavior, 'none');
  assert.equal(config.android.allowMixedContent, false);
  assert.ok(!config.server?.url);
  const classes = os === 'ios' ? config.packageClassList
    : JSON.parse(readFileSync(path.join(native, 'capacitor.plugins.json'))).map(p => p.classpath.split('.').at(-1));
  for (const name of ['AppPlugin', 'FilesystemPlugin', 'LocalNotificationsPlugin', 'SharePlugin', 'PreferencesPlugin',
    'SplashScreenPlugin', 'KeepAwakePlugin', 'SpeechRecognition', 'TextToSpeechPlugin']) assert.ok(classes.includes(name), os + ' needs ' + name);
  const web = path.join(root, 'www');
  const files = readdirSync(web, { recursive: true }).filter(f => statSync(path.join(web, f)).isFile());
  for (const file of files) {
    const source = readFileSync(path.join(web, file));
    assert.ok(source.equals(readFileSync(path.join(native, 'public', file))), os + ' differs at ' + file);
  }
  console.log(os, files.length, 'matching bundled files and all nine Capacitor plugins');
}

function bridge({ os, locales }) {
  if (!sessionStorage.getItem('seeded')) localStorage.setItem('lisan:v1', JSON.stringify({
    settings: { onboarded: true, autoplay: false, lang: 'tr', gameOn: false }, progress: {
      tr: { fav: { [os === 'ios' ? 'merhaba' : 'selam']: { last: 100 } } },
    }, game: {},
  }));
  sessionStorage.setItem('seeded', '1');
  const voices = locales.map(lang => ({ lang, name: lang, voiceURI: lang, localService: true }));
  voices.push({ lang: 'tr-TR', name: 'Online Turkish', voiceURI: 'tr-network', localService: false });
  voices.push({ lang: 'ar-EG', name: 'Second Egyptian', voiceURI: 'eg2', localService: true });
  const events = new Map();
  const mock = window.mock = {
    mic: 'denied', notify: 'denied', starts: 0, stops: 0, clips: 0, released: 0, pending: {},
    emit(event, detail) { for (const fn of events.get(event) || []) fn(detail); },
    background() { this.emit(os === 'ios' ? 'pause' : 'appStateChange', { isActive: false }); },
  };
  navigator.mediaDevices.getUserMedia = async () => ({
    getTracks: () => [{ stop() { mock.released++; } }],
  });
  window.MediaRecorder = class {
    start() { this.state = 'recording'; mock.clips++; }
    stop() { this.state = 'inactive'; queueMicrotask(() => this.onstop()); }
  };
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => os,
    PluginHeaders: ['App', 'Preferences', 'LocalNotifications', 'TextToSpeech', 'SpeechRecognition',
      'SystemBars', 'SplashScreen', 'KeepAwake', 'Filesystem', 'Share'].map(name => ({ name })),
    addListener(_, event, fn) {
      if (!events.has(event)) events.set(event, new Set());
      events.get(event).add(fn);
      return { remove: () => events.get(event).delete(fn) };
    },
    async nativePromise(plugin, method, opts) {
      switch (plugin + '.' + method) {
        case 'SystemBars.setStyle': mock.bars = opts.style; break;
        case 'TextToSpeech.getSupportedVoices': return { voices };
        case 'TextToSpeech.speak': mock.voice = voices[opts.voice]?.voiceURI; mock.rate = opts.rate; break;
        case 'SpeechRecognition.available': return { available: true };
        case 'SpeechRecognition.getSupportedLanguages': return { languages: locales };
        case 'SpeechRecognition.checkPermissions': return { speechRecognition: 'prompt' };
        case 'SpeechRecognition.requestPermissions':
          if (mock.mic === 'pending') return new Promise(resolve => { mock.allow = () => resolve({ speechRecognition: 'granted' }); });
          return { speechRecognition: mock.mic };
        case 'SpeechRecognition.start':
          mock.starts++;
          return new Promise(resolve => { mock.respond = () => resolve({ matches: ['test'] }); });
        case 'SpeechRecognition.stop': mock.stops++; break;
        case 'LocalNotifications.checkPermissions':
        case 'LocalNotifications.requestPermissions': return { display: mock.notify };
        case 'LocalNotifications.getPending': return { notifications: Object.values(mock.pending) };
        case 'LocalNotifications.schedule': for (const n of opts.notifications) mock.pending[n.id] = n; break;
        case 'LocalNotifications.cancel': for (const n of opts.notifications) delete mock.pending[n.id]; break;
        case 'Filesystem.writeFile': mock.file = opts; return { uri: 'file:///cache/' + opts.path };
        case 'Share.share': mock.share = opts; break;
        case 'Preferences.set': sessionStorage.setItem('mirror', opts.value); break;
        case 'Preferences.get': return { value: sessionStorage.getItem('mirror') };
        case 'Preferences.remove':
          if (mock.locked) throw new Error('synthetic storage error');
          sessionStorage.removeItem('mirror');
          break;
      }
      return {};
    },
  };
}

async function check(browser, os) {
  verifyBundle(os);
  const { width, height, ua } = phones[os];
  const ctx = await browser.newContext({
    viewport: { width, height }, userAgent: ua, isMobile: true, hasTouch: true,
    serviceWorkers: 'block', reducedMotion: 'reduce', colorScheme: 'light',
  });
  const p = await ctx.newPage();
  const problems = [];
  const screens = {};
  p.setDefaultTimeout(15000);
  p.on('pageerror', error => problems.push(error.message));
  await p.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== site) { problems.push(url.origin); return route.abort(); }
    return route.fulfill({ path: path.join(root, bundles[os], 'public', url.pathname === '/' ? 'index.html' : url.pathname) });
  });
  await p.addInitScript(bridge, { os, locales });
  const button = name => p.getByRole('button', { name, exact: true }).first();
  const go = async route => {
    await p.goto(site + '/#/' + route);
    await p.locator('#boot').waitFor({ state: 'detached' });
    await p.waitForFunction(() => window.__lisanBooted && document.querySelector('#view > *'));
    await p.evaluate(() => document.fonts.ready);
    assert.doesNotMatch(await p.locator('#view').innerText(), /something went wrong|page not found/i);
  };
  const shot = async name => {
    screens[name] = await p.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      const panel = document.querySelector('.panel-body');
      if (document.documentElement.scrollWidth > innerWidth + 1 ||
          (panel && panel.scrollWidth > panel.clientWidth + 1)) throw Error(location.hash + ' overflows');
      return {
        title: document.querySelector('.panel-title, #view h1')?.textContent,
        tabs: [...document.querySelectorAll('.tabbar a')].map(a => a.hash),
        colors: ['--bg', '--surface', '--action'].map(k => style.getPropertyValue(k).trim()),
        background: getComputedStyle(document.body).backgroundColor,
      };
    });
    if (output) await p.screenshot({ path: path.join(output, os + '-' + name + '.png'), animations: 'disabled' });
  };

  for (const route of ['', 'learn', 'practice', 'phrases', 'me']) {
    await go(route);
    await shot(route || 'home');
  }
  assert.deepEqual(screens.home.tabs, ['#/', '#/learn', '#/practice', '#/phrases', '#/me']);
  await go('settings/display');
  await p.locator('[data-preset="deep-sea"]').click();
  await p.waitForFunction(() => mock.bars === 'DARK');
  await shot('appearance');
  assert.equal(screens.appearance.colors[2], '#54d0bd');
  await go('settings/audio');
  await p.locator('#voice').selectOption('tr-network');
  await p.waitForFunction(() => mock.voice === 'tr-network');
  await ctx.setOffline(true);
  await p.getByText(/Saved voice unavailable/).waitFor();
  await p.locator('#voice-test').click();
  await p.waitForFunction(() => mock.voice === 'tr-TR');
  await shot('offline-audio');
  await p.reload();
  await p.locator('#boot').waitFor({ state: 'detached' });
  await p.getByText(/Saved voice unavailable/).waitFor();
  assert.equal(await p.locator('#voice').inputValue(), 'tr-network');
  await go('speak/drill');
  await p.getByText(/speaking scores usually need internet/).waitFor();
  await ctx.setOffline(false);
  const mic = button('Speak now');
  await mic.click();
  await p.getByText(/Microphone or speech recognition access is off/).waitFor();
  await p.evaluate(() => { mock.mic = 'pending'; });
  await mic.click();
  await p.waitForFunction(() => !!mock.allow);
  await button('Next').click();
  await p.evaluate(() => { mock.allow(); mock.mic = 'granted'; });
  await mic.click();
  await p.waitForFunction(() => mock.starts === 1);
  await p.evaluate(() => { mock.background(); mock.respond(); });
  await mic.waitFor();
  assert.equal(await p.evaluate(() => mock.stops), 1);
  assert.equal(await p.locator('.speak-result:visible').count(), 0);
  await button('Record myself').click();
  await p.locator('.recording').waitFor();
  await p.evaluate(() => mock.background());
  await button('Record myself').waitFor();
  assert.equal(await p.evaluate(() => mock.released), 1);
  assert.equal(await button('Mine').count(), 0);

  await go('settings/reminder');
  const toggle = p.locator('#set-group-reminder input[type=checkbox]');
  await toggle.click();
  await p.getByText(/Allow notifications for Verbuzo/).waitFor();
  assert.equal(await toggle.isChecked(), false);
  await p.evaluate(() => { mock.notify = 'granted'; });
  await toggle.click();
  await p.getByText(/reminders scheduled at/).waitFor();
  await shot('reminders');
  const pending = await p.evaluate(() => Object.values(mock.pending));
  assert.ok([13, 14].includes(pending.length));
  await toggle.click();
  await p.getByText('Reminders off.').waitFor();
  assert.equal(await p.evaluate(() => Object.keys(mock.pending).length), 0);

  await p.evaluate(n => mock.emit('localNotificationActionPerformed', { actionId: 'tap', notification: n }), pending[0]);
  await p.waitForURL('**/#/review');

  for (const code of ['uk', 'ja', 'ar']) {
    await go('language');
    await p.locator('.lang-card').filter({ has: p.locator('[lang=' + code + ']') }).click();
    await p.waitForURL('**/#/');
    await p.locator('.lang-pill [lang=' + code + ']').waitFor();
    await p.locator('#boot').waitFor({ state: 'detached' });
    await go('settings/audio');
    await p.locator('#voice-test').click();
    await p.waitForFunction(code => mock.voice?.startsWith(code + '-'), code);
    if (code === 'ar') {
      await p.locator('#voice-eg').selectOption('eg2');
      await p.waitForFunction(() => mock.voice === 'eg2');
      await p.locator('#voice-test').click();
      await p.waitForFunction(() => mock.voice === 'ar-SA');
      await shot('arabic-audio');
    }
  }

  await go('sync');
  const code = p.getByLabel('Your sync code');
  await button('Create sync code').click();
  assert.match(await code.inputValue(), /^LISAN1\.-\./);
  await p.locator('#send-pass').fill('synthetic test only');
  assert.equal(await code.count(), 0);
  await button('Create a new code').click();
  const encrypted = await code.inputValue();
  assert.match(encrypted, /^LISAN1\.ek\./);
  await button('Save as file').click();
  await p.waitForFunction(() => !!mock.share);
  assert.ok(await p.evaluate(() => mock.share.files[0] === 'file:///cache/' + mock.file.path &&
    mock.file.path.startsWith('verbuzo-exports/') && mock.file.data.startsWith('LISAN1.ek.')));
  await p.locator('.sync input[type=file]').setInputFiles({ name: 'large.txt', mimeType: 'text/plain', buffer: Buffer.alloc(6 * 1024 * 1024) });
  await p.locator('.sync-preview .sync-error').waitFor();
  assert.equal(await p.locator('#recv-pass').inputValue(), '');
  async function receive(otherCode) {
    await p.getByLabel('Sync code from your other device').fill(otherCode);
    await p.locator('#recv-pass').fill('synthetic test only');
    await button('Check code').click();
    // Exercise both save paths. Preferences survives the simulated relaunch.
    if (os === 'ios') await p.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (this === localStorage && key === 'lisan:v1') throw new DOMException('Full', 'QuotaExceededError');
        return set.call(this, key, value);
      };
    });
    await button('Merge into this device').click();
    await p.locator('.sync-done').waitFor();
    if (os === 'ios') {
      assert.equal(await p.evaluate(() => localStorage.getItem('lisan:v1')), null);
      await p.reload();
      await p.waitForFunction(() => window.__lisanBooted);
    }
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('lisan:v1')));
    assert.deepEqual(Object.keys(saved.progress.tr.fav).sort(), ['merhaba', 'selam']);
    assert.equal(saved.settings.lang, 'ar');

    await go('settings/delete');
    await p.evaluate(() => { mock.locked = true; });
    p.once('dialog', dialog => dialog.accept());
    await button('Erase all data').click();
    await button('Retry erasing data').waitFor();
    assert.ok(p.url().endsWith('/settings/delete'), 'failed erasure did not reload into a blank profile');
    await p.evaluate(() => { mock.locked = false; });
    await button('Retry erasing data').click();
    await p.waitForURL('**/#/welcome');
    await p.locator('#view > *').first().waitFor();
    assert.equal(await p.evaluate(() => localStorage.getItem('lisan:v1')?.includes('merhaba') || false), false);
    assert.equal(await p.evaluate(() => sessionStorage.getItem('mirror')?.includes('merhaba') || false), false);
    assert.deepEqual(problems, []);
    await ctx.close();
    console.log(os, width + 'x' + height, 'navigation, themes, offline relaunch, all course voices, microphone, reminders, encrypted transfer and erase retry passed');
  }
  return { screens, encrypted, receive };
}

(async () => {
  if (output) mkdirSync(output, { recursive: true });
  const browser = await chromium.launch();
  try {
    const [ios, android] = await Promise.all([check(browser, 'ios'), check(browser, 'android')]);
    await ios.receive(android.encrypted);
    await android.receive(ios.encrypted);
    assert.deepEqual(ios.screens, android.screens);
    console.log('Matching screen titles, tab destinations and theme colors on both simulated bridges.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
