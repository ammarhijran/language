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

function bridge({ os, locales, simulateOffline, lockedStore }) {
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
    mic: 'denied', notify: 'denied', starts: 0, stops: 0, prompts: 0, spoken: 0, clips: 0, released: 0, pending: {},
    emit(event, detail) { for (const fn of events.get(event) || []) fn(detail); },
    background() { this.emit(os === 'ios' ? 'pause' : 'appStateChange', { isActive: false }); },
    // The learner can only tap again once the app is back in front.
    foreground() { this.emit('appStateChange', { isActive: true }); },
  };
  // WebKit can ignore assignments to the native getUserMedia method.
  const mediaDevices = {
    // A real track is enabled; the recorder ignores an input that is not.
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
        case 'TextToSpeech.speak':
          mock.spoken++;
          mock.voice = voices[opts.voice]?.voiceURI;
          mock.rate = opts.rate;
          if (mock.holdModel) return new Promise(resolve => { mock.finishModel = resolve; });
          break;
        case 'SpeechRecognition.available': return { available: true };
        case 'SpeechRecognition.getSupportedLanguages': return { languages: mock.languages ?? locales };
        case 'SpeechRecognition.checkPermissions': return { speechRecognition: 'prompt' };
        case 'SpeechRecognition.requestPermissions':
          mock.prompts++;
          if (mock.mic === 'pending') return new Promise(resolve => { mock.allow = () => resolve({ speechRecognition: 'granted' }); });
          return { speechRecognition: mock.mic };
        case 'SpeechRecognition.start':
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
        case 'Filesystem.writeFile':
          mock.file = opts;
          const dirs = JSON.parse(sessionStorage.getItem('exportDirs') || '[]');
          dirs.push(opts.path.split('/')[1]);
          sessionStorage.setItem('exportDirs', JSON.stringify(dirs));
          return { uri: 'file:///cache/' + opts.path };
        case 'Filesystem.readdir': {
          const dirs = JSON.parse(sessionStorage.getItem('exportDirs') || '[]');
          if (opts.path === 'verbuzo-exports') {
            if (!dirs.length) throw Object.assign(new Error('not found'), { code: 'OS-PLUG-FILE-0008' });
            return { files: dirs.map(name => ({ name, type: 'directory' })) };
          }
          const files = dirs.length ? [{ name: 'verbuzo-exports', type: 'directory' }] : [];
          if (sessionStorage.getItem('legacyExport')) files.push({ name: 'Verbuzo sync 2026-01-01.txt', type: 'file' });
          return { files };
        }
        case 'Filesystem.rmdir':
          if (mock.denyCleanup) throw new Error('synthetic export lock');
          const remaining = JSON.parse(sessionStorage.getItem('exportDirs') || '[]')
            .filter(name => opts.path !== 'verbuzo-exports/' + name);
          if (remaining.length) sessionStorage.setItem('exportDirs', JSON.stringify(remaining));
          else sessionStorage.removeItem('exportDirs');
          break;
        case 'Filesystem.deleteFile':
          if (opts.path === 'Verbuzo sync 2026-01-01.txt') sessionStorage.removeItem('legacyExport');
          break;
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

async function openApp(browser, os, { lockedStore, profile = phones[os], desktop = false } = {}) {
  const { width, height, ua } = profile;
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
  await p.addInitScript(bridge, { os, locales, simulateOffline, lockedStore });
  return { p, ctx, width, height, problems, simulateOffline };
}

// Exercise the packaged lesson header without changing the profiles used for screenshot pairs.
async function checkLessonHeader(browser, os) {
  const { p, ctx, problems } = await openApp(browser, os);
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
        return rect('.session-exit').left >= left && rect('.session-meter').width >= 48 &&
          rect('.session-count').height <= line + 1 && el.scrollWidth <= el.clientWidth + 1;
      }, inset);
      assert.ok(fits, os + ' lesson header clipped at ' + width + 'px with inset ' + inset);
    }
    assert.deepEqual(problems, []);
    console.log(os, 'lesson exit, progress and count fit five window sizes at XL');
  } finally { await ctx.close(); }
}

async function checkInterruptedErase(browser, os) {
  for (const storage of ['Preferences', 'WebView']) {
    const { p, ctx, problems } = await openApp(browser, os, { lockedStore: storage });
    try {
      await p.goto(site + '/');
      await p.getByText(/couldn’t check your saved progress/).waitFor();
      assert.equal(await p.locator('#view').count(), 0, os + ' exposed a stale profile');
      await p.evaluate(() => { mock.unlocked = true; sessionStorage.removeItem('denyRead'); });
      await p.locator('#boot-retry').click();
      await p.waitForURL('**/#/welcome');
      await p.locator('#welcome-lang').waitFor();
      const oldWord = os === 'ios' ? 'merhaba' : 'selam';
      const cleared = await p.evaluate(word => [localStorage.getItem('lisan:v1'), sessionStorage.getItem('mirror')]
        .every(value => !value?.includes(word)), oldWord);
      assert.ok(cleared, os + ' revived a stale profile after ' + storage + ' recovery');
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

function phoneActions(p) {
  const button = name => p.getByRole('button', { name, exact: true }).first();
  const go = async route => {
    await p.goto(site + '/#/' + route);
    await p.locator('#boot').waitFor({ state: 'detached' });
    await p.waitForFunction(() => window.__lisanBooted && document.querySelector('#view > *'));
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
  return { button, go, chooseLanguage };
}

const requestPractice = (p, detail = { action: 'practice', value: 0 }) => p.evaluate(detail => {
  const accepted = !window.dispatchEvent(new CustomEvent('watch-quick-action', { cancelable: true, detail }));
  if (accepted && (location.hash !== '#/practice' || !document.querySelector('#view .practice-modes'))) {
    throw Error('Watch received an acknowledgement before Practice was ready');
  }
  return accepted;
}, detail);

// Exercise a watch request in a separate paired iPhone profile so a test
// round cannot leak into the phone screenshot or transfer fixtures.
async function checkWatch(browser) {
  const { ctx, p, problems } = await openApp(browser, 'ios');
  const { button, go } = phoneActions(p);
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
    await p.evaluate(() => { mock.background(); mock.foreground(); });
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
      mock.background();
    });
    assert.equal(await requestPractice(p), false, 'inactive app stays put');
    await p.evaluate(() => { mock.foreground(); mock.holdModel = true; });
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

async function checkDialogKeys(p, selector) {
  const dialog = p.locator(selector);
  const before = p.url();
  const accepted = await p.evaluate(() => {
    const escape = flags => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...flags });
      if (flags.keyCode) Object.defineProperty(event, 'keyCode', { value: flags.keyCode });
      return document.activeElement.dispatchEvent(event);
    };
    // A blocked Escape and a handled dismissal both preventDefault. Count
    // attempted navigation before the browser can apply queued Back calls.
    let backs = 0;
    history.back = () => { backs++; };
    const ime = [escape({ isComposing: true }), escape({ keyCode: 229 })];
    document.hasFocus = () => false;
    const blurred = escape({});
    mock.emit('backButton', { canGoBack: true });
    delete document.hasFocus;
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    const hidden = escape({});
    delete document.hidden;
    mock.emit('appStateChange', { isActive: false });
    const covered = escape({});
    mock.emit('backButton', { canGoBack: true });
    mock.foreground();
    mock.background();
    const paused = escape({});
    mock.foreground();
    const held = escape({ repeat: true });
    delete history.back;
    return { ime, blurred, hidden, covered, paused, held, backs };
  });
  assert.deepEqual(accepted, { ime: [true, true], blurred: false, hidden: false, covered: false, paused: false, held: false, backs: 0 });
  assert.ok(await dialog.isVisible());
  assert.equal(p.url(), before);
  await p.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
}

// Candidate confirmation may use isComposing or key code 229 after
// compositionend. Only the subsequent ordinary Enter should submit.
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
  const { ctx, p, problems } = await openApp(browser, 'ios', { profile, desktop });
  const { button, go, chooseLanguage } = phoneActions(p);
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

async function check(browser, os) {
  verifyBundle(os);
  await checkInterruptedErase(browser, os);
  await checkLessonHeader(browser, os);
  const { p, ctx, width, height, problems, simulateOffline } = await openApp(browser, os);
  const screens = {};
  const paired = new Map();
  const setOffline = offline => {
    if (!simulateOffline) return ctx.setOffline(offline);
    return p.evaluate(value => {
      sessionStorage.setItem('mockOffline', value ? '1' : '0');
      window.dispatchEvent(new Event(value ? 'offline' : 'online'));
    }, offline);
  };
  const { button, go, chooseLanguage } = phoneActions(p);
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
  }
  for (const route of tabs) {
    await go(route);
    await shot(route || 'home');
  }
  if (os === 'android') assert.equal(await requestPractice(p), false, 'Apple Watch navigation is iOS only');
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
      mock.denyCleanup = true;
      sessionStorage.setItem('legacyExport', 'test');
    });
    p.once('dialog', dialog => dialog.accept());
    await button('Erase all data').click();
    await button('Retry erasing data').waitFor();
    assert.ok(p.url().endsWith('/settings/delete'), 'failed erasure did not reload into a blank profile');
    assert.ok(await p.evaluate(() => sessionStorage.getItem('exportDirs')), 'the locked private export still exists');
    await p.evaluate(() => { mock.denyCleanup = false; mock.locked = true; });
    await button('Retry erasing data').click();
    await p.waitForFunction(() => !sessionStorage.getItem('exportDirs'));
    await button('Retry erasing data').waitFor();
    assert.equal(await p.evaluate(() => sessionStorage.getItem('legacyExport')), null);
    assert.ok(p.url().endsWith('/settings/delete'), 'a failed mirror removal still requires retry');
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

(async () => {
  assert.ok(['chromium', 'webkit'].includes(engine), 'MOBILE_BROWSER must be chromium or webkit');
  if (output) mkdirSync(path.join(output, 'devices'), { recursive: true });
  const browser = engine === 'webkit'
    ? await webkit.launch({ executablePath: process.env.SMOKE_WEBKIT })
    // Repaint each full frame. Partial rasterization can leave different edge pixels
    // after the same navigation. Keep every pixel in the comparison below.
    : await chromium.launch({ executablePath: process.env.SMOKE_CHROMIUM, args: ['--disable-partial-raster'] });
  try {
    console.log(engine, browser.version(), engine === 'webkit' ? 'simulated offline events' : 'browser offline mode');
    await checkWindows(browser, false);
    await checkWindows(browser, true);
    await checkWatch(browser);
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
