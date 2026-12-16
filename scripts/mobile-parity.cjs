// Exercise the built app over two simulated Capacitor bridges. No phone,
// credentials or network required. Set PARITY_SHOTS to keep screenshots.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const { mkdirSync, readFileSync, readdirSync, statSync } = require('node:fs');
const path = require('node:path');
const site = 'https://verbuzo.invalid';
const engine = process.env.MOBILE_BROWSER ?? 'chromium';
const output = process.env.PARITY_SHOTS;
const locales = ['tr-TR', 'uk-UA', 'ja-JP', 'ar-SA', 'ar-EG'];
const bundles = { ios: 'ios/App/App', android: 'android/app/src/main/assets' };
const root = path.join(__dirname, '..');
const commonViewport = { width: 390, height: 844 };
const tabs = ['', 'learn', 'practice', 'phrases', 'me'];
const phones = {
  ios: { width: 430, height: 932, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' },
  android: { width: 412, height: 915, ua: 'Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36' },
};

function verifyBundle(os) {
  const native = path.join(root, bundles[os]);
  const config = JSON.parse(readFileSync(path.join(native, 'capacitor.config.json')));
  assert.equal(config.appId, 'com.ammarmahdi.lisan');
  assert.equal(config[os]?.loggingBehavior ?? config.loggingBehavior, 'none');
  assert.equal(config.android.allowMixedContent, false);
  assert.equal(config[os]?.webContentsDebuggingEnabled, false);
  assert.ok(!config.server?.url);
  const classes = os === 'ios' ? config.packageClassList
    : JSON.parse(readFileSync(path.join(native, 'capacitor.plugins.json'))).map(p => p.classpath.split('.').at(-1));
  for (const name of ['AppPlugin', 'FilesystemPlugin', 'LocalNotificationsPlugin', 'SharePlugin', 'PreferencesPlugin',
    'SplashScreenPlugin', 'KeepAwakePlugin', 'SpeechRecognition', 'TextToSpeechPlugin', 'HapticsPlugin']) assert.ok(classes.includes(name), os + ' needs ' + name);
  const web = path.join(root, 'www');
  const files = readdirSync(web, { recursive: true }).filter(f => statSync(path.join(web, f)).isFile());
  for (const file of files) {
    const source = readFileSync(path.join(web, file));
    assert.ok(source.equals(readFileSync(path.join(native, 'public', file))), os + ' differs at ' + file);
  }
  console.log(os, files.length, 'matching bundled files and all ten Capacitor plugins');
}

function bridge({ os, locales, simulateOffline, fresh }) {
  if (!fresh && !sessionStorage.getItem('seeded')) localStorage.setItem('lisan:v1', JSON.stringify({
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
    mic: 'denied', notify: 'denied', starts: 0, stops: 0, spoken: 0, clips: 0, released: 0, pending: {},
    service: os === 'android' && !sessionStorage.getItem('noService'), checks: 0, prompts: 0,
    emit(event, detail) { for (const fn of events.get(event) || []) fn(detail); },
    active(isActive) { this.emit('appStateChange', { isActive }); },
    changeService(available) {
      this.service = available;
      this.active(true);
    },
    // Android onPause can occur before or without onStop. A permission
    // sheet can cause a temporary interruption on either platform.
    cover() { if (os === 'android') this.emit('pause'); else this.active(false); },
    background() { this.emit(os === 'ios' ? 'pause' : 'appStateChange', { isActive: false }); },
  };
  // WebKit can ignore assignments to the native getUserMedia method.
  const mediaDevices = {
    async getUserMedia() {
      const track = { enabled: true, stop() { mock.released++; } };
      if (mock.holdRecording) await new Promise(resolve => { mock.grantRecording = resolve; });
      return { getTracks: () => [track] };
    },
  };
  Object.defineProperty(navigator, 'mediaDevices', { value: mediaDevices });
  if (simulateOffline) {
    Object.defineProperty(navigator, 'onLine', { get: () => sessionStorage.getItem('mockOffline') !== '1' });
  }
  window.MediaRecorder = class {
    start() { this.state = 'recording'; mock.clips++; }
    stop() {
      this.state = 'inactive';
      queueMicrotask(() => {
        this.ondataavailable({ data: new Blob(['synthetic recording']) });
        this.onstop();
      });
    }
  };
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => os,
    PluginHeaders: ['App', 'Preferences', 'LocalNotifications', 'TextToSpeech', 'SpeechRecognition',
      'SystemBars', 'SplashScreen', 'KeepAwake', 'Filesystem', 'Share', 'Haptics'].map(name => ({ name })),
    addListener(_, event, fn) {
      if (!events.has(event)) events.set(event, new Set());
      events.get(event).add(fn);
      // Simulate one action held by the native plugin until the web listener subscribes.
      if (event === 'localNotificationActionPerformed') {
        const pending = sessionStorage.getItem('launchAction');
        if (pending) {
          sessionStorage.removeItem('launchAction');
          queueMicrotask(() => fn(JSON.parse(pending)));
        }
      }
      return { remove: () => events.get(event).delete(fn) };
    },
    async nativePromise(plugin, method, opts) {
      switch (plugin + '.' + method) {
        case 'SystemBars.setStyle': mock.bars = opts.style; break;
        case 'TextToSpeech.getSupportedVoices': return { voices };
        case 'TextToSpeech.speak':
          mock.spoken++;
          mock.voice = voices[opts.voice]?.voiceURI;
          mock.rate = opts.rate;
          if (mock.holdModel) return new Promise(resolve => { mock.finishModel = resolve; });
          break;
        // The phone's default locale can be unavailable while the course works.
        case 'SpeechRecognition.available': mock.checks++; return { available: mock.service };
        case 'SpeechRecognition.getSupportedLanguages': return { languages: mock.languages ?? locales };
        case 'SpeechRecognition.checkPermissions': return { speechRecognition: 'prompt' };
        case 'SpeechRecognition.requestPermissions':
          mock.prompts++;
          if (mock.mic === 'pending') return new Promise(resolve => { mock.allow = () => resolve({ speechRecognition: 'granted' }); });
          return { speechRecognition: mock.mic };
        case 'SpeechRecognition.start':
          if (mock.noInput) throw new Error(os === 'ios' ? 'audio-capture' : 'Audio recording error');
          mock.starts++;
          return new Promise(resolve => { mock.respond = () => resolve({ matches: ['test'] }); });
        case 'SpeechRecognition.stop': mock.stops++; break;
        case 'LocalNotifications.checkPermissions':
        case 'LocalNotifications.requestPermissions': return { display: mock.notify };
        case 'LocalNotifications.getAll':
          if (opts.state !== 'SCHEDULED') throw new Error('Expected a pending reminder lookup');
          return { notifications: Object.values(mock.pending) };
        case 'LocalNotifications.schedule': for (const n of opts.notifications) mock.pending[n.id] = n; break;
        case 'LocalNotifications.cancel': for (const n of opts.notifications) delete mock.pending[n.id]; break;
        case 'Filesystem.writeFile': mock.file = opts; return { uri: 'file:///cache/' + opts.path };
        case 'Share.share': mock.share = opts; break;
        case 'Preferences.set': sessionStorage.setItem('mirror', opts.value); break;
        case 'Preferences.get':
          mock.reads = (mock.reads || 0) + 1;
          if (window.holdFirstRead) await window.holdFirstRead;
          if (sessionStorage.getItem('denyRead')) throw new Error('synthetic storage lock');
          return { value: sessionStorage.getItem('mirror') };
        case 'Preferences.remove':
          if (mock.locked) throw new Error('synthetic storage error');
          sessionStorage.removeItem('mirror');
          break;
      }
      return {};
    },
  };
}

async function openApp(browser, os, { width, height, ua, fresh = false }, desktop = false) {
  const ctx = await browser.newContext({
    viewport: { width, height }, userAgent: ua, isMobile: !desktop, hasTouch: !desktop,
    serviceWorkers: 'block', reducedMotion: 'reduce', colorScheme: 'light', locale: 'en-US', timezoneId: 'UTC',
  });
  const p = await ctx.newPage();
  const problems = [];
  p.setDefaultTimeout(15000);
  p.on('pageerror', error => problems.push(error.message));
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== site) { problems.push(url.origin); return route.abort(); }
    return route.fulfill({ path: path.join(root, bundles[os], 'public', url.pathname === '/' ? 'index.html' : url.pathname) });
  });
  // WebKit blocks even intercepted local assets during an offline reload.
  // Simulate connectivity across reloads while keeping the route restriction.
  const simulateOffline = engine === 'webkit';
  await p.addInitScript(bridge, { os, locales, simulateOffline, fresh });
  const setOffline = offline => {
    if (!simulateOffline) return ctx.setOffline(offline);
    return p.evaluate(value => {
      sessionStorage.setItem('mockOffline', value ? '1' : '0');
      window.dispatchEvent(new Event(value ? 'offline' : 'online'));
    }, offline);
  };
  const button = name => p.getByRole('button', { name, exact: true }).first();
  const go = async route => {
    await p.goto(site + '/#/' + route);
    await p.locator('#boot').waitFor({ state: 'detached' });
    await p.waitForFunction(() => window.__lisanBooted && document.querySelector('#view > :not([data-loading-view])'));
    await p.evaluate(() => document.fonts.ready);
    assert.doesNotMatch(await p.locator('#view').innerText(), /something went wrong|page not found/i);
  };
  async function chooseLanguage(code) {
    await go('language');
    await p.locator('.lang-card').filter({ has: p.locator('[lang=' + code + ']') }).click();
    await p.waitForURL('**/#/');
    await p.locator('.lang-pill [lang=' + code + ']').waitFor();
    await p.locator('#boot').waitFor({ state: 'detached' });
  }
  return { ctx, p, button, go, problems, setOffline, chooseLanguage };
}

const requestPractice = (p, detail = { action: 'practice', value: 0 }) => p.evaluate(detail => {
  const accepted = !window.dispatchEvent(new CustomEvent('watch-quick-action', { cancelable: true, detail }));
  if (accepted && (location.hash !== '#/practice' || !document.querySelector('#view .practice-modes'))) {
    throw Error('Watch received an acknowledgement before Practice was ready');
  }
  return accepted;
}, detail);

// The same spelling also appears in an Egyptian example. A word card
// must retain its own variety and pronunciation across every playback path.
async function checkEntryVoice(p, go) {
  const expectVoice = async (action, label) => {
    const before = await p.evaluate(() => mock.spoken);
    await action();
    await p.waitForFunction(n => mock.spoken > n, before);
    assert.equal(await p.evaluate(() => mock.voice), 'ar-SA', label);
  };
  await expectVoice(() => p.locator('#voice').selectOption('ar-SA'), 'explicit Standard Arabic');
  const autoplay = p.getByLabel('Play words automatically');
  await autoplay.check();
  for (const route of ['word/فرن', 'speak/drill/words/فرن']) {
    await expectVoice(() => go(route), 'autoplay ' + route);
    await expectVoice(() => p.locator('.audio-controls .primary').first().click(), 'replay ' + route);
  }
  await go('known/kitchen');
  await expectVoice(() => p.locator('.known-list .play[aria-label*="فُرْن"]').click(), 'known word');
  await go('settings/audio');
  await autoplay.uncheck();
  await expectVoice(() => p.locator('#voice').selectOption(''), 'restore Standard Arabic automatic');
  assert.equal(await p.locator('#voice-eg').inputValue(), 'eg2');
}

// An already completed recording stays local and replayable on the current
// card. Queued taps must not start private playback while the phone is covered.
async function checkPrivateReplay(browser, os, route) {
  const { ctx, p, go, button, problems } = await openApp(browser, os, phones[os]);
  try {
    await go(route);
    await p.evaluate(() => {
      mock.plays = mock.pauses = 0;
      window.Audio = class {
        async play() { mock.plays++; }
        pause() { mock.pauses++; }
      };
    });
    await button('Record myself').click();
    await p.locator('.recording').click();
    await p.waitForFunction(() => mock.plays === 1);
    const mine = button('Mine');
    const plays = () => p.evaluate(() => mock.plays);
    await p.evaluate(() => mock.cover());
    await mine.click();
    assert.equal(await plays(), 1, os + ' ' + route + ' covered');
    await p.evaluate(() => mock.active(true));
    await mine.click();
    assert.equal(await plays(), 2, 'a fresh tap works after returning');
    await p.evaluate(() => mock.background());
    await mine.click();
    assert.equal(await plays(), 2, os + ' ' + route + ' background');
    await p.evaluate(() => { mock.active(true); mock.holdRecording = true; });
    await button(route === 'speak/drill' ? 'Record myself' : 'Record again').click();
    await p.waitForFunction(() => !!mock.grantRecording);
    await mine.click();
    assert.equal(await plays(), 2, 'do not play the old take over a microphone request');
    await p.evaluate(() => { mock.cover(); mock.background(); mock.grantRecording(); });
    await p.waitForFunction(() => mock.released === 2);
    await p.evaluate(() => mock.active(true));
    await mine.click();
    assert.equal(await plays(), 3, 'an interrupted retry preserves the completed clip');
    // A visible WebView can lose input without any native lifecycle event.
    for (const change of ['blur', 'hidden']) {
      const prior = await p.evaluate(() => [mock.plays, mock.pauses]);
      await p.evaluate(change => {
        if (change === 'blur') {
          document.hasFocus = () => false;
          window.dispatchEvent(new Event('blur'));
        } else {
          Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        }
      }, change);
      await mine.click();
      assert.deepEqual(await p.evaluate(() => [mock.plays, mock.pauses]), [prior[0], prior[1] + 1],
        os + ' ' + route + ' must stop and reject playback on ' + change);
      await p.evaluate(() => {
        delete document.hasFocus;
        delete document.visibilityState;
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('focus'));
      });
      assert.equal(await plays(), prior[0], 'regaining focus stays silent');
      await mine.click();
      assert.equal(await plays(), prior[0] + 1, 'fresh playback after ' + change);
    }
    assert.deepEqual(problems, []);
  } finally {
    await ctx.close();
  }
}

async function check(browser, os) {
  verifyBundle(os);
  const { width, height } = phones[os];
  const { ctx, p, button, go, problems, setOffline, chooseLanguage } = await openApp(browser, os, phones[os]);
  const screens = {};
  const paired = new Map();
  const shot = async (name, compare = false) => {
    // A previous click can leave WebKit highlighting a native checkbox when
    // its label moves under the pointer. Compare both screens at rest.
    if (compare) await p.mouse.move(0, 0);
    await p.evaluate(() => document.fonts.ready);
    // Learn draws the trail in an animation frame after ResizeObserver.
    // Wait for all nodes and the next paint before comparing exact pixels.
    if (name === 'learn' && await p.locator('.topic-path').count()) {
      await p.waitForFunction(() => {
        const path = document.querySelector('.topic-path');
        const points = path?.querySelector('polyline')?.getAttribute('points');
        return points && points.trim().split(/\s+/).length === path.querySelectorAll('.path-node').length;
      });
      await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    }
    const screen = await p.evaluate(() => {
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
    if (!compare) screens[name] = screen;
    if (compare || output) {
      // The initial two phones have different sizes and saved words. Only
      // compare pixels when both phones have the same records and viewport.
      const filename = output && path.join(output, compare ? '' : 'devices', os + '-' + name + '.png');
      const png = await p.screenshot({ path: filename, animations: 'disabled', caret: 'hide' });
      if (compare) paired.set(name, png);
    }
  };

  for (const route of tabs) {
    await go(route);
    if (!route && os === 'android') assert.equal(await requestPractice(p), false, 'Apple Watch event is iOS only');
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
  await setOffline(true);
  await p.getByText(/Saved voice unavailable/).waitFor();
  await p.locator('#voice-test').click();
  await p.waitForFunction(() => mock.voice === 'tr-TR');
  await shot('offline-audio');
  if (os === 'android') await p.evaluate(() => sessionStorage.setItem('noService', '1'));
  await p.reload();
  await p.locator('#boot').waitFor({ state: 'detached' });
  await p.getByText(/Saved voice unavailable/).waitFor();
  assert.equal(await p.locator('#voice').inputValue(), 'tr-network');
  await go('speak/drill');
  if (os === 'android') {
    await p.locator('.mic-btn:disabled').waitFor();
    await p.getByText(/Speech recognition isn’t available on this device/).waitFor();
    await p.evaluate(() => {
      sessionStorage.removeItem('noService');
      mock.changeService(true);
    });
    await p.locator('.mic-btn:enabled').waitFor();
  } else {
    assert.equal(await p.evaluate(() => mock.checks), 0, 'the iPhone’s default locale cannot disable a course');
  }
  await p.getByText(/speaking scores usually need internet/).waitFor();
  assert.deepEqual(await p.evaluate(() => [mock.starts, mock.prompts]), [0, 0]);
  await setOffline(false);
  const mic = button('Speak now');
  await mic.click();
  await p.getByText(/Microphone or speech recognition access is off/).waitFor();
  await p.evaluate(() => { mock.mic = 'granted'; mock.noInput = true; });
  await mic.click();
  await p.getByText(/Microphone unavailable. Check your audio input/).waitFor();
  assert.equal(await mic.isEnabled(), true);
  assert.equal(await p.evaluate(() => mock.starts), 0);
  await p.evaluate(() => { mock.noInput = false; mock.mic = 'pending'; });
  await mic.click();
  await p.waitForFunction(() => !!mock.allow);
  await button('Next').click();
  await p.evaluate(() => { mock.allow(); mock.mic = 'granted'; });
  await p.evaluate(() => { delete mock.allow; mock.mic = 'pending'; });
  await mic.click();
  await p.waitForFunction(() => !!mock.allow);
  await p.evaluate(() => { mock.cover(); mock.allow(); mock.mic = 'granted'; });
  assert.equal(await p.evaluate(() => mock.starts), 0, 'permission must wait for activation');
  await p.evaluate(() => mock.active(true));
  await p.waitForFunction(() => mock.starts === 1);
  assert.equal(await requestPractice(p), false, 'watch cannot interrupt scoring');
  if (os === 'android') {
    await p.evaluate(() => mock.changeService(false));
    assert.equal(await button('Stop listening').isEnabled(), true);
    assert.equal(await p.evaluate(() => mock.stops), 0);
  }
  await p.evaluate(() => { mock.cover(); mock.respond(); });
  await mic.waitFor();
  if (os === 'android') assert.equal(await mic.isDisabled(), true);
  assert.equal(await p.evaluate(() => mock.stops), 1);
  assert.equal(await p.locator('.speak-result:visible').count(), 0);
  // Neither OS should accept a queued record action while inactive.
  await button('Record myself').click();
  assert.equal(await p.evaluate(() => mock.clips), 0);
  await p.evaluate(() => mock.active(true));
  await button('Record myself').click();
  await p.locator('.recording').waitFor();
  assert.equal(await requestPractice(p), false, 'watch cannot interrupt a recording');
  if (os === 'android') {
    await p.evaluate(() => mock.changeService(true));
    await p.locator('.mic-btn:enabled').waitFor();
    assert.equal(await p.evaluate(() => mock.released), 0, 'the comparison recorder stays active');
  }
  await p.evaluate(() => mock.background());
  await button('Record myself').waitFor();
  assert.equal(await p.evaluate(() => mock.released), 1);
  assert.equal(await button('Mine').count(), 0);
  await p.evaluate(() => mock.active(true));
  await p.evaluate(() => { mock.holdRecording = true; });
  await button('Record myself').click();
  await p.waitForFunction(() => !!mock.grantRecording);
  await p.evaluate(() => { mock.cover(); mock.grantRecording(); mock.holdRecording = false; });
  assert.equal(await p.evaluate(() => mock.clips), 1, 'a grant must wait for activation');
  await p.evaluate(() => mock.active(true));
  await p.locator('.recording').waitFor();
  await p.evaluate(() => mock.cover());
  await button('Record myself').waitFor();
  assert.equal(await p.evaluate(() => mock.released), 2);
  assert.equal(await button('Mine').count(), 0);
  await p.evaluate(() => mock.active(true));

  // A late model response after a lock must not play the learner's voice.
  await go('read/first-day-introduction/practice/repeat');
  await p.evaluate(() => {
    const Audio = window.Audio;
    mock.restoreAudio = () => { window.Audio = Audio; };
    mock.holdModel = true;
    mock.plays = mock.pauses = 0;
    window.Audio = class {
      async play() { mock.plays++; }
      pause() { mock.pauses++; }
    };
  });
  await button('Record myself').click();
  await p.locator('.read-recorder .recording').click();
  await p.waitForFunction(() => !!mock.finishModel);
  await p.evaluate(() => { mock.background(); mock.holdModel = false; mock.finishModel(); });
  await p.waitForFunction(() => document.querySelector('.read-recorder .speak-status').textContent === '');
  assert.equal(await p.evaluate(() => mock.plays), 0);
  await p.evaluate(() => mock.active(true));
  await button('Model, then mine').click();
  await p.waitForFunction(() => mock.plays === 1);
  await p.evaluate(() => mock.cover());
  await p.waitForFunction(() => mock.pauses === 1);
  await p.evaluate(() => mock.active(true));
  assert.equal(await p.evaluate(() => mock.plays), 1, 'resume must not replay a private clip');
  await button('Mine').click();
  await p.waitForFunction(() => mock.plays === 2);
  await button('Listen').click();
  await p.waitForFunction(() => mock.pauses === mock.plays);
  await p.evaluate(() => mock.restoreAudio());

  // Open the next settings sheet from the same underlying screen on both phones.
  await go('practice');
  const speaking = p.locator('.practice-modes button').filter({ hasText: 'Speaking' });
  await speaking.click();
  if (os === 'android') {
    await p.evaluate(() => mock.changeService(false));
    await p.locator('.practice-modes button.selected:disabled').waitFor();
    assert.equal(await button('Start').isDisabled(), true);
    await p.evaluate(() => mock.changeService(true));
    await p.locator('.practice-modes button.selected:enabled').waitFor();
    assert.equal(await speaking.getAttribute('aria-pressed'), 'true');
    assert.equal(await button('Start').isEnabled(), true);
  }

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
  assert.ok(pending.every(n => n.isExactNotification === false && n.extra.studyAt === n.schedule.at.toISOString()));
  await toggle.click();
  await p.getByText('Reminders off.').waitFor();
  assert.equal(await p.evaluate(() => Object.keys(mock.pending).length), 0);

  await p.evaluate(n => mock.emit('localNotificationActionPerformed', { actionId: 'tap', notification: n }), pending[0]);
  await p.waitForURL('**/#/review');

  for (const code of ['uk', 'ja', 'ar']) {
    await chooseLanguage(code);
    await go('settings/audio');
    await p.locator('#voice-test').click();
    await p.waitForFunction(code => mock.voice?.startsWith(code + '-'), code);
    if (code === 'ar') {
      // The Standard Arabic picker allows an explicit dialect. The Egyptian
      // picker still says Automatic and must play its own suggested voice.
      await p.locator('#voice').selectOption('eg2');
      await p.waitForFunction(() => mock.voice === 'eg2');
      assert.equal(await p.locator('#voice-eg').inputValue(), '');
      await p.locator('#voice-eg-test').click();
      await p.waitForFunction(() => mock.voice === 'ar-EG');
      await p.locator('#voice').selectOption('');
      await p.waitForFunction(() => mock.voice === 'ar-SA');
      await p.locator('#voice-eg').selectOption('eg2');
      await p.waitForFunction(() => mock.voice === 'eg2');
      await p.locator('#voice-test').click();
      await p.waitForFunction(() => mock.voice === 'ar-SA');
      await shot('arabic-audio');
      await checkEntryVoice(p, go);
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

    // Exercise the real two-way merge, then compare both apps with the same
    // display size and clock. Leave the pre-merge transfer and clocks untouched.
    await p.setViewportSize(commonViewport);
    await p.clock.setFixedTime(new Date('2026-11-18T12:00:00Z'));
    // Panels leave the page below them visible. Open from Home on both
    // phones rather than from differently scrolled transfer previews.
    await go('');
    await p.locator('.lang-pill [lang=ar]').waitFor();
    await go('settings/audio');
    await p.waitForFunction(() => document.querySelector('#voice-eg')?.value === 'eg2');
    await shot('arabic-audio', true);
    await chooseLanguage('tr');
    await go('phrases/saved');
    assert.deepEqual(await p.locator('.phrase-row .pr-main').evaluateAll(rows => rows.map(a => a.hash)),
      ['#/word/merhaba', '#/word/selam'], os + ' merged phrase order');
    await shot('phrases', true);
    const [savedChip, copy, share] = await Promise.all(['.saved-chip', '#saved-copy', '#saved-share']
      .map(selector => p.locator(selector).boundingBox()));
    assert.ok(savedChip.x >= 14, os + ' saved button is behind the scroll fade');
    assert.ok(share.x >= copy.x + copy.width + 12 || share.y >= copy.y + copy.height,
      os + ' copy and share need separate tap targets');
    await p.locator('.phrase-row .show-btn').first().click();
    await p.locator('.show-mode').waitFor();
    await shot('show-phrase', true);
    await checkDialogKeys(p, '.show-mode');
    if (os === 'android') {
      await p.locator('.phrase-row .show-btn').first().click();
      await p.locator('.show-mode').waitFor();
      await p.evaluate(() => mock.emit('backButton', { canGoBack: true }));
      await p.locator('.show-mode').waitFor({ state: 'detached' });
      assert.ok(p.url().endsWith('#/phrases/saved'));
    }
    await go('settings/display');
    await shot('appearance', true);
    await go('settings/audio');
    await setOffline(true);
    await p.getByText(/Saved voice unavailable/).waitFor();
    await shot('offline-audio', true);
    await setOffline(false);
    await go('settings/reminder');
    await shot('reminders', true);

    await p.setViewportSize({ width, height });
    // Pause with real merged progress. A damaged WebView and a transient
    // native read error must not turn a returning learner into a new one.
    await go('phrases/saved');
    await p.evaluate(() => mock.emit('pause'));
    await p.waitForFunction(() => sessionStorage.getItem('mirror') === localStorage.getItem('lisan:v1'));
    const previous = await p.evaluate(() => {
      sessionStorage.setItem('denyRead', '1');
      localStorage.setItem('lisan:v1', '{damaged');
      return sessionStorage.getItem('mirror');
    });
    assert.ok(previous?.includes('merhaba'));
    await p.reload();
    await p.getByText(/couldn’t check your saved progress/).waitFor();
    assert.equal(await p.locator('#view > *').count(), 0);
    assert.equal(await p.evaluate(() => sessionStorage.getItem('mirror')), previous);
    await p.evaluate(() => sessionStorage.removeItem('denyRead'));
    await p.locator('#boot-retry').click();
    await p.locator('#boot').waitFor({ state: 'detached' });
    assert.deepEqual(await p.locator('.phrase-row .pr-main').evaluateAll(rows => rows.map(a => a.hash)),
      ['#/word/merhaba', '#/word/selam'], os + ' progress after storage recovery');
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('lisan:v1')).settings.lang), 'tr');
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
    // A real erase takes both apps back to first launch. Exercise the
    // unseeded setup steps and the five light-theme tabs from a clean profile.
    await p.setViewportSize(commonViewport);
    await p.locator('#boot').waitFor({ state: 'detached' });
    await p.locator('#welcome-lang').waitFor();
    assert.equal(await requestPractice(p), false, 'watch cannot skip setup');
    await shot('welcome', true);
    for (const step of ['goal', 'sound', 'start']) {
      await button('Continue').click();
      await p.waitForURL('**/#/welcome/' + step);
      if (step === 'goal') await p.locator('.welcome .choice-grid').waitFor();
      if (step === 'sound') await p.getByText(/voice ready:/).waitFor();
      await shot('welcome-' + step, true);
    }
    await button('Look around first').click();
    await p.waitForURL('**/#/');
    await p.locator('.lang-pill [lang=tr]').waitFor();
    for (const route of tabs) {
      await go(route);
      await shot(route === 'phrases' ? 'trip-essentials' : route || 'home', true);
    }

    // A wrapped audio player used to cover the Japanese glossary at this
    // text size. Exercise the actual touch target on both native bundles.
    await p.setViewportSize({ width: 320, height: 780 });
    await go('settings/display');
    await p.locator('#set-textSize').selectOption('xl');
    for (const [code, story] of [['ja', 'ja-new-neighbour'], ['ar', 'the-new-neighbour']]) {
      await chooseLanguage(code);
      await go('read/' + story);
      assert.equal(await p.locator('html').getAttribute('data-text-size'), 'xl');
      const items = p.locator('button.read-gloss-item');
      await items.first().waitFor();
      for (const item of [items.first(), items.last()]) {
        await item.tap();
        await p.locator('.sheet .sheet-close').tap();
        await p.locator('.sheet').waitFor({ state: 'detached' });
      }
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        os + ' ' + code + ' reader overflow with extra large text');
    }

    // Test both packaged phone bridges with the large type and narrow viewport still active.
    await chooseLanguage('ja');
    await checkJapaneseInput(p, go);
    assert.deepEqual(problems, []);
    await ctx.close();
    console.log(os, width + 'x' + height, 'navigation, themes, offline relaunch, all course voices, microphone, reminders, encrypted transfer, storage recovery, erase retry, Japanese composition and extra large reader controls passed');
  }
  return { screens, paired, encrypted, receive };
}

async function checkDialogKeys(p, selector) {
  const dialog = p.locator(selector);
  const before = p.url();
  const accepted = await p.evaluate(() => {
    const escape = flags => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...flags });
      if (flags.keyCode) Object.defineProperty(event, 'keyCode', { value: flags.keyCode });
      return document.activeElement.dispatchEvent(event);
    };
    const ime = [escape({ isComposing: true }), escape({ keyCode: 229 })];
    document.hasFocus = () => false;
    const blurred = escape({});
    mock.emit('backButton', { canGoBack: true });
    delete document.hasFocus;
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    const hidden = escape({});
    delete document.hidden;
    mock.cover();
    const covered = escape({});
    mock.emit('backButton', { canGoBack: true });
    mock.active(true);
    return { ime, blurred, hidden, covered, held: escape({ repeat: true }) };
  });
  assert.deepEqual(accepted, { ime: [true, true], blurred: false, hidden: false, covered: false, held: false });
  assert.ok(await dialog.isVisible());
  assert.equal(p.url(), before);
  await p.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
}

// Simulate the two orders of candidate confirmation, including WebKit's
// unflagged Enter after compositionend. Only a second, ordinary Enter submits.
async function checkJapaneseInput(p, go) {
  const recent = () => p.evaluate(() => JSON.parse(localStorage.getItem('lisan:nav') || '{}').recent?.ja || []);
  for (const [route, selector] of [['search', '.search-view'], ['phrases', '.phrasebook']]) {
    await go(route);
    const field = p.locator(selector + ' .search-bar input');
    await field.focus();
    const before = await recent();
    const url = p.url();
    await field.evaluate(input => {
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      input.value = 'にほんご';
      input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    });
    await p.waitForTimeout(220); // Longer than the search debounce.
    assert.equal(p.url(), url, route + ' must not route partial text');
    assert.deepEqual(await recent(), before);
    assert.ok(await field.evaluate(input => document.activeElement === input));
    await field.evaluate(input => {
      input.value = '日本語';
      input.dispatchEvent(new CompositionEvent('compositionend', { data: input.value, bubbles: true }));
      input.dispatchEvent(new InputEvent('input', { bubbles: true }));
      const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
      Object.defineProperty(key, 'keyCode', { value: 229 });
      input.dispatchEvent(key);
    });
    assert.ok(await field.evaluate(input => document.activeElement === input));
    assert.deepEqual(await recent(), before);
    await field.press('Enter');
    assert.ok(await field.evaluate(input => document.activeElement !== input));
    assert.ok(decodeURIComponent(p.url()).endsWith('/日本語'));
    await p.locator(selector + ' .phrase-row').filter({ hasText: '日本語' }).first().waitFor();
    assert.deepEqual(await recent(), ['日本語']);
  }
}

// Resize the same scene. Keep phone comparison images independent of these
// synthetic tablet and pointer checks, which use the packaged iOS assets.
async function checkWindows(browser, desktop) {
  const model = desktop ? 'mac' : 'ipad';
  const profile = desktop
    ? { width: 1440, height: 900, ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15' }
    : { width: 744, height: 1133, ua: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' };
  const { ctx, p, go, button, problems, chooseLanguage } = await openApp(browser, 'ios', profile, desktop);
  const resize = async (width, height) => {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const error = await p.evaluate(() => {
      const menu = document.querySelector('.tabbar');
      const rail = menu.getBoundingClientRect();
      const content = document.querySelector('main').getBoundingClientRect();
      if (document.documentElement.scrollWidth > innerWidth + 1) return 'horizontal overflow';
      if (innerWidth >= 1000 && innerHeight >= 520) {
        if (rail.right > content.left || rail.left < 0) return 'column overlap';
      } else if (Math.abs(rail.bottom - innerHeight) > 1) return 'tabs off screen';
      if (menu.children.length !== 5) return 'missing tabs';
      for (const link of menu.children) {
        const box = link.getBoundingClientRect();
        const middle = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        if (!link.contains(middle) || box.height < 48 || box.width < 48) return link.hash + ' unreachable';
      }
      return null;
    });
    assert.equal(error, null, model + ' ' + width + 'x' + height + ' ' + error);
  };
  try {
    await go('');
    const sizes = desktop
      ? [[1280, 800], [1024, 500], [780, 640], [1440, 900]]
      : [[320, 660], [744, 1133], [768, 1024], [820, 1180], [834, 1194], [1024, 1366], [1032, 1376], [1366, 1024]];
    for (const size of sizes) await resize(...size);
    if (output) await p.screenshot({ path: path.join(output, 'devices', model + '-home.png') });
    const open = p.locator('.top-settings');
    await open.focus();
    await p.keyboard.press('Enter');
    await p.locator('.panel').waitFor();
    assert.equal(await requestPractice(p), false, 'settings owns the window');
    await p.keyboard.press('Tab');
    assert.ok(await p.evaluate(() => !!document.activeElement.closest('.panel')));
    await checkDialogKeys(p, '.panel');
    await p.waitForFunction(() => document.activeElement.matches('.top-settings'));

    await p.locator('.top-search').click();
    const input = p.locator('.search-bar input');
    await input.fill('merhaba');
    await resize(320, 660);
    await resize(profile.width, profile.height);
    assert.equal(await input.inputValue(), 'merhaba');
    assert.equal(await requestPractice(p), false, 'cannot discard a search draft');
    await input.press('Enter');
    await p.locator('.search-results a[href="#/word/merhaba"]').first().waitFor();

    await go('read/first-day-introduction');
    for (const [w, h] of [[744, 1133], [1366, 1024]]) {
      await resize(w, h);
      await p.waitForFunction(expected => {
        const reader = document.querySelector('[style*="--read-bottom"]');
        return reader?.style.getPropertyValue('--read-bottom') === expected;
      }, w === 744 ? '64px' : '0px');
    }
    // An unsupported course language must leave the microphone closed.
    await go('speak/drill');
    await p.evaluate(() => { mock.languages = ['ja-JP']; });
    await button('Speak now').click();
    await p.getByText(/doesn’t support this language/).waitFor();
    assert.deepEqual(await p.evaluate(() => [mock.starts, mock.prompts]), [0, 0]);

    await chooseLanguage('ja');
    await checkJapaneseInput(p, go);
    assert.deepEqual(problems, []);
    console.log(model, 'resize, keyboard, Japanese composition, reading and missing course speech checked');
  } finally { await ctx.close(); }
}

async function checkReminderLaunch(browser, os) {
  const { ctx, p, go, problems } = await openApp(browser, os, phones[os]);
  try {
    await go('settings/reminder');
    await p.evaluate(() => { mock.notify = 'granted'; });
    await p.locator('#set-group-reminder input[type=checkbox]').click();
    await p.getByText(/reminders scheduled at/).waitFor();
    const notification = await p.evaluate(() => Object.values(mock.pending)[0]);
    assert.equal(notification.extra.route, '/review');

    // Restart from Home for each case. A previous hash must never satisfy the tap.
    for (const actionId of ['tap', null, 'dismiss']) {
      await p.evaluate(action => {
        history.replaceState(null, '', '/#/');
        if (action.actionId) sessionStorage.setItem('launchAction', JSON.stringify(action));
      }, { actionId, notification });
      await p.reload();
      await p.locator('#boot').waitFor({ state: 'detached' });
      if (actionId === 'tap') {
        await p.getByText('No words to review yet', { exact: true }).waitFor();
        assert.equal(new URL(p.url()).hash, '#/review');
      } else {
        await p.locator('.lang-pill [lang=tr]').waitFor();
        assert.equal(new URL(p.url()).hash, '#/');
      }
      assert.equal(await p.evaluate(() => sessionStorage.getItem('launchAction')), null);
    }
    assert.deepEqual(problems, []);
    console.log(os, 'retained study reminder opens Review, dismissal and ordinary restart stay on Home');
  } finally { await ctx.close(); }
}

async function checkHandsFreeInterrupt(browser, os) {
  const { ctx, p, go, problems } = await openApp(browser, os, phones[os]);
  try {
    await go('practice/handsfree/all');
    await p.evaluate(() => { mock.holdModel = true; });
    const player = p.locator('.hf-play');
    await player.click();
    await p.waitForFunction(() => !!mock.finishModel);
    const spoken = await p.evaluate(() => {
      mock.active(false);
      mock.finishModel();
      delete mock.finishModel;
      mock.active(true);
      return mock.spoken;
    });
    await p.getByText('Paused', { exact: true }).waitFor();
    assert.equal(await p.evaluate(() => mock.spoken), spoken);
    assert.match(await player.innerText(), /Continue/);
    await player.click();
    await p.waitForFunction(() => !!mock.finishModel);
    assert.equal(await p.evaluate(() => mock.spoken), spoken + 1);
    await player.click();
    await p.evaluate(() => mock.finishModel());
    assert.deepEqual(problems, []);
    console.log(os, 'hands-free interruption and explicit resume passed');
  } finally {
    await ctx.close();
  }
}

// A second import from a Playwright evaluation can itself start a second
// WebKit fetch. Mark evaluation of the requested module after all its imports
// have settled. Only this test context receives the extra line.
async function holdModule(ctx, os, file) {
  const gate = Promise.withResolvers();
  const body = readFileSync(path.join(root, bundles[os], 'public', file), 'utf8');
  let requests = 0;
  await ctx.route(site + '/' + file, async route => {
    requests++;
    await gate.promise;
    await route.fulfill({ contentType: 'text/javascript', body: body + '\n;window.mock.moduleEvaluated = true;\n' });
  });
  return {
    count: () => requests,
    release: gate.resolve,
    async settle(p) {
      gate.resolve();
      await p.waitForFunction(() => window.mock.moduleEvaluated === true);
    },
  };
}

// A lesson loading slowly must neither hold Home nor reopen over the next task.
async function checkDeferredRoutes(browser, os) {
  const { p, ctx, go, problems } = await openApp(browser, os, phones[os]);
  const lesson = await holdModule(ctx, os, 'js/views/learn.js');
  try {
    await p.goto(site + '/', { waitUntil: 'commit' });
    await p.locator('.wotd').waitFor({ timeout: 5000 });
    await p.locator('#boot').waitFor({ state: 'detached' });
    assert.equal(lesson.count(), 0);
    await p.evaluate(() => { location.hash = '#/learn/g/words'; });
    await p.locator('#view [data-loading-view]').waitFor({ state: 'attached' });
    assert.equal(await requestPractice(p), false);
    await p.locator('.top-search').tap();
    await p.locator('.search-view input').first().fill('merhaba');
    await lesson.settle(p);
    assert.equal(await p.locator('.search-view input').first().inputValue(), 'merhaba');
    await p.goBack();
    await p.locator('#view .view-switch').first().waitFor();
    assert.equal(lesson.count(), 1);
    if (os === 'ios') assert.equal(await requestPractice(p), true);
    for (const path of ['constructor', '__proto__', 'word/%E0%A4%A']) {
      await go(path);
      await p.locator('.wotd').waitFor();
    }
    assert.deepEqual(problems, []);
    console.log(os, 'deferred lesson, interruption, back navigation and invalid links passed');
  } finally { lesson.release(); await ctx.close(); }
}

async function checkFirstRouteAndFocus(browser, os) {
  const { p, ctx, problems } = await openApp(browser, os, phones[os]);
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  await ctx.route('**/js/views/phrases.js', async route => { await first.promise; await route.fallback(); });
  try {
    await p.goto(site + '/#/phrases/saved');
    await p.locator('#view [data-loading-view]').waitFor({ state: 'attached' });
    // The legacy page watchdog also polls for a rendered view every 250 ms.
    await p.waitForTimeout(500);
    assert.equal(await p.evaluate(() => !!window.__lisanBooted), false);
    assert.equal(await p.locator('#boot').count(), 1);
    first.resolve();
    await p.locator('#boot').waitFor({ state: 'detached' });
    assert.equal(await p.locator('.phrase-row .pr-main').count(), 1);

    // Phrasebook imports the search engine. Start a new document for the focus check.
    await p.evaluate(() => history.replaceState(null, '', '#/'));
    await p.reload();
    await p.locator('.wotd').waitFor();
    await p.locator('#boot').waitFor({ state: 'detached' });
    await ctx.route('**/js/views/search.js', async route => { await second.promise; await route.fallback(); });

    await p.locator('.top-search').tap();
    await p.locator('#view [data-loading-view]').waitFor({ state: 'attached' });
    await p.locator('.top-settings').focus();
    second.resolve();
    await p.locator('.search-view input').first().waitFor();
    await p.evaluate(() => new Promise(resolve => setTimeout(resolve, 0)));
    assert.equal(await p.locator('.top-settings:focus').count(), 1);
    assert.deepEqual(problems, []);
  } finally { first.resolve(); second.resolve(); await ctx.close(); }
}

async function checkRouteRecovery(browser, os) {
  const { p, ctx, problems } = await openApp(browser, os, phones[os]);
  try {
    await ctx.route('**/js/views/search.js', route => route.abort(), { times: 1 });
    await p.goto(site + '/#/search');
    await p.getByRole('button', { name: 'Reload screen' }).tap();
    await p.locator('.search-view input').first().waitFor();
    assert.deepEqual(problems, []);
    console.log(os, 'direct search link recovered after a failed module');
  } finally { await ctx.close(); }
}

function requestedScripts(page) {
  const files = new Set();
  page.on('request', request => {
    const file = new URL(request.url()).pathname;
    if (file.endsWith('.js')) files.add(file);
  });
  return files;
}

function checkCourseRequests(files, selected) {
  const packs = [...files].filter(f => /\/languages\/[a-z]{2}\//.test(f));
  if (!selected) {
    assert.deepEqual(packs, [], 'The language chooser should use metadata only');
    return;
  }
  const base = '/js/languages/' + selected + '/';
  assert.ok(packs.includes(base + 'index.js'), 'Expected the selected course ' + selected);
  assert.ok(packs.every(f => f.startsWith(base) && !f.endsWith('/texts.js')),
    'Only the selected course should load, without the reading texts');
}

async function checkEarlyRead(browser, os, nativeDelay = false) {
  const { p, ctx, problems } = await openApp(browser, os, { ...phones[os], fresh: true });
  const scripts = requestedScripts(p);
  const copies = () => p.evaluate(() => [localStorage.getItem('lisan:v1'), sessionStorage.getItem('mirror')]);
  // Apple retires its native loading message on the first nonempty title.
  // Hold the blocking stylesheet until the parser reaches the theme script.
  const css = Promise.withResolvers();
  await ctx.route('**/css/styles.css', async route => {
    await css.promise;
    await route.fallback();
  }, { times: 1 });
  // Hold one mandatory screen module until Preferences has started. A
  // sequential startup would wait forever, so bound this by a short timeout.
  const welcome = Promise.withResolvers();
  let requested = false;
  await ctx.route('**/js/views/welcome.js', async route => {
    requested = true;
    await welcome.promise;
    await route.fallback();
  });
  try {
    if (nativeDelay) {
      // The native window can have waited several seconds before the web
      // clock starts. Keep the latter fast throughout the first render.
      await p.addInitScript(() => {
        window.__verbuzoWaited = true;
        Object.defineProperty(performance, 'now', { configurable: true, value: () => 100 });
      });
    }
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    await Promise.all([
      p.waitForRequest('**/css/styles.css', { timeout: 5000 }),
      p.goto(site + '/', { waitUntil: 'commit' }),
    ]);
    await p.locator('head script:not([type])').first().waitFor({ state: 'attached', timeout: 5000 });
    assert.equal(await p.title(), '', os + ' exposed the title before the loading screen could render');
    assert.equal(await p.locator('#boot').count(), 0);
    css.resolve();
    await p.waitForFunction(() => window.mock?.reads === 1, null, { timeout: 5000 });
    await p.locator('#boot').waitFor();
    assert.equal(await p.title(), 'Verbuzo', os + ' did not hand over to the loading screen');
    assert.equal(await p.locator('#view > *').count(), 0);
    assert.equal(await requestPractice(p), false);
    assert.deepEqual(await copies(), [null, null]);
    // Sample the first Welcome render before a timer can hide a second
    // entrance. Simulate time either before or after document creation.
    await p.evaluate(nativeDelay => {
      if (!nativeDelay) {
        const now = performance.now.bind(performance);
        Object.defineProperty(performance, 'now', { configurable: true, value: () => now() + 3000 });
      }
      const observer = new MutationObserver(() => {
        if (!document.querySelector('.welcome .lang-card')) return;
        observer.disconnect();
        window.mock.coveredAtWelcome = !!document.getElementById('boot');
        window.mock.entranceAtWelcome = document.querySelector('.welcome').classList.contains('enter');
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }, nativeDelay);
    if (nativeDelay) {
      assert.equal(await p.locator('#boot-text').isVisible(), true, 'Lost the native loading status');
      assert.equal(await p.locator('.boot-mark').evaluate(el => getComputedStyle(el).animationName), 'none');
    }

    welcome.resolve();
    await p.locator('.welcome .lang-card').first().waitFor();
    assert.equal(await p.evaluate(() => window.mock.coveredAtWelcome), false, 'A slow launch must uncover Welcome immediately');
    assert.equal(await p.evaluate(() => window.mock.entranceAtWelcome), false, 'A slow launch must not replay the entrance');
    if (nativeDelay) await p.evaluate(() => { delete performance.now; });
    const japanese = p.locator('.welcome .lang-card').filter({ has: p.locator('[lang=ja]') });
    assert.equal(await japanese.getAttribute('aria-pressed'), 'false');
    await p.evaluate(() => { window.sameLaunch = true; });
    await japanese.tap();
    assert.equal(await japanese.getAttribute('aria-pressed'), 'true');
    assert.ok(requested, 'The fixture must hold a required module');
    assert.equal(await p.evaluate(() => window.mock.reads), 1);
    checkCourseRequests(scripts);
    assert.deepEqual(await copies(), [null, null]);
    await p.locator('.welcome-foot .step-next').tap();
    await p.waitForURL('**/#/welcome/goal');
    await p.locator('.welcome .choice-grid').waitFor();
    await p.locator('#boot').waitFor({ state: 'detached' });
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('lisan:v1')).settings.lang), 'ja');
    checkCourseRequests(scripts, 'ja');
    assert.equal(await p.evaluate(() => window.sameLaunch), true, 'Welcome should open the course in place');
    await p.locator('.welcome-foot .step-next').tap();
    await p.locator('.welcome-sound [lang=ja]').waitFor();
    assert.equal(await p.evaluate(() => mock.prompts), 0);
    assert.deepEqual(problems, []);
  } finally { css.resolve(); welcome.resolve(); await ctx.close(); }
}

// Hold just the intro's exit animation and its fallback while real input
// reaches the page. A locator tap would wait for the overlay to disappear.
async function checkIntroFade(browser, os) {
  const { p, ctx, problems } = await openApp(browser, os, { ...phones[os], fresh: true });
  const scripts = requestedScripts(p);
  try {
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    await p.addInitScript(() => {
      // A busy runner should still exercise the fade, not the three-second bypass.
      const now = performance.now.bind(performance);
      Object.defineProperty(performance, 'now', { configurable: true, value: () => Math.min(now(), 2500) });
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        const animation = animate.apply(this, args);
        if (this.id === 'boot' && this.dataset.leaving) {
          animation.pause();
          animation.currentTime = 40;
          window.finishFade = () => { delete performance.now; animation.finish(); };
        }
        return animation;
      };
      const later = window.setTimeout;
      window.setTimeout = (fn, ms, ...args) => later(fn, ms === 600 && window.finishFade ? 30000 : ms, ...args);
    });
    await p.goto(site + '/');
    await p.waitForFunction(() => !!window.finishFade);
    const button = p.locator('.welcome-foot .step-next');
    const { x, y } = await button.evaluate(el => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await p.touchscreen.tap(x, y);
    assert.equal(await p.evaluate(() => location.hash), '#/welcome', 'A tap during the fade selected the default course');
    // Enough steps to pass Skip, each language and Continue on an uncovered screen.
    for (let i = 0; i < 7; i++) {
      await p.keyboard.press('Tab');
      assert.equal(await button.evaluate(el => el === document.activeElement), false, 'Continue took focus during the intro');
    }
    assert.ok(await p.locator('#boot[data-leaving]').evaluate(el => Number(getComputedStyle(el).opacity) > 0));
    checkCourseRequests(scripts);
    await p.evaluate(() => window.finishFade());
    await p.locator('#boot').waitFor({ state: 'detached' });
    await p.touchscreen.tap(x, y);
    await p.locator('.welcome .choice-grid').waitFor();
    checkCourseRequests(scripts, 'tr');
    assert.deepEqual(problems, []);
  } finally { await ctx.close(); }
}

async function checkIntroStatus(browser, os) {
  await Promise.all([[320, 760, 'reduce'], [844, 320, 'no-preference']].map(async ([width, height, reducedMotion]) => {
    const { p, ctx, problems } = await openApp(browser, os, { ...phones[os], width, height, fresh: true });
    try {
      await p.emulateMedia({ reducedMotion });
      await p.addInitScript(() => {
        window.holdFirstRead = new Promise(resolve => { window.finishRead = resolve; });
      });
      await p.goto(site + '/', { waitUntil: 'commit' });
      await p.locator('#boot[data-phase="storage"]').waitFor();
      // Allow the real 1.6 s delay and 0.3 s CSS reveal to run before the watchdog.
      await p.waitForTimeout(2100);
      const status = await p.locator('#boot-text').evaluate(el => {
        if (window.mock.reads !== 1 || !el.closest('.intro[data-phase="storage"]')) return 'storage was not held';
        if (!el.textContent.trim()) return 'empty message';
        for (let node = el; node; node = node.parentElement) {
          if (Number(getComputedStyle(node).opacity) < 0.9) return 'transparent message';
        }
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) {
          return 'clipped message';
        }
        return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) ? null : 'covered message';
      });
      assert.equal(status, null, os + ' ' + width + 'x' + height + ' ' + reducedMotion + ': ' + status);
      await p.evaluate(() => window.finishRead());
      await p.locator('#boot').waitFor({ state: 'detached' });
      assert.deepEqual(problems, []);
    } finally { await ctx.close(); }
  }));
}

function captureBootWatchdog() {
  const later = window.setTimeout;
  window.setTimeout = (fn, ms, ...args) => {
    if (ms === 15000 && !window.showDelay) window.showDelay = fn;
    return later(fn, ms, ...args);
  };
}

async function checkSearchUnderSettings(browser, os) {
  const { p, ctx, go, problems } = await openApp(browser, os, phones[os]);
  try {
    for (const route of ['search', 'phrases']) {
      await go(route);
      const field = p.locator('#view input[type=search]').first();
      await field.waitFor();
      // Type and navigate in the same event loop turn so the 160 ms search
      // debounce cannot finish before the Settings panel opens.
      await field.evaluate(input => {
        input.value = 'merhaba';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('.top-settings').click();
      });
      await p.locator('.panel-title:focus').waitFor();
      await p.waitForTimeout(250);
      assert.equal(await p.evaluate(() => location.hash), '#/settings', route + ' replaced Settings');
      await p.evaluate(() => history.back());
      await p.locator('.panel-title').waitFor({ state: 'detached' });
      await field.waitFor();
      assert.equal(await field.inputValue(), 'merhaba', route + ' lost the draft on Back');
      assert.equal(await p.evaluate(() => location.hash.endsWith('/merhaba')), true);
    }
    assert.deepEqual(problems, []);
    console.log(os, 'Search and Phrasebook kept Settings and restored the pending query on Back');
  } finally { await ctx.close(); }
}

async function checkDelayedSearchFocus(browser, os) {
  const { p, ctx, problems } = await openApp(browser, os, phones[os]);
  const held = await holdModule(ctx, os, 'js/views/search.js');
  try {
    await p.addInitScript(captureBootWatchdog);
    await p.goto(site + '/#/search', { waitUntil: 'commit' });
    await p.locator('#view [data-loading-view]').waitFor({ state: 'attached' });
    await p.evaluate(() => window.showDelay());
    await p.locator('#boot-retry').waitFor();
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(() => document.activeElement.id), 'boot-retry', 'A covered control took focus');
    await held.settle(p);
    await p.locator('#boot').waitFor({ state: 'detached' });
    const input = p.locator('.search-view input').first();
    await p.locator('.search-view input:focus').waitFor();
    await p.keyboard.type('merhaba');
    assert.equal(await input.inputValue(), 'merhaba', 'Search must accept keyboard input after recovery');
    // Settings briefly renders Home, then mounts a panel outside the main view.
    await p.addInitScript(() => {
      document.addEventListener('focusin', e => {
        if (e.target.matches('.panel-title')) window.panelCovered = !!document.getElementById('boot');
      });
    });
    await p.evaluate(() => history.replaceState(null, '', '#/settings'));
    await p.reload();
    await p.locator('.panel-title:focus').waitFor();
    assert.equal(await p.evaluate(() => window.panelCovered), false, 'Settings took focus behind the intro');
    assert.deepEqual(problems, []);
  } finally { held.release(); await ctx.close(); }
}

async function checkDelayedLaunch(browser, script) {
  const saved = JSON.stringify({
    settings: { onboarded: true, autoplay: false, lang: 'tr', gameOn: false },
    progress: { tr: { fav: { merhaba: { last: 100 } } } }, game: {},
  });
  const erasing = '{"erasing":true}';
  for (const [os, width, height, retry, mirror = null] of [
    ['ios', 430, 932, true], ['ios', 844, 390, true], ['ios', 744, 1133, false], ['android', 412, 915, true],
    ['ios', 430, 932, false, saved], ['ios', 430, 932, true, saved],
    ['android', 412, 915, false, saved], ['android', 412, 915, true, saved],
    ['ios', 430, 932, true, erasing], ['android', 412, 915, true, erasing],
  ]) {
    const { p, ctx, problems } = await openApp(browser, os, { ...phones[os], width, height, fresh: true });
    try {
      // Only an unfinished erase has a stale local profile. The native
      // marker must take precedence even when that profile is readable.
      const local = mirror === erasing ? saved : null;
      const copies = () => p.evaluate(() => [localStorage.getItem('lisan:v1'), sessionStorage.getItem('mirror')]);
      // Stall a single native read. Advance just the watchdog, leaving the
      // real navigation, button events and native recovery path intact.
      await p.addInitScript(captureBootWatchdog);
      await p.addInitScript(({ local, mirror, blockHistory }) => {
        if (blockHistory && sessionStorage.getItem('alreadyWaited') && sessionStorage.getItem('mirror') === mirror) {
          history.replaceState = () => {
            sessionStorage.setItem('blockedOnce', 'yes');
            throw new DOMException('History unavailable', 'SecurityError');
          };
        }
        if (sessionStorage.getItem('alreadyWaited')) return;
        sessionStorage.setItem('alreadyWaited', 'yes');
        if (local) localStorage.setItem('lisan:v1', local);
        if (mirror) sessionStorage.setItem('mirror', mirror);
        window.holdFirstRead = new Promise(resolve => { window.finishRead = resolve; });
      }, { local, mirror, blockHistory: mirror === erasing && os === 'android' });
      await p.goto(site + (mirror ? '/#/phrases/saved' : '/'), { waitUntil: 'commit' });
      await p.locator('#boot[data-phase="storage"]').waitFor();
      await p.evaluate(() => window.showDelay());
      assert.equal(await p.evaluate(script), 'storage');
      const action = p.getByRole('button', { name: 'Try again', exact: true });
      await action.waitFor();
      assert.ok(await action.evaluate(el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }), 'The splash must never cover Try again');
      assert.ok(await p.locator('#boot-text').evaluate(el =>
        getComputedStyle(el).opacity === '1' && el.getBoundingClientRect().bottom <= innerHeight));
      assert.equal(await requestPractice(p), false, 'Watch cannot start a lesson before storage is ready');
      assert.equal(await p.locator('#view > *').count(), 0);
      assert.deepEqual(await copies(), [local, mirror], 'No progress writes during a slow read');
      if (retry) {
        await Promise.all([p.waitForEvent('domcontentloaded'), action.tap()]);
      } else {
        await p.evaluate(() => window.finishRead());
      }
      await p.locator('#boot').waitFor({ state: 'detached' });
      if (mirror === saved) {
        await p.locator('.phrase-row .pr-main[href="#/word/merhaba"]').waitFor();
        for (const raw of await copies()) assert.equal(JSON.parse(raw).progress.tr.fav.merhaba.last, 100);
      } else {
        await p.locator('.welcome .lang-card').first().waitFor();
        if (mirror === erasing) {
          if (os === 'android') assert.equal(await p.evaluate(() => sessionStorage.getItem('blockedOnce')), 'yes');
          for (const raw of await copies()) assert.doesNotMatch(raw || '', /merhaba|"erasing"/);
        }
      }
      assert.deepEqual(problems, []);
    } finally { await ctx.close(); }
  }
  console.log('Delayed startup passed for clean profiles, native progress recovery and pending erasure on both phone bridges.');
}

// A returning learner's known course still preloads its dependencies in parallel.
async function checkStoredCourse(browser, os) {
  const { p, ctx, problems } = await openApp(browser, os, phones[os]);
  const scripts = requestedScripts(p);
  const pack = site + '/js/languages/tr/';
  const gate = Promise.withResolvers();
  await ctx.route(pack + 'index.js', async route => {
    await gate.promise;
    await route.fallback();
  }, { times: 1 });
  try {
    await Promise.all([
      p.waitForRequest(pack + 'index.js', { timeout: 5000 }),
      p.waitForRequest(pack + 'phonetics.js', { timeout: 5000 }),
      p.waitForRequest('**/js/views/home.js', { timeout: 5000 }),
      p.waitForRequest('**/js/views/practice.js', { timeout: 5000 }),
      p.goto(site + '/', { waitUntil: 'commit' }),
    ]);
    gate.resolve();
    await p.locator('.wotd').waitFor();
    await p.locator('#boot').waitFor({ state: 'detached' });
    checkCourseRequests(scripts, 'tr');
    assert.deepEqual(problems, []);
  } finally { gate.resolve(); await ctx.close(); }
}

// A saved Settings link needs Home underneath it. A watch request during
// the import or inside Settings must never replay when Home is uncovered.
async function checkStoredSettings(browser, os) {
  const { p, ctx, problems } = await openApp(browser, os, phones[os]);
  const held = await holdModule(ctx, os, 'js/views/practice.js');
  try {
    await p.goto(site + '/#/settings', { waitUntil: 'commit' });
    await p.locator('#boot[data-phase="course"]').waitFor();
    await p.evaluate(() => mock.cover());
    assert.equal(await p.locator('#view, .panel').count(), 0);
    assert.equal(await requestPractice(p), false);
    await p.evaluate(() => mock.active(true));
    await held.settle(p);
    await p.locator('#boot').waitFor({ state: 'detached' });
    await p.locator('.panel-title:focus').waitFor();
    assert.equal(await p.locator('.wotd').count(), 1, 'Settings must cover Home');
    assert.equal(await requestPractice(p), false);
    if (os === 'android') await p.evaluate(() => mock.emit('backButton', { canGoBack: true }));
    else await p.evaluate(() => history.back());
    await p.locator('.panel').waitFor({ state: 'detached' });
    await p.locator('.wotd').waitFor();
    assert.equal(await p.evaluate(() => location.hash), '#/');
    assert.equal(await p.locator('.lang-pill [lang=tr]').count(), 1);
    assert.equal(await requestPractice(p), os === 'ios', 'Only a fresh Apple Watch tap opens Practice');
    assert.deepEqual(problems, []);
  } finally { held.release(); await ctx.close(); }
}

// A readable local profile can outlive an interrupted erase. Do not expose
// lessons or replace the native marker while its read is unavailable.
async function checkLockedErase(browser, os) {
  const { p, ctx, problems } = await openApp(browser, os, { ...phones[os], fresh: true });
  const saved = JSON.stringify({
    settings: { onboarded: true, lang: 'tr' },
    progress: { tr: { fav: { merhaba: { last: 100 } } } },
  });
  const erasing = '{"erasing":true}';
  try {
    await p.addInitScript(({ saved, erasing }) => {
      if (sessionStorage.getItem('interrupted')) return;
      sessionStorage.setItem('interrupted', '1');
      localStorage.setItem('lisan:v1', saved);
      sessionStorage.setItem('mirror', erasing);
      sessionStorage.setItem('denyRead', '1');
    }, { saved, erasing });
    await p.goto(site + '/#/phrases/saved');
    await p.waitForSelector('#boot.failed, #view > *');
    assert.equal(await p.locator('#view > *').count(), 0, 'The old profile must stay hidden during an interrupted erase');
    assert.equal(await requestPractice(p), false);
    await p.evaluate(() => mock.emit('pause'));
    assert.deepEqual(await p.evaluate(() => [localStorage.getItem('lisan:v1'), sessionStorage.getItem('mirror')]), [saved, erasing]);
    await p.evaluate(() => sessionStorage.removeItem('denyRead'));
    await p.locator('#boot-retry').tap();
    await p.locator('#welcome-lang').waitFor();
    for (const raw of await p.evaluate(() => [localStorage.getItem('lisan:v1'), sessionStorage.getItem('mirror')])) {
      assert.doesNotMatch(raw || '', /merhaba|"erasing"/);
    }
    assert.deepEqual(problems, []);
  } finally { await ctx.close(); }
}

// Exercise the Preferences-only save before any course is activated. The
// learner must never see a second selection disappear under a late save.
// A press that started on Welcome must not carry through a system overlay.
// Keep a fresh touch, keyboard press and an assistive click usable on return.
async function checkWelcomeInterruption(browser, os) {
  const { p, ctx, go, button, problems } = await openApp(browser, os, { ...phones[os], fresh: true });
  try {
    await go('welcome');
    const japanese = p.locator('.lang-card:has([lang=ja])');
    const arabic = p.locator('.lang-card:has([lang=ar])');
    await japanese.tap();
    const next = button('Continue');
    const state = () => p.evaluate(() => [
      location.hash,
      document.querySelector('.lang-card[aria-pressed=true] [lang]')?.lang,
      localStorage.getItem('lisan:v1'), sessionStorage.getItem('mirror'),
    ]);
    const initial = await state();
    await next.focus();
    await p.keyboard.down('Space');
    await p.evaluate(() => mock.cover());
    await p.keyboard.up('Space');
    assert.deepEqual(await state(), initial, 'Space released while covered committed a course');
    await p.evaluate(() => mock.active(true));

    for (const loss of ['native', 'blur', 'hidden', 'pagehide']) {
      await next.focus();
      await p.keyboard.down('Space');
      const interrupt = () => p.evaluate(loss => {
        if (loss === 'native') { mock.cover(); mock.active(true); }
        if (loss === 'blur') window.dispatchEvent(new Event('blur'));
        if (loss === 'pagehide') window.dispatchEvent(new Event('pagehide'));
        if (loss === 'hidden') {
          Object.defineProperty(document, 'hidden', { configurable: true, value: true });
          document.dispatchEvent(new Event('visibilitychange'));
          delete document.hidden;
          document.dispatchEvent(new Event('visibilitychange'));
        }
      }, loss);
      await interrupt();
      await p.keyboard.up('Space');
      assert.deepEqual(await state(), initial, 'Space survived ' + loss);

      const rect = await next.boundingBox();
      await p.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
      await p.mouse.down();
      await interrupt();
      await p.mouse.up();
      assert.deepEqual(await state(), initial, 'pointer survived ' + loss);
    }

    // A fresh finger must not authorize a held Continue. A delayed cancel
    // from that first finger must also leave a new selection usable.
    for (const cancel of [false, true]) {
      const accepted = await next.evaluate((first, cancel) => {
        const second = document.querySelector('.lang-card [lang=ar]');
        const touch = (target, type, pointerId) => target.dispatchEvent(new PointerEvent(type, {
          pointerId, pointerType: 'touch', bubbles: true, cancelable: true, detail: type === 'click' ? 1 : 0,
        }));
        touch(first, 'pointerdown', 71);
        mock.cover();
        mock.active(true);
        touch(second, 'pointerdown', 72);
        if (!cancel) {
          touch(first, 'pointerup', 71);
          return touch(first, 'click', 71);
        }
        touch(first, 'pointercancel', 71);
        touch(second, 'pointerup', 72);
        // WebKit can translate a touch release to a mouse click with another ID.
        return second.dispatchEvent(new PointerEvent('click', {
          pointerId: 1, pointerType: 'mouse', bubbles: true, cancelable: true, detail: 1,
        }));
      }, cancel);
      assert.equal(accepted, cancel, cancel ? 'A late cancel blocked the new tap' : 'A second finger revived Continue');
      if (cancel) {
        assert.equal(await arabic.getAttribute('aria-pressed'), 'true');
        await japanese.tap();
      }
      assert.deepEqual(await state(), initial, 'Overlapping touches committed a course');
    }

    await p.evaluate(() => { document.hasFocus = () => false; });
    await arabic.evaluate(el => el.click());
    await p.evaluate(() => { delete document.hasFocus; });
    assert.deepEqual(await state(), initial, 'an unfocused click changed the course');
    await arabic.evaluate(el => el.click());
    assert.equal(await arabic.getAttribute('aria-pressed'), 'true');
    await japanese.tap();
    await next.press('Space');
    await p.locator('.welcome .choice-grid').waitFor();
    assert.equal(await p.locator('.lang-pill [lang=ja]').count(), 1);
    if (os === 'android') {
      // A visible window can lose focus without an activity pause.
      await p.evaluate(() => {
        document.hasFocus = () => false;
        try { mock.emit('backButton', { canGoBack: false }); }
        finally { delete document.hasFocus; }
      });
      assert.equal(await p.evaluate(() => location.hash), '#/welcome/goal', 'Unfocused Back dismissed Goal');
      assert.ok(await p.locator('.welcome .choice-grid').isVisible());
      await p.evaluate(() => mock.emit('backButton', { canGoBack: false }));
      await japanese.waitFor();
      assert.equal(await japanese.getAttribute('aria-pressed'), 'true');
    }
    assert.deepEqual(problems, []);
  } finally { await ctx.close(); }
}

async function holdChoiceVerification(p) {
  await p.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === 'lisan:v1') throw new DOMException('Full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
    window.holdFirstRead = new Promise(resolve => { window.finishRead = resolve; });
  });
}

// A delayed speaker save must survive Back without resetting the next course.
async function checkSpeakerSave(browser, os) {
  const { p, ctx, go, button, problems } = await openApp(browser, os, { ...phones[os], fresh: true });
  const card = code => p.locator('.lang-card:has([lang=' + code + '])');
  const settings = () => p.evaluate(() => JSON.parse(sessionStorage.getItem('mirror')).settings);
  const speaker = () => p.evaluate(async () => (await import('/js/languages/index.js')).loaded('ar').speaker);
  try {
    await go('welcome');
    await card('ar').tap();
    await button('Continue').tap();
    await p.locator('.welcome-speaker').waitFor();
    await holdChoiceVerification(p);
    await button('As a woman').tap();
    await p.waitForFunction(() => mock.reads === 2);
    assert.equal(await p.locator('.welcome button:enabled').count(), 1);
    if (os === 'android') await p.evaluate(() => mock.emit('backButton', { canGoBack: false }));
    else await button('Back').tap();
    await card('ja').tap();
    assert.equal(await p.locator('.welcome-foot button:enabled').count(), 0);
    await p.evaluate(() => window.finishRead());
    await p.locator('.welcome-picker .step-next:enabled').waitFor();
    assert.equal(await card('ja').getAttribute('aria-pressed'), 'true');
    assert.equal((await settings()).speakAs, 'f');
    await button('Continue').tap();
    await p.locator('.choice-grid').waitFor();
    assert.equal(await p.evaluate(() => mock.reads), 3, 'Switching courses reloaded the document');
    await button('Continue').tap();
    await p.locator('.welcome-sound [lang=ja]').waitFor();
    assert.equal((await settings()).lang, 'ja');
    assert.equal((await settings()).speakAs, 'f');

    // Previously loaded packs must also honor the confirmed choice.
    await button('Back').tap();
    await button('Back').tap();
    await card('ar').tap();
    await button('Continue').tap();
    await p.locator('.welcome-speaker .selected').filter({ hasText: 'As a woman' }).waitFor();
    assert.equal(await speaker(), 'f');
    assert.equal((await settings()).lang, 'ar');
    assert.equal((await settings()).speakAs, 'f');
    await button('As a man').tap();
    await p.locator('.welcome-speaker .selected').filter({ hasText: 'As a man' }).waitFor();
    assert.equal(await speaker(), 'm');
    assert.equal((await settings()).speakAs, 'm');
    await button('Continue').tap();
    await p.locator('.welcome-sound [lang=ar]').waitFor();
    assert.equal(await p.evaluate(() => mock.prompts), 0);
    assert.deepEqual(problems, []);
  } finally { await ctx.close(); }
}


async function checkSavingChoice(browser, os) {
  const { p, ctx, go, button, problems } = await openApp(browser, os, { ...phones[os], fresh: true });
  const scripts = requestedScripts(p);
  const card = code => p.locator('.lang-card:has([lang=' + code + '])');
  try {
    await go('welcome');
    await card('ja').tap();
    await holdChoiceVerification(p);
    await button('Continue').tap();
    await p.waitForFunction(() => mock.reads === 2);
    // Tap the screen directly so Playwright cannot wait out a disabled control.
    const box = await card('ar').boundingBox();
    await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await card('ja').getAttribute('aria-pressed'), 'true', 'An unconfirmed change displaced the saved selection');
    assert.equal(await p.locator('.welcome-picker button:enabled').count(), 0);
    assert.equal(await requestPractice(p), false);
    checkCourseRequests(scripts);
    await p.evaluate(() => window.finishRead());
    await p.locator('.welcome .choice-grid').waitFor();
    assert.equal(await p.evaluate(() => mock.reads), 2, 'Reopening the document repeated storage recovery');
    assert.equal(await p.evaluate(() => JSON.parse(sessionStorage.getItem('mirror')).settings.lang), 'ja');
    assert.equal(await p.locator('.lang-pill [lang=ja]').count(), 1);
    checkCourseRequests(scripts, 'ja');
    await button('Back').tap();
    await card('ar').tap();
    // Ignore the next write but allow the rollback, then verify a clean retry.
    await p.evaluate(() => {
      const call = Capacitor.nativePromise;
      Capacitor.nativePromise = async (...args) => {
        if (args[0] === 'Preferences' && args[1] === 'set') {
          Capacitor.nativePromise = call;
          return {};
        }
        return call(...args);
      };
    });
    await button('Continue').tap();
    await p.getByText(/Could not save the language change/).waitFor();
    assert.equal(await p.locator('.welcome-picker button:enabled').count(), 6);
    assert.equal(await p.evaluate(() => JSON.parse(sessionStorage.getItem('mirror')).settings.lang), 'ja');
    await button('Continue').tap();
    await p.locator('.welcome-speaker').waitFor();
    assert.equal(await p.locator('.lang-pill [lang=ar]').count(), 1);
    assert.match(await p.locator('.lang-pill').getAttribute('title'), /Arabic/);
    await button('Continue').tap();
    await p.locator('.welcome-sound [lang=ar]').waitFor();
    await p.reload();
    await p.locator('.welcome-sound [lang=ar]').waitFor();
    assert.equal(await p.evaluate(() => mock.prompts), 0);
    assert.deepEqual(problems, []);
  } finally { await ctx.close(); }
}

async function checkCourseInterruption(browser, os, file) {
  const { p, ctx, go, problems } = await openApp(browser, os, { ...phones[os], fresh: true });
  const course = site + '/' + file;
  const held = await holdModule(ctx, os, file);
  try {
    await go('welcome');
    await Promise.all([p.waitForRequest(course), p.locator('.welcome-foot .step-next').tap()]);
    await p.getByRole('status').filter({ hasText: 'Loading…' }).waitFor();
    assert.equal(await requestPractice(p), false);
    if (os === 'android') await p.evaluate(() => mock.emit('backButton', { canGoBack: false }));
    else await p.getByRole('link', { name: 'Back to languages' }).tap();
    await p.locator('#welcome-lang').waitFor();
    const card = p.locator('.welcome .lang-card').filter({ has: p.locator('[lang=ar]') });
    await card.tap();
    await held.settle(p);
    assert.equal(held.count(), 1);
    assert.equal(await card.getAttribute('aria-pressed'), 'true', 'A late import must not reset a new selection');
    assert.equal(await p.evaluate(() => location.hash), '#/welcome');
    assert.deepEqual(problems, []);
  } finally { held.release(); await ctx.close(); }
}

async function checkCourseRecovery(browser, os, file) {
  const { p, ctx, button, go, problems } = await openApp(browser, os, { ...phones[os], fresh: true });
  try {
    await go('welcome');
    await ctx.route('**/' + file, route => route.abort(), { times: 1 });
    await button('Continue').tap();
    await p.getByRole('alert').filter({ hasText: 'This screen couldn’t load' }).waitFor();
    await p.getByRole('link', { name: 'Back to languages' }).waitFor();
    assert.equal(await requestPractice(p), false);
    await button('Reload screen').tap();
    await p.locator('.welcome .choice-grid').waitFor();
    await p.locator('#boot').waitFor({ state: 'detached' });
    assert.equal(await p.evaluate(() => location.hash), '#/welcome/goal');
    assert.deepEqual(problems, []);
  } finally { await ctx.close(); }
}

async function releaseWhileCovered(p, control, path) {
  await control.waitFor();
  const rect = await control.boundingBox();
  await p.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await p.mouse.down();
  await control.evaluate(el => {
    mock.cover();
    // Catch an escaped click at its target before a reload can discard the evidence.
    el.addEventListener('click', event => {
      if (!mock.covered) return;
      mock.escapedClick = true;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, { capture: true, once: true });
    mock.covered = true;
  });
  await p.mouse.up();
  assert.equal(await p.evaluate(() => !!mock.escapedClick), false, 'A covered press reached the control');
  assert.equal(await p.evaluate(() => location.hash), path, 'A covered press changed the route');
  await p.evaluate(() => { mock.covered = false; mock.active(true); });
  assert.ok(await control.isVisible(), 'The covered press dismissed its screen');
}

async function checkNewLanguageBack(browser, os) {
  const { p, ctx, go, problems } = await openApp(browser, os, { ...phones[os], fresh: true });
  const held = await holdModule(ctx, os, 'js/languages/ja/index.js');
  try {
    await go('welcome');
    await p.locator('.lang-card').filter({ has: p.locator('[lang=ja]') }).tap();
    await Promise.all([p.waitForRequest(site + '/js/languages/ja/index.js'), p.locator('.welcome-foot .step-next').tap()]);
    const back = p.getByRole('link', { name: 'Back to languages' });
    await releaseWhileCovered(p, back, '#/welcome/goal');
    await back.tap({ timeout: 5000 });
    await p.locator('#welcome-lang').waitFor();
    await held.settle(p);
    assert.equal(await p.locator('.lang-card[aria-pressed=true] [lang=ja]').count(), 1);
    assert.equal(await p.evaluate(() => location.hash), '#/welcome');
    assert.deepEqual(problems, []);
  } finally { held.release(); await ctx.close(); }
}

const onboardingComplete = p => p.evaluate(() =>
  !!JSON.parse(localStorage.getItem('lisan:v1') || '{}').settings?.onboarded);

async function checkWelcomeSync(browser, os) {
  const { p, ctx, button, go, problems } = await openApp(browser, os, { ...phones[os], fresh: true });
  const held = await holdModule(ctx, os, 'js/languages/tr/index.js');
  try {
    await go('welcome');
    const start = button('I already use Verbuzo on another device');
    await start.tap();
    await p.waitForURL('**/#/sync');
    await p.getByRole('link', { name: 'Back to languages' }).tap();
    await p.locator('#welcome-lang').waitFor();
    await held.settle(p);
    assert.equal(await onboardingComplete(p), false, 'Cancelling a blocked sync must leave Welcome unfinished');
    await start.tap();
    await button('Check code').waitFor();
    assert.equal(await onboardingComplete(p), true, 'Sync only completes onboarding when it opens');
    assert.equal(await requestPractice(p), false);
    assert.equal(await p.evaluate(() => mock.prompts), 0);
    assert.deepEqual(problems, []);
  } finally { held.release(); await ctx.close(); }
}

async function checkSyncRecovery(browser, os, fromWelcome) {
  const { p, ctx, button, go, problems } = await openApp(browser, os, { ...phones[os], fresh: true });
  try {
    await ctx.route('**/js/views/sync.js', route => route.abort(), { times: 1 });
    if (fromWelcome) {
      await go('welcome');
      await button('I already use Verbuzo on another device').tap();
    } else {
      await p.goto(site + '/#/sync');
    }
    const retry = button('Reload screen');
    await retry.waitFor();
    assert.equal(await onboardingComplete(p), false, 'A failed Sync import cannot finish setup');
    if (fromWelcome) await releaseWhileCovered(p, retry, '#/sync');
    await retry.tap();
    await button('Check code').waitFor();
    assert.equal(await p.evaluate(() => history.state?.retryWelcomeSync), undefined, 'Retry must be consumed');
    assert.equal(await onboardingComplete(p), fromWelcome, 'Only a retry from Welcome should finish setup');
    assert.deepEqual(problems, []);
  } finally { await ctx.close(); }
}

// Tab must reveal each control without a test click or scrollIntoView
// correcting the browser's scroll position. Include the whole focus ring.
async function checkSavedPhraseFocus(browser, os) {
  const controls = ['#saved-share', '.phrase-row .play', '.phrase-row .pr-main',
    '.phrase-row .fav-btn', '.phrase-row .show-btn', '.phrasebook .quick-link'];
  for (const [width, height] of [[320, 568], [375, 615]]) {
    const { p, ctx, go, problems } = await openApp(browser, os, { ...phones[os], width, height });
    async function check(selector, key) {
      if (key) await p.keyboard.press(key);
      const error = await p.locator(selector).evaluate(async el => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (document.activeElement !== el) return 'focus on ' + document.activeElement.className;
        const box = el.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        if (!el.contains(hit)) return 'center covered by ' + (hit?.className || 'viewport edge');
        const style = getComputedStyle(el);
        const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
        if (!el.matches(':focus-visible') || !(ring > 0)) return 'missing focus ring';
        const top = document.querySelector('.topbar').getBoundingClientRect().bottom;
        const bottom = document.querySelector('.tabbar').getBoundingClientRect().top;
        if (box.top - ring < top || box.bottom + ring > bottom) return 'focus ring behind navigation';
        if (box.left - ring < 0 || box.right + ring > innerWidth) return 'focus ring outside viewport';
        return null;
      });
      assert.equal(error, null, [os, width + 'x' + height, key || 'start', selector, error].join(' '));
    }
    try {
      await go('phrases/saved');
      await p.locator(controls[0]).focus();
      await check(controls[0]);
      for (const selector of controls.slice(1)) await check(selector, 'Tab');
      for (const selector of controls.slice(0, -1).reverse()) await check(selector, 'Shift+Tab');
      assert.deepEqual(problems, []);
    } finally { await ctx.close(); }
  }
  console.log(os, 'Saved phrase keyboard focus clears both navigation bars in both directions.');
}

// The first visible card alone cannot tell us whether the footer hides
// a later choice. Let Tab scroll naturally and tap the actual hit point.
async function checkWelcomeNavigation(browser, os) {
  const shots = new Map();
  const cards = ['tr', 'uk', 'ja', 'ar'].map(code => '.welcome .lang-card:has([lang=' + code + '])');
  const next = '.welcome-foot .step-next';
  for (const [width, height, textSize] of [[320, 568, 'm'], [320, 568, 'xl'], [360, 760, 'xl']]) {
    const { p, ctx, go, problems } = await openApp(browser, os, { ...phones[os], width, height, fresh: true });
    const scripts = requestedScripts(p);
    const label = os + ' ' + width + 'x' + height + ' ' + textSize;
    async function center(selector, focused = true) {
      const result = await p.locator(selector).evaluate(async (el, focused) => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (focused && el !== document.activeElement) return 'focus on ' + document.activeElement.className;
        const body = document.querySelector('.welcome-body');
        if (document.documentElement.scrollWidth > innerWidth + 1 || body.scrollWidth > body.clientWidth + 1) {
          return 'horizontal overflow';
        }
        const box = el.getBoundingClientRect();
        const x = box.left + box.width / 2, y = box.top + box.height / 2;
        const hit = document.elementFromPoint(x, y);
        if (!hit || !el.contains(hit)) return 'center at ' + y + ' covered by ' + (hit?.className || 'viewport edge');
        return { x, y };
      }, focused);
      assert.equal(typeof result, 'object', label + ' ' + selector + ' ' + result);
      return result;
    }
    async function tab(selector, reverse = false) {
      await p.keyboard.press(reverse ? 'Shift+Tab' : 'Tab');
      await center(selector);
    }
    try {
      if (textSize === 'xl') await p.addInitScript(() => {
        if (!localStorage.getItem('lisan:v1')) {
          localStorage.setItem('lisan:v1', JSON.stringify({ settings: { textSize: 'xl' }, progress: {} }));
        }
      });
      await go('');
      assert.equal(await p.locator('html').getAttribute('data-text-size'), textSize);
      await p.locator('#view').focus();
      for (const card of cards) await tab(card);
      if (textSize === 'm' || width === 360) {
        const name = width === 320 ? 'welcome-320-focus' : 'welcome-360-xl';
        const filename = output && path.join(output, os + '-' + name + '.png');
        shots.set(name, await p.screenshot({ path: filename, animations: 'disabled', caret: 'hide' }));
      }
      await p.keyboard.press('Enter');
      assert.equal(await p.locator(cards[3]).getAttribute('aria-pressed'), 'true');
      await tab(next);
      await tab('.welcome-foot .ghost');
      for (const control of [next, ...cards.slice().reverse()]) await tab(control, true);
      for (const control of [...cards.slice(1), next]) await tab(control);
      checkCourseRequests(scripts);
      await p.keyboard.press('Enter');
      await p.waitForURL('**/#/welcome/goal');
      await p.locator('.welcome-speaker').waitFor();
      await p.locator('#boot').waitFor({ state: 'detached' });
      checkCourseRequests(scripts, 'ar');
      await p.waitForFunction(() => document.activeElement.matches('.welcome-body h1'));
      await tab('.welcome-skip', true);
      if (width === 320 && textSize === 'xl') {
        // The summary contains no buttons. Keyboard users must still be
        // able to read the last item before choosing their first activity.
        await p.keyboard.press('Enter');
        await p.locator('.welcome-ready').waitFor();
        await p.waitForFunction(() => document.activeElement.matches('.welcome-ready h1'));
        await tab(next);
        await p.keyboard.press('PageUp');
        await p.waitForFunction(() => window.scrollY === 0, undefined, { timeout: 3000 });
        await p.keyboard.press('PageDown');
        await p.waitForFunction(() => window.scrollY > 0 &&
          window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1,
        undefined, { timeout: 3000 });
        await center('.welcome-ready li:last-child', false);
        await tab('.welcome-top [aria-label="Back"]', true);
        // Move focus as soon as Sound check mounts, before a zero-delay
        // timer could take it back. Use real Tab on the summary above.
        await p.evaluate(() => {
          const observer = new MutationObserver(() => {
            if (!document.querySelector('.welcome-sound')) return;
            observer.disconnect();
            window.soundStartedAtHeading = document.activeElement.matches('.welcome-body h1');
            document.querySelector('.welcome-foot .step-next').focus();
            setTimeout(() => { window.soundSettled = true; }, 0);
          });
          observer.observe(document.getElementById('view'), { childList: true });
        });
        await p.keyboard.press('Enter');
        await p.locator('.welcome-sound').waitFor();
        await p.waitForFunction(() => window.soundSettled);
        await center(next);
        assert.equal(await p.evaluate(() => window.soundStartedAtHeading), true);
        await p.locator('.welcome-top [aria-label="Back"]').click();
        await p.locator('.welcome-speaker').waitFor();
        await p.waitForFunction(() => document.activeElement.matches('.welcome-body h1'));
        await tab('.welcome-skip', true);
      }
      await tab('.welcome-top [aria-label="Back"]', true);
      await p.keyboard.press('Enter');
      await p.locator('#welcome-lang').waitFor();
      assert.equal(await p.locator(cards[3]).getAttribute('aria-pressed'), 'true');
      if (width === 320) {
        // Chromium exposes a real touch drag. Mobile WebKit supports taps only.
        const body = p.locator('.welcome-body');
        assert.equal(await body.evaluate(el => el.scrollTop), 0);
        if (engine === 'chromium') {
          const input = await ctx.newCDPSession(p);
          const touch = (type, y) => input.send('Input.dispatchTouchEvent', {
            type, touchPoints: y ? [{ x: width / 2, y }] : [],
          });
          const from = await body.evaluate(el => el.getBoundingClientRect().bottom - 20);
          await touch('touchStart', from);
          for (let y = from - 40; y > 0; y -= 40) await touch('touchMove', y);
          await touch('touchEnd');
          await input.detach();
        } else await body.evaluate(el => el.scrollTo(0, el.scrollHeight));
        await p.waitForFunction(() => document.querySelector('.welcome-body').scrollTop > 0);
        const { x, y } = await center(cards[2], false);
        await p.touchscreen.tap(x, y);
        assert.equal(await p.locator(cards[2]).getAttribute('aria-pressed'), 'true');
      }
      assert.deepEqual(problems, []);
    } finally { await ctx.close(); }
  }
  console.log(os, 'Welcome keyboard traversal, footer, Arabic course and scrolled touch checked');
  return shots;
}

// Exercise the simulator's readiness predicate without using an Apple SDK.
async function checkWelcomeProbe(browser) {
  const native = readFileSync(path.join(root, 'ios/App/App/SceneDelegate.swift'), 'utf8');
  const [, script] = native.match(/let script = """([\s\S]+?)"""/);
  const ready = `(${script}) === 'ready'`;
  for (const os of ['ios', 'android']) {
    await checkEarlyRead(browser, os);
    await checkStoredCourse(browser, os);
    await checkStoredSettings(browser, os);
    await checkLockedErase(browser, os);
    await checkWelcomeInterruption(browser, os);
    await checkSavingChoice(browser, os);
    await checkSpeakerSave(browser, os);
    for (const file of ['js/languages/tr/index.js', 'js/views/practice.js']) {
      await checkCourseInterruption(browser, os, file);
      await checkCourseRecovery(browser, os, file);
    }
    await checkNewLanguageBack(browser, os);
    await checkWelcomeSync(browser, os);
    await checkSyncRecovery(browser, os, true);
    await checkSyncRecovery(browser, os, false);
  }
  await checkEarlyRead(browser, 'ios', true);
  await checkDelayedLaunch(browser, script);
  for (const [os, width, height] of [
    ['ios', 390, 844], ['ios', 430, 932], ['ios', 744, 1133], ['android', 412, 915],
  ]) {
    const { p, ctx, problems } = await openApp(browser, os, { ...phones[os], width, height, fresh: true });
    try {
      const scripts = requestedScripts(p);
      await p.emulateMedia({ reducedMotion: 'no-preference' });
      await p.goto(site + '/', { waitUntil: 'commit' });
      // Sample a center in the first ready frame. Locator.tap() would wait
      // for motion to settle and could scroll the card before the first tap.
      const point = await p.waitForFunction(`(() => {
        if (!(${ready})) return false;
        const card = document.querySelector('.welcome .lang-card [lang="ja"]').closest('button');
        const rect = card.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      })()`);
      const { x, y } = await point.jsonValue();
      await p.touchscreen.tap(x, y);
      await point.dispose();
      const selected = () => p.evaluate(() =>
        [...document.querySelectorAll('.welcome .lang-card[aria-pressed="true"]')].map(card =>
          card.querySelector('[lang]').lang));
      assert.deepEqual(await selected(), ['ja'], 'one first tap selects Japanese');
      console.log(os, width, 'Welcome used', scripts.size, 'distinct JavaScript files');
      assert.ok(scripts.size <= 24, 'Too many startup modules');
      for (const file of ['study', 'session', 'exercises', 'stats', 'handsfree']) {
        assert.ok(!scripts.has('/js/' + file + '.js'), 'Welcome should defer ' + file);
      }
      assert.equal(await p.locator('.welcome.enter').count(), 1, 'A normal launch keeps the Welcome entrance');
      for (const view of ['learn', 'read', 'word', 'sync', 'search', 'home', 'practice',
        'handsfree', 'review', 'journey', 'settings', 'me', 'progress']) {
        assert.ok(!scripts.has('/js/views/' + view + '.js'), 'Welcome should defer ' + view);
      }
      checkCourseRequests(scripts);
      await p.reload();
      await p.waitForFunction(ready);
      assert.deepEqual(await selected(), ['tr'], 'an unconfirmed first tap must not change the saved course');
      await p.evaluate(() => { document.hasFocus = () => false; });
      assert.equal(await p.evaluate(script), 'blocked', 'a visible but unfocused page is not ready');
      await p.evaluate(() => { delete document.hasFocus; });
      assert.equal(await p.evaluate(script), 'ready');
      checkCourseRequests(scripts);
      await p.evaluate(() => {
        const overlay = document.createElement('div');
        overlay.id = 'boot';
        document.body.append(overlay);
      });
      assert.equal(await p.evaluate(script), 'intro');
      for (const stage of ['storage', 'erase', 'course', 'render', 'handoff', 'unknown']) {
        await p.locator('#boot').evaluate((el, value) => { el.dataset.phase = value; }, stage);
        assert.equal(await p.evaluate(script), stage === 'unknown' ? 'intro' : stage);
      }
      await p.locator('#boot').evaluate(el => el.className = 'failed');
      assert.equal(await p.evaluate(script), 'boot-error');
      await p.locator('#boot').evaluate(el => el.remove());
      for (const [selector, stage] of [['.welcome-hero h1', 'heading'], ['.welcome .lang-card', 'language']]) {
        const item = p.locator(selector).first();
        await item.evaluate(el => el.style.visibility = 'hidden');
        assert.equal(await p.evaluate(script), stage);
        await item.evaluate(el => el.style.removeProperty('visibility'));
      }
      // Check each choice, including the second row. A missing card must
      // fail even when all remaining cards are visible and enabled.
      const cards = p.locator('.welcome .lang-card');
      assert.equal(await cards.count(), 4);
      for (const card of await cards.all()) {
        await card.evaluate(el => { el.disabled = true; });
        assert.equal(await p.evaluate(script), 'language');
        await card.evaluate(el => { el.disabled = false; });
      }
      await cards.last().evaluate(el => { el.classList.replace('lang-card', 'missing-card'); });
      assert.equal(await p.evaluate(script), 'language');
      await p.locator('.missing-card').evaluate(el => { el.classList.replace('missing-card', 'lang-card'); });
      // An opacity-zero control can still win a hit test during the entrance.
      for (const [selector, stage] of [['.welcome-body', 'heading'], ['.welcome .lang-card', 'language'], ['.welcome-foot', 'continue']]) {
        const item = p.locator(selector).first();
        await item.evaluate(el => el.style.setProperty('opacity', '0', 'important'));
        assert.equal(await p.evaluate(script), stage, `A transparent ${selector} cannot be ready`);
        await item.evaluate(el => el.style.removeProperty('opacity'));
      }
      const next = p.locator('.welcome-foot .step-next');
      await next.evaluate(el => { el.disabled = true; });
      assert.equal(await p.evaluate(script), 'continue');
      await next.evaluate(el => { el.disabled = false; });
      assert.equal(await p.evaluate(script), 'ready');
      await next.tap();
      await p.waitForURL('**/#/welcome/goal');
      await p.locator('.welcome .choice-grid').waitFor();
      checkCourseRequests(scripts, 'tr');
      assert.equal(await p.evaluate(script), 'route');
      assert.deepEqual(problems, []);
    } finally { await ctx.close(); }
  }
  console.log('Welcome first tap, focus, reload, disabled controls and Continue checked at phone and tablet sizes.');
}

// Exercise a watch request in a separate paired iPhone profile so a test
// round cannot leak into the phone screenshot or transfer fixtures.
async function checkWatch(browser) {
  const { ctx, p, go, button, problems } = await openApp(browser, 'ios', phones.ios);
  try {
    await go('');
    const lesson = p.locator('a[href="#/learn/essentials"]').first();
    await lesson.scrollIntoViewIfNeeded();
    const box = await lesson.boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.down();
    assert.equal(await requestPractice(p), false, 'the lesson press wins before its click changes the URL');
    await p.mouse.up();
    await p.locator('body.in-session').waitFor();
    assert.equal(await requestPractice(p), false, 'cannot leave a lesson');
    assert.equal(await p.evaluate(() => location.hash), '#/learn/essentials');
    await go('mywords');
    const draft = p.locator('#mw-tr');
    await draft.fill('unfinished');
    await draft.blur();
    assert.equal(await requestPractice(p), false, 'a draft is still busy after the keyboard closes');
    assert.equal(await draft.inputValue(), 'unfinished');
    await go('');
    await p.locator('.wotd').waitFor();
    await p.keyboard.down('Space');
    assert.equal(await requestPractice(p), false, 'an activation key is still held');
    await p.keyboard.up('Space');
    // Isolate the microphone guard from the separate route guard. A native
    // permission prompt can still be open while the lesson is closing.
    await p.evaluate(async () => {
      const speech = await import('/js/speech.js');
      mock.holdRecording = true;
      mock.recording = speech.startRecording({ maxMs: 60000 });
    });
    assert.equal(await requestPractice(p), false, 'cannot interrupt a pending microphone grant');
    await p.evaluate(async () => { mock.grantRecording(); await mock.recording; });
    assert.equal(await requestPractice(p), false, 'a live recording owns the microphone');
    await p.evaluate(() => { mock.active(false); mock.active(true); });
    assert.equal(await p.evaluate(async () => (await mock.recording).stopped), null);
    assert.equal(await p.evaluate(() => mock.released), 1);
    assert.equal(await p.evaluate(() => location.hash), '#/', 'declined requests do not replay on resume');
    await p.evaluate(() => {
      const dialog = document.createElement('dialog');
      document.body.append(dialog);
      dialog.showModal();
    });
    assert.equal(await requestPractice(p), false, 'a modal on Home keeps focus');
    await p.evaluate(() => {
      document.querySelector('dialog').remove();
      mock.active(false);
    });
    assert.equal(await requestPractice(p), false, 'inactive app stays put');
    await p.evaluate(() => { mock.active(true); mock.holdModel = true; });
    await p.locator('button.play').first().tap();
    await p.waitForFunction(() => !!mock.finishModel);
    assert.equal(await requestPractice(p), false, 'playing word stays audible');
    await p.evaluate(() => { mock.holdModel = false; mock.finishModel(); });
    await p.waitForFunction(async () => !(await import('/js/speech.js')).nativeAudioBusy());
    for (const request of [{ action: 'start', value: 0 }, { action: 'practice', value: 1 },
      { action: 'practice', value: 0, route: '/practice/mixed' }]) assert.equal(await requestPractice(p, request), false);
    const state = () => p.evaluate(() => [localStorage.getItem('lisan:v1'), mock.starts, mock.prompts, mock.clips, mock.spoken]);
    const before = await state();
    await p.dispatchEvent('.wotd', 'pointerdown', { pointerType: 'touch', pointerId: 7 });
    assert.equal(await requestPractice(p), false, 'touch is still held');
    await p.dispatchEvent('.wotd', 'pointercancel', { pointerType: 'touch', pointerId: 7 });
    assert.equal(await requestPractice(p), true, 'a cancelled gesture no longer blocks Practice');
    await p.waitForURL('**/#/practice');
    await button('Start').waitFor();
    assert.deepEqual(await state(), before, 'navigation alone never starts a round or changes progress');
    const mode = p.locator('.practice-modes button').filter({ hasText: 'Listening' });
    await mode.tap();
    assert.equal(await requestPractice(p), true, 'already on Practice');
    assert.equal(await mode.getAttribute('aria-pressed'), 'true', 'do not reset the selected exercise');
    await p.goBack();
    await p.locator('.wotd').waitFor();
    assert.equal(await requestPractice(p), true, 'one Back returns to Home');
    await button('Start').tap();
    await p.locator('body.in-session').waitFor();
    assert.equal(await requestPractice(p), false, 'active practice round remains in progress');

    // On iPhone a touch can advance Quick recall without focusing its button.
    await p.evaluate(async () => {
      const store = await import('/js/store.js');
      const { markKnown } = await import('/js/srs.js');
      store.resetProgress('tr');
      for (const id of ['merhaba', 'selam', 'evet']) store.setCard('tr', id, markKnown());
      store.flush();
    });
    await go('');
    const recall = p.locator('.recall-card');
    const word = recall.locator('strong');
    const first = await word.innerText();
    await button('Reveal meaning').tap();
    assert.equal(await requestPractice(p), false, 'a revealed meaning stays visible');
    await button('Next word').tap();
    await recall.locator('button').blur();
    const second = await word.innerText();
    assert.notEqual(second, first);
    assert.equal(await recall.locator('.recall-answer').count(), 0);
    assert.equal(await requestPractice(p), false, 'an unfocused middle word is still in progress');
    assert.equal(await word.innerText(), second);
    for (let i = 0; i < 2; i++) {
      await button('Reveal meaning').tap();
      await button('Next word').tap();
    }
    assert.equal(await word.innerText(), first);
    assert.equal(await requestPractice(p), true, 'finishing the round releases Home');
    await p.goBack();
    await button('Reveal meaning').tap();
    await p.locator('.tabbar a[href="#/me"]').tap();
    await p.waitForURL('**/#/me');
    await p.locator('.tabbar a[href="#/me"].active').waitFor();
    assert.equal(await requestPractice(p), true, 'phone navigation can end Quick recall early');
    assert.deepEqual(problems, []);
    console.log('iPhone watch navigation and interruption checks passed');
  } finally { await ctx.close(); }
}

(async () => {
  assert.ok(['chromium', 'webkit'].includes(engine), 'MOBILE_BROWSER must be chromium or webkit');
  if (output) mkdirSync(path.join(output, 'devices'), { recursive: true });
  // Repaint whole tiles in Chromium. Reusing partial tiles across tab changes
  // can alter antialiasing around the Me cards even with identical content.
  const browser = engine === 'webkit'
    ? await webkit.launch({ executablePath: process.env.SMOKE_WEBKIT })
    : await chromium.launch({ executablePath: process.env.SMOKE_CHROMIUM, args: ['--disable-partial-raster'] });
  try {
    console.log(engine, browser.version(), engine === 'webkit' ? 'simulated offline events' : 'browser offline mode');
    await Promise.all(['ios', 'android'].map(os => checkDeferredRoutes(browser, os)));
    await Promise.all(['ios', 'android'].map(os => checkRouteRecovery(browser, os)));
    await Promise.all(['ios', 'android'].map(os => checkFirstRouteAndFocus(browser, os)));
    await Promise.all(['ios', 'android'].map(os => checkSavedPhraseFocus(browser, os)));
    await Promise.all(['ios', 'android'].map(os => checkIntroFade(browser, os)));
    await Promise.all(['ios', 'android'].map(os => checkIntroStatus(browser, os)));
    await Promise.all(['ios', 'android'].map(os => checkDelayedSearchFocus(browser, os)));
    await Promise.all(['ios', 'android'].map(os => checkSearchUnderSettings(browser, os)));
    const [appleChoices, androidChoices] = await Promise.all(
      ['ios', 'android'].map(os => checkWelcomeNavigation(browser, os)));
    for (const name of ['welcome-320-focus', 'welcome-360-xl']) {
      assert.ok(appleChoices.get(name).equals(androidChoices.get(name)), 'Different keyboard focus in ' + name);
    }
    console.log('Two identical compact Welcome pairs with Arabic focused.');
    await checkWelcomeProbe(browser);
    await checkWindows(browser, false);
    await checkWindows(browser, true);
    await checkWatch(browser);
    await Promise.all(['ios', 'android'].map(os => checkReminderLaunch(browser, os)));
    await Promise.all(['ios', 'android'].map(os => checkHandsFreeInterrupt(browser, os)));
    for (const route of ['speak/drill', 'read/first-day-introduction/practice/repeat']) {
      await Promise.all(['ios', 'android'].map(os => checkPrivateReplay(browser, os, route)));
    }
    const [ios, android] = await Promise.all([check(browser, 'ios'), check(browser, 'android')]);
    await ios.receive(android.encrypted);
    await android.receive(ios.encrypted);
    assert.deepEqual(ios.screens, android.screens);
    assert.deepEqual([...ios.paired.keys()], [...android.paired.keys()]);
    const different = [...ios.paired.keys()].filter(name => !ios.paired.get(name).equals(android.paired.get(name)));
    assert.deepEqual(different, [], 'Different paired screenshots. Set PARITY_SHOTS to inspect both copies: ' + different.join(', '));
    console.log(ios.paired.size, 'identical 390x844 screen pairs including setup and the merged phrasebook.');
    console.log('Matching screen titles, tab destinations and theme colors on both simulated bridges.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
