// Exercise the built app over two simulated Capacitor bridges. No phone,
// credentials or network required. Set PARITY_SHOTS to keep screenshots.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { patientHand } = require('./smoke.cjs');
const site = 'https://verbuzo.invalid';
const engine = process.env.MOBILE_BROWSER ?? 'chromium';
const output = process.env.PARITY_SHOTS;
const locales = ['tr-TR', 'uk-UA', 'ja-JP', 'ar-SA', 'ar-EG', 'en-US'];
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

function bridge({ os, locales, lockedStore }) {
  // Unlike the in-page bridge, a notification already in the tray survives a reload.
  if (!sessionStorage.getItem('seeded')) sessionStorage.setItem('tray', JSON.stringify([4100, 4127, 91]));
  if (!sessionStorage.getItem('seeded')) localStorage.setItem('lisan:v1', JSON.stringify({
    settings: { onboarded: true, autoplay: false, lang: 'tr', gameOn: false }, progress: {
      tr: { fav: { [os === 'ios' ? 'merhaba' : 'selam']: { last: 100 } } },
    }, game: {},
  }));
  // Simulate an interrupted erase with a stale profile in the other store.
  // Seed this document only. Recovery must reload into a genuinely empty profile.
  if (lockedStore && !sessionStorage.getItem('seeded')) {
    const key = 'lisan:v1';
    const marker = '{"erasing":true}';
    if (lockedStore === 'Preferences') {
      sessionStorage.setItem('mirror', marker);
      sessionStorage.setItem('denyRead', '1');
    } else {
      sessionStorage.setItem('mirror', localStorage.getItem(key));
      localStorage.setItem(key, marker);
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function (name) {
        if (this === localStorage && name === key && !mock.unlocked) throw new Error('synthetic storage lock');
        return get.call(this, name);
      };
    }
  }
  sessionStorage.setItem('seeded', '1');
  const voices = locales.map(lang => ({ lang, name: lang, voiceURI: lang, localService: true }));
  voices.push({ lang: 'tr-TR', name: 'Online Turkish', voiceURI: 'tr-network', localService: false });
  voices.push({ lang: 'ar-EG', name: 'Second Egyptian', voiceURI: 'eg2', localService: true });
  const events = new Map();
  const mock = window.mock = {
    mic: 'denied', notify: 'denied', starts: 0, stops: 0, clips: 0, released: 0, pending: {},
    emit(event, detail) { for (const fn of events.get(event) || []) fn(detail); },
    background() { this.emit(os === 'ios' ? 'pause' : 'appStateChange', { isActive: false }); },
    // The learner can only tap again once the app is back in front.
    foreground() { this.emit('appStateChange', { isActive: true }); },
  };
  // WebKit can ignore assignments to the native getUserMedia method.
  const mediaDevices = {
    // A real track is enabled; the recorder ignores an input that is not.
    getUserMedia: async () => ({ getTracks: () => [{ enabled: true, stop() { mock.released++; } }] }),
  };
  Object.defineProperty(navigator, 'mediaDevices', { value: mediaDevices });
  Object.defineProperty(navigator, 'onLine', { get: () => sessionStorage.getItem('mockOffline') !== '1' });
  window.MediaRecorder = class {
    start() { this.state = 'recording'; mock.clips++; }
    // An empty recording is discarded, so hand over some synthetic audio first.
    stop() {
      this.state = 'inactive';
      queueMicrotask(() => { this.ondataavailable?.({ data: new Blob(['synthetic recording']) }); this.onstop(); });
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
      return { remove: () => events.get(event).delete(fn) };
    },
    async nativePromise(plugin, method, opts) {
      switch (plugin + '.' + method) {
        case 'SystemBars.setStyle': mock.bars = opts.style; break;
        case 'TextToSpeech.getSupportedVoices': return { voices };
        case 'TextToSpeech.speak': mock.voice = voices[opts.voice]?.voiceURI; mock.rate = opts.rate; mock.order?.push('speak'); break;
        case 'SpeechRecognition.available': return { available: true };
        case 'SpeechRecognition.getSupportedLanguages': return { languages: locales };
        case 'SpeechRecognition.checkPermissions': return { speechRecognition: 'prompt' };
        case 'SpeechRecognition.requestPermissions':
          if (mock.mic === 'pending') return new Promise(resolve => { mock.allow = () => resolve({ speechRecognition: 'granted' }); });
          return { speechRecognition: mock.mic };
        case 'SpeechRecognition.start':
          mock.starts++;
          mock.order?.push('mic start');
          return new Promise(resolve => { mock.respond = () => resolve({ matches: ['test'] }); });
        case 'SpeechRecognition.stop': mock.stops++; mock.order?.push('mic stop'); break;
        case 'LocalNotifications.checkPermissions':
        case 'LocalNotifications.requestPermissions': return { display: mock.notify };
        case 'LocalNotifications.getAll':
          if (opts.state !== 'SCHEDULED') throw new Error('Expected a pending reminder lookup');
          return { notifications: Object.values(mock.pending) };
        case 'LocalNotifications.schedule': for (const n of opts.notifications) mock.pending[n.id] = n; break;
        case 'LocalNotifications.cancel': for (const n of opts.notifications) delete mock.pending[n.id]; break;
        case 'LocalNotifications.getDeliveredNotifications':
          return { notifications: JSON.parse(sessionStorage.getItem('tray')).map(id => ({ id })) };
        case 'LocalNotifications.removeDeliveredNotifications': {
          const remove = new Set(opts.notifications.map(n => n.id));
          const kept = JSON.parse(sessionStorage.getItem('tray')).filter(id => !remove.has(id));
          sessionStorage.setItem('tray', JSON.stringify(kept));
          break;
        }
        case 'Filesystem.writeFile':
          mock.file = opts;
          (mock.exports ||= new Set()).add(opts.path.split('/').slice(0, 2).join('/'));
          return { uri: 'file:///cache/' + opts.path };
        // Like the real plugin: a missing folder is an error, the cache root always lists.
        case 'Filesystem.readdir':
          if (!opts.path) return { files: [] };
          if (!mock.exports?.size) throw new Error("'readdir' failed because file at '" + opts.path + "' does not exist.");
          return { files: [...mock.exports].map(dir => ({ name: dir.split('/')[1], type: 'directory' })) };
        case 'Filesystem.rmdir': mock.exports?.delete(opts.path); break;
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

async function openPhone(browser, os, lockedStore, locale = 'en-US') {
  const { width, height, ua } = phones[os];
  const ctx = await browser.newContext({
    viewport: { width, height }, userAgent: ua, isMobile: true, hasTouch: true,
    serviceWorkers: 'block', reducedMotion: 'reduce', colorScheme: 'light', locale, timezoneId: 'UTC',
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
  await p.addInitScript(bridge, { os, locales, lockedStore });
  await p.addInitScript(patientHand);
  return { p, ctx, width, height, problems };
}

// Exercise the packaged lesson header without changing the profiles used for screenshot pairs.
async function checkLessonHeader(browser, os) {
  const { p, ctx, problems } = await openPhone(browser, os);
  try {
    await p.goto(site + '/#/practice/flashcard/all');
    const head = p.locator('.session-head');
    await head.waitFor();
    // Simulate a long streak and XP. These chips normally appear after answering.
    await head.evaluate(el => {
      document.documentElement.dataset.textSize = 'xl';
      const combo = el.querySelector('.session-combo');
      combo.hidden = false;
      combo.textContent = '🔥 12';
      const xp = el.querySelector('.session-xp');
      xp.hidden = false;
      xp.dataset.xp = '120';
      xp.querySelector('b').textContent = '+120';
      el.querySelector('.session-count').textContent = '13 / 15';
    });
    for (const [width, inset] of [[320, 69], [420, 82], [430, 0], [744, 69], [1024, 0]]) {
      await p.setViewportSize({ width, height: 820 });
      const fits = await head.evaluate(async (el, left) => {
        document.documentElement.style.setProperty('--window-controls-left', left + 'px');
        await document.fonts.ready;
        const rect = name => el.querySelector(name).getBoundingClientRect();
        const line = parseFloat(getComputedStyle(el.querySelector('.session-count')).lineHeight);
        return rect('.session-exit').left >= left && rect('.session-meter').width >= 40 &&
          rect('.session-count').height <= line + 1 && el.scrollWidth <= el.clientWidth + 1;
      }, inset);
      assert.ok(fits, os + ' lesson header clipped at ' + width + 'px with inset ' + inset);
    }
    assert.deepEqual(problems, []);
    console.log(os, 'lesson exit, progress and count fit five window sizes at XL');
  } finally { await ctx.close(); }
}

// iOS lets a learner choose Verbuzo's language in its own Settings; the app finds another navigator.language at its next start.
async function checkPhoneLanguage(browser, os) {
  const { p, ctx, problems } = await openPhone(browser, os);
  try {
    await p.addInitScript(() => {
      const chosen = sessionStorage.getItem('phone-language') || 'en-US';
      Object.defineProperty(navigator, 'language', { configurable: true, get: () => chosen });
      Object.defineProperty(navigator, 'languages', { configurable: true, get: () => [chosen] });
    });
    const started = async () => {
      await p.locator('#boot').waitFor({ state: 'detached' });
      await p.locator('#view > *').first().waitFor();
      await p.waitForTimeout(250); // the question comes when the start screen has gone
    };
    const start = async (language) => {
      await p.evaluate((chosen) => sessionStorage.setItem('phone-language', chosen), language);
      await p.reload();
      await started();
    };
    const question = p.locator('#ask-question');
    const from = () => p.evaluate(async () => (await import('/js/store.js')).getSettings().from);
    await p.goto(site);
    await started();
    await p.evaluate(async () => {
      const store = await import('/js/store.js');
      store.updateSettings({ onboarded: true, lang: 'tr', from: 'en' });
      store.flush();
      location.hash = '#/';
    });
    await start('en-GB');
    assert.equal(await question.count(), 0, os + ' asks nothing while the phone speaks as before');
    await start('ar-SA');
    assert.match(await question.innerText(), /^Arabic is now chosen/, os);
    await p.locator('#ask-no').click();
    await start('ar-SA');
    assert.equal(await question.count(), 0, os + ' asks once for each change');
    assert.equal(await from(), 'en');
    await start('tr-TR'); // the language that is being learned cannot explain itself
    assert.equal(await question.count(), 0);
    assert.match(await p.locator('#toast').innerText(), /^Turkish is the language you are learning/, os);
    await start('de-DE');
    assert.equal(await question.count(), 0, os + ' does not speak German');
    await start('uk-UA');
    await p.locator('#ask-yes').click();
    await p.waitForFunction(() => document.querySelector('.tabbar')?.innerText.includes('Головна'));
    await started();
    assert.equal(await from(), 'uk');
    assert.equal(await question.count(), 0);
    assert.deepEqual(problems, []);
  } finally { await ctx.close(); }
}

async function checkInterruptedErase(browser, os) {
  for (const storage of ['Preferences', 'WebView']) {
    // Which language the learner reads cannot be read either when the WebView's storage is closed: then it is the phone's.
    const inUkrainian = storage === 'WebView';
    const { p, ctx, problems } = await openPhone(browser, os, storage, inUkrainian ? 'uk-UA' : 'en-US');
    try {
      await p.goto(site + '/');
      await p.getByText(inUkrainian ? /не вдалося перевірити збережений прогрес/ : /couldn’t check your saved progress/).waitFor();
      assert.equal(await p.locator('#boot-retry').innerText(), inUkrainian ? 'Спробувати ще раз' : 'Try again');
      assert.equal(await p.locator('#view').count(), 0, os + ' exposed a stale profile');
      await p.evaluate(() => { mock.unlocked = true; sessionStorage.removeItem('denyRead'); });
      await p.locator('#boot-retry').click();
      await p.waitForURL('**/#/welcome');
      await p.locator('#welcome-lang').waitFor();
      const oldWord = os === 'ios' ? 'merhaba' : 'selam';
      const cleared = await p.evaluate(word => [localStorage.getItem('lisan:v1'), sessionStorage.getItem('mirror')]
        .every(value => !value?.includes(word)), oldWord);
      assert.ok(cleared, os + ' revived a stale profile after ' + storage + ' recovery');
      assert.deepEqual(await p.evaluate(() => JSON.parse(sessionStorage.getItem('tray'))), [91],
        os + ' interrupted erase must remove only study messages');
      assert.deepEqual(problems, []);
    } finally { await ctx.close(); }
  }
  console.log(os, 'blocked WebView and Preferences reads, retry and interrupted erase passed');
}

async function checkAndroidBack(p) {
  const query = p.locator('#view input').first();
  await query.fill('merhaba');
  await p.locator('.top-settings').click();
  const panel = p.locator('aside.panel');
  await panel.waitFor();
  // Capacitor sends pause before appStateChange on Android. Back during
  // this interval must not forward Escape into the covered dialog.
  const forwarded = await p.evaluate(() => {
    let escape = false;
    const observe = e => { if (e.key === 'Escape') escape = true; };
    window.addEventListener('keydown', observe, true);
    mock.emit('pause');
    mock.emit('backButton', { canGoBack: true });
    window.removeEventListener('keydown', observe, true);
    return escape;
  });
  assert.equal(forwarded, false);
  assert.ok(p.url().endsWith('#/settings'));
  await p.evaluate(() => { mock.foreground(); mock.emit('backButton', { canGoBack: true }); });
  await panel.waitFor({ state: 'detached' });
  assert.equal(await query.inputValue(), 'merhaba');
  console.log('Android Back on pause, resume and returning to Search passed');
}

// A key that arrives while the app is covered, hidden or paused leaves the
// open dialog alone. Typing with an input method is never interrupted.
async function checkCoveredKeys(p, os) {
  await p.locator('.top-settings').click();
  const panel = p.locator('aside.panel');
  await panel.waitFor();
  const reached = await p.evaluate(() => {
    const seen = [];
    let name;
    const listen = () => seen.push(name);
    document.addEventListener('keydown', listen);
    const press = (label, init = {}) => {
      name = label;
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: init.isComposing ? 'Enter' : 'Escape', bubbles: true, cancelable: true, ...init }));
    };
    document.hasFocus = () => false;
    press('unfocused');
    press('composing', { isComposing: true });
    delete document.hasFocus;
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    press('hidden');
    delete document.hidden;
    mock.emit('pause');
    press('paused');
    mock.foreground();
    document.removeEventListener('keydown', listen);
    return seen;
  });
  assert.deepEqual(reached, ['composing']);
  assert.ok(await panel.isVisible());
  await p.keyboard.press('Escape');
  await panel.waitFor({ state: 'detached' });
  console.log(os, 'keys while covered, hidden or paused leave Settings open');
}

async function check(browser, os) {
  verifyBundle(os);
  await checkInterruptedErase(browser, os);
  await checkLessonHeader(browser, os);
  await checkPhoneLanguage(browser, os);
  const { p, ctx, width, height, problems } = await openPhone(browser, os);
  const screens = {};
  const paired = new Map();
  // The page reads navigator.onLine from sessionStorage (see bridge): Chromium 148 (Playwright's 1223)
  // answers true again after an offline reload, though its network is still cut. Chromium's network is
  // really cut and sends its own event. WebKit's cannot be: it then blocks even the intercepted local
  // files on a reload, so it gets the event by hand and only the route restriction.
  const setOffline = async offline => {
    await p.evaluate(value => sessionStorage.setItem('mockOffline', value ? '1' : '0'), offline);
    if (engine === 'chromium') return ctx.setOffline(offline);
    return p.evaluate(value => window.dispatchEvent(new Event(value ? 'offline' : 'online')), offline);
  };
  const button = name => p.getByRole('button', { name, exact: true }).first();
  const go = async route => {
    await p.goto(site + '/#/' + route);
    await p.locator('#boot').waitFor({ state: 'detached' });
    await p.waitForFunction(() => window.__lisanBooted && document.querySelector('#view > *'));
    await p.evaluate(() => document.fonts.ready);
    assert.doesNotMatch(await p.locator('#view').innerText(), /something went wrong|page not found/i);
  };
  // One sentence of Settings > Audio differs on purpose: the iPhone app names only Apple. Check each
  // phone's own, then give both the same words, so that every other pixel of a pair is still compared.
  // (The Arabic audio pair came with the five courses, the sentence with 1.0.0: together they differed.)
  const sameProviderWords = async () => {
    const provider = p.locator('.hint', { hasText: 'Speech recognition depends on' });
    const wording = await provider.textContent();
    if (os === 'ios') assert.match(wording, /Your iPhone or iPad may send audio to Apple for transcription\.$/);
    else assert.match(wording, /may send audio to Google, Apple or your browser provider for transcription\.$/);
    await provider.evaluate((el) => { el.textContent = 'Speech recognition depends on the language and connection.'; });
  };

  const shot = async (name, compare = false) => {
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

  if (os === 'android') {
    await go('search');
    await checkAndroidBack(p);
  } else await go('');
  await checkCoveredKeys(p, os);
  for (const route of tabs) {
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
  await setOffline(true);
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
  await setOffline(false);
  const mic = button('Speak now');
  await mic.click();
  await p.getByText(/Microphone or speech recognition access is off/).waitFor();
  await p.evaluate(() => { mock.mic = 'pending'; });
  await mic.click();
  await p.waitForFunction(() => !!mock.allow);
  await p.evaluate(() => { mock.voice = null; });
  await button('Listen').click();
  await p.locator('.speak-status', { hasText: 'Stopped.' }).waitFor();
  await p.waitForFunction(() => !!mock.voice);
  await p.evaluate(() => { mock.allow(); mock.allow = null; });
  await mic.click();
  await p.waitForFunction(() => !!mock.allow);
  assert.equal(await p.evaluate(() => mock.starts), 0);
  await button('Next').click();
  await p.evaluate(() => { mock.allow(); mock.mic = 'granted'; });
  await mic.click();
  await p.waitForFunction(() => mock.starts === 1);
  await p.evaluate(() => { mock.background(); mock.respond(); });
  await mic.waitFor();
  assert.equal(await p.evaluate(() => mock.stops), 1);
  assert.equal(await p.locator('.speak-result:visible').count(), 0);
  await p.evaluate(() => mock.foreground());
  await button('Record myself').click();
  await p.locator('.recording').waitFor();
  await p.evaluate(() => mock.background());
  await button('Record myself').waitFor();
  assert.equal(await p.evaluate(() => mock.released), 1);
  assert.equal(await button('Mine').count(), 0);
  await p.evaluate(() => mock.foreground());
  await button('Record myself').click();
  await p.locator('.recording').waitFor();
  await p.evaluate(() => { mock.voice = null; });
  await button('Slowly').click();
  await button('Record myself').waitFor();
  await p.waitForFunction(() => !!mock.voice);
  assert.equal(await p.evaluate(() => mock.released), 2);
  assert.equal(await button('Mine').count(), 0);
  // Playing the word closes an open microphone first, so it can't score itself.
  await p.evaluate(() => { mock.order = []; });
  await mic.click();
  await p.waitForFunction(() => mock.starts === 2);
  await button('Listen').click();
  await p.locator('.speak-status', { hasText: 'Stopped.' }).waitFor();
  await p.waitForFunction(() => mock.order.includes('speak'));
  // Opening the microphone stops any speech, then the tap stops the microphone.
  assert.deepEqual(await p.evaluate(() => mock.order), ['mic start', 'mic stop', 'speak']);
  await mic.waitFor();
  assert.equal(await mic.evaluate(el => getComputedStyle(el).touchAction), 'manipulation');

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
  assert.deepEqual(await p.evaluate(() => JSON.parse(sessionStorage.getItem('tray'))), [4100, 4127, 91],
    os + ' turning reminders off should leave delivered messages alone');

  await p.evaluate(n => mock.emit('localNotificationActionPerformed', { actionId: 'tap', notification: n }), pending[0]);
  await p.waitForURL('**/#/review');

  async function chooseLanguage(code) {
    await go('language');
    await p.locator('.lang-card[data-lang=' + code + ']').click();
    await p.waitForURL('**/#/');
    await p.locator('.lang-pill [lang=' + code + ']').waitFor();
    await p.locator('#boot').waitFor({ state: 'detached' });
  }
  for (const code of ['en', 'uk', 'ja', 'ar']) {
    await chooseLanguage(code);
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('lisan:v1')).settings.from),
      code === 'en' ? 'tr' : 'en');
    await go('settings/audio');
    await p.locator('#voice-test').click();
    await p.waitForFunction(code => mock.voice?.startsWith(code + '-'), code);
    if (code === 'en') {
      // Selecting the current target as the source swaps both languages in one save.
      await go('language');
      const source = p.locator('[data-language-from]');
      assert.equal(await source.inputValue(), 'tr');
      await source.selectOption('en');
      await p.locator('.lang-card.selected[data-lang=tr]').waitFor();
      assert.equal(await source.inputValue(), 'en');
    }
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
    await sameProviderWords();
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
    await p.keyboard.press('Escape');
    await p.locator('.show-mode').waitFor({ state: 'detached' });
    await go('settings/display');
    await shot('appearance', true);
    await go('settings/audio');
    await setOffline(true);
    await p.getByText(/Saved voice unavailable/).waitFor();
    await sameProviderWords();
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
    await p.evaluate(() => {
      mock.locked = true;
      for (const id of [4100, 4127, 91]) mock.pending[id] = { id };
    });
    await button('Erase all data').click();
    await p.locator('#ask-yes').click();
    await button('Retry erasing data').waitFor();
    assert.deepEqual(await p.evaluate(() => Object.keys(mock.pending)), ['91']);
    assert.deepEqual(await p.evaluate(() => JSON.parse(sessionStorage.getItem('tray'))), [91]);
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
    await shot('welcome', true);
    for (const step of ['goal', 'sound', 'start']) {
      await button('Continue').click();
      await p.waitForURL('**/#/welcome/' + step);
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

    assert.deepEqual(problems, []);
    await ctx.close();
    console.log(os, width + 'x' + height, 'navigation, themes, offline relaunch, all course voices, microphone, reminders, encrypted transfer, storage recovery, erase retry and extra large reader controls passed');
  }
  return { screens, paired, encrypted, receive };
}

/**
 * Two pictures that should be the same and are not: where they differ, and both are kept beside the log. On 31 December
 * 2026 the reminders differed in one run of 25, and nobody could say why, because the pictures were gone with the run.
 */
async function whereDifferent(browser, name, pair) {
  const dir = process.env.CHECK_LOG_DIR || tmpdir();
  for (const os of ['ios', 'android']) writeFileSync(path.join(dir, `different-${name}-${os}.png`), pair[os]);
  const page = await browser.newPage();
  try {
    const said = await page.evaluate(async (pictures) => {
      const [a, b] = await Promise.all(pictures.map(async (data) => {
        const image = Object.assign(new Image(), { src: `data:image/png;base64,${data}` });
        await image.decode();
        const pen = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d');
        pen.drawImage(image, 0, 0);
        return pen.getImageData(0, 0, image.width, image.height);
      }));
      if (a.width !== b.width || a.height !== b.height) return `${a.width}x${a.height} and ${b.width}x${b.height}`;
      let count = 0, left = a.width, top = a.height, right = 0, bottom = 0;
      for (let i = 0; i < a.data.length; i += 4) {
        if (a.data[i] === b.data[i] && a.data[i + 1] === b.data[i + 1] && a.data[i + 2] === b.data[i + 2]) continue;
        const x = (i / 4) % a.width, y = Math.floor(i / 4 / a.width);
        count++; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
      return `${count} pixels, from ${left},${top} to ${right},${bottom} of ${a.width}x${a.height}`;
    }, [pair.ios.toString('base64'), pair.android.toString('base64')]);
    return `different: ${name}, ${said}. Both are in ${dir}`;
  } finally { await page.close(); }
}

(async () => {
  assert.ok(['chromium', 'webkit'].includes(engine), 'MOBILE_BROWSER must be chromium or webkit');
  if (output) mkdirSync(path.join(output, 'devices'), { recursive: true });
  const browser = engine === 'webkit'
    ? await webkit.launch({ executablePath: process.env.SMOKE_WEBKIT })
    // Repaint each full frame. Partial rasterization can leave different edge pixels
    // after the same navigation. Keep every pixel in the comparison below.
    : await chromium.launch({ executablePath: process.env.SMOKE_CHROMIUM, args: ['--disable-partial-raster'] });
  try {
    console.log(engine, browser.version(), engine === 'webkit' ? 'simulated offline events' : 'network really cut when offline');
    const [ios, android] = await Promise.all([check(browser, 'ios'), check(browser, 'android')]);
    await ios.receive(android.encrypted);
    await android.receive(ios.encrypted);
    assert.deepEqual(ios.screens, android.screens);
    assert.deepEqual([...ios.paired.keys()], [...android.paired.keys()]);
    const different = [...ios.paired.keys()].filter(name => !ios.paired.get(name).equals(android.paired.get(name)));
    for (const name of different) console.log(await whereDifferent(browser, name, { ios: ios.paired.get(name), android: android.paired.get(name) }));
    assert.deepEqual(different, [], 'Different paired screenshots: ' + different.join(', '));
    console.log(ios.paired.size, 'identical 390x844 screen pairs including setup and the merged phrasebook.');
    console.log('Matching screen titles, tab destinations and theme colors on both simulated bridges.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
