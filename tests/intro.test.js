// The start screen (index.html + js/boot.js) and the settings panel's wiring.
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { introWait, isDeepLink, INTRO_MS, INTRO_BEAT_MS, trackWelcomePresses } from '../js/boot.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('Welcome only consumes a completed press once, including touch clicks translated by WebKit', () => {
  const handlers = {};
  const view = { addEventListener(type, fn) { handlers[type] = fn; } };
  let generation = 0;
  const valid = trackWelcomePresses(view, () => generation);
  const button = { closest: () => button };
  const finger = pointerId => ({ pointerId, pointerType: 'touch', target: button, detail: 1 });
  const click = { ...finger(1), pointerType: 'mouse', target: { closest: () => button } };
  handlers.pointerdown(finger(7));
  generation++;
  handlers.pointerdown(finger(8));
  handlers.pointerup(finger(7));
  assert.equal(valid(click), false, 'the second press is still held');
  handlers.pointercancel(finger(7));
  handlers.pointerup(finger(8));
  assert.equal(valid(finger(7)), false, 'a stale click cannot use the new release');
  assert.equal(valid(click), true);
  assert.equal(valid(click), false, 'a second click needs another release');
  handlers.pointerdown(finger(9));
  handlers.pointercancel(finger(9));
  handlers.pointerup(finger(9));
  assert.equal(valid(finger(9)), false);
  assert.equal(valid({ ...click, detail: 0 }), true, 'assistive activation after cancellation');
  generation = null;
  handlers.pointerdown(finger(10));
  generation = 1;
  handlers.pointerup(finger(10));
  assert.equal(valid({ target: button, detail: 1 }), false, 'a covered press stays blocked without a click ID');
});

test('the start screen: about a second, a short beat on ordinary starts, no extra wait after three seconds', () => {
  assert.ok(INTRO_MS <= 1000, 'about a second at most');
  assert.equal(introWait(200), INTRO_MS - 200, 'a fast start still shows the whole entrance');
  assert.equal(introWait(2999), INTRO_BEAT_MS, 'the regular entrance still has its short beat');
  assert.equal(introWait(3000), 0, 'the intro should be gone once the first screen is ready');
  assert.equal(introWait(12000), 0, 'a delayed opening must not queue a fresh timeout');
  assert.equal(introWait(200, { deepLink: true }), 0, 'a reminder or shortcut goes straight to its screen');
  assert.equal(introWait(200, { skipped: true }), 0, 'a tap skips it');
  for (const h of ['', '#', '#/', '#/welcome']) assert.equal(isDeepLink(h), false, h);
  for (const h of ['#/review', '#/word/su', '#/settings']) assert.equal(isDeepLink(h), true, h);
});

test('the start screen and the Android splash show the same picture', () => {
  const html = read('index.html');
  assert.match(html, /<div id="boot" class="boot intro"/, 'the loading screen starts as the intro');
  assert.match(html, /\.boot\.intro \{ background: #4C1D95;/, 'on the icon’s violet');
  assert.match(html, /\.boot\.intro \.boot-mark \{[^}]*width: 288px; height: 288px/, 'the mark at the size Android 12 draws it');
  assert.match(html, /nativePromise\('SplashScreen', 'hide'/, 'the system splash goes once the page has painted');
  const styles = read('android/app/src/main/res/values/styles.xml');
  assert.match(styles, /windowSplashScreenBackground">@color\/splash_background/);
  assert.match(styles, /windowSplashScreenAnimatedIcon">@mipmap\/ic_launcher_foreground/);
  assert.match(read('android/app/src/main/res/values/splash_colors.xml'), /#4C1D95/);
  const cap = JSON.parse(read('capacitor.config.json'));
  assert.equal(cap.plugins.SplashScreen.backgroundColor, '#4C1D95');
  assert.ok(cap.plugins.SplashScreen.launchShowDuration <= 3000, 'a safety limit, not a delay: the page hides it sooner');
  assert.equal(read('icons/splash-mark.svg'), read('design/icons/app-adaptive-foreground.svg'), 'the mark is the icon’s own foreground');
});

test('settings open as a side panel from the top bar; Me keeps progress and profile', () => {
  const app = read('js/app.js');
  assert.match(app, /class: 'icon-btn top-settings', 'aria-label': 'Settings'/, 'a Settings button in the top bar');
  assert.match(app, /if \(name === 'settings'\) \{/, '#/settings opens the panel instead of a page');
  const me = read('js/views/me.js');
  assert.doesNotMatch(me, /'#\/settings'|'#\/settings\/display'/, 'no Settings or Looks rows on Me');
  const panel = read('js/panel.js');
  assert.match(panel, /role: 'dialog', 'aria-modal': 'true'/);
  const css = read('css/styles.css');
  assert.match(css, /\.panel \{[^}]*inset-inline-end: 0; width: min\(420px, 88vw\)/, 'from the end side, never the whole width');
  assert.match(css, /\[dir="rtl"\] \.panel \{ animation-name: panel-in-rtl; \}/, 'mirrored for a right-to-left page');
});

test('iPhone centres the same 288 point Verbuzo mark on violet in both appearances', () => {
  const source = 'ios/App/App/Assets.xcassets/Splash.imageset/';
  const { images } = JSON.parse(read(source + 'Contents.json'));
  assert.deepEqual(images, [{ idiom: 'universal', filename: 'Splash.svg' }]);
  assert.equal(read(source + images[0].filename), read('icons/splash-mark.svg').replace(/width="\d+" height="\d+"/, 'width="288" height="288"'));
  const storyboard = read('ios/App/App/Base.lproj/LaunchScreen.storyboard');
  assert.match(storyboard, /contentMode="center"[^>]*image="Splash"/);
  const rgb = storyboard.match(/key="backgroundColor" red="([^"]+)" green="([^"]+)" blue="([^"]+)"/);
  assert.deepEqual(rgb.slice(1).map(c => Math.round(Number(c) * 255)), [0x4c, 0x1d, 0x95]);
});

function appleIntro(url, now) {
  const swift = read('ios/App/App/SceneDelegate.swift');
  assert.match(swift, /let introDeadline = Int64\(Date\(\)\.timeIntervalSince1970 \* 1000\) \+ 3_000/);
  assert.match(swift, /source: introHint, injectionTime: \.atDocumentStart, forMainFrameOnly: true/);
  const body = swift.match(/let introHint = """([\s\S]*?)"""/)[1].replace('\\(introDeadline)', '4000');
  const window = {};
  let elapsed = 0;
  runInNewContext(body, {
    window, location: new URL(url), Date: { now: () => now }, performance: { now: () => elapsed },
  });
  return (ms = 0) => {
    elapsed = ms;
    return window.__verbuzoWaited;
  };
}

test('the Apple opening deadline can pass while styles or the saved profile are pending', () => {
  const hint = appleIntro('capacitor://localhost/', 3200);
  assert.equal(hint(), undefined);
  assert.equal(hint(799), undefined);
  assert.equal(hint(800), true);
  assert.equal(hint(801), true);
  assert.equal(appleIntro('https://localhost/', 3200)(800), undefined);
});

test('a delayed Apple document can skip only the local entrance after three seconds', () => {
  const waited = (url, now) => appleIntro(url, now)();
  assert.equal(waited('capacitor://localhost/', 3999), undefined);
  assert.equal(waited('capacitor://localhost/', 4000), true);
  assert.equal(waited('capacitor://localhost/index.html#/welcome', 19000), true);
  for (const url of ['https://localhost/', 'capacitor://example.invalid/', 'capacitor://localhost/other']) {
    assert.equal(waited(url, 19000), undefined);
  }
});
