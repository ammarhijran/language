// The start screen (index.html + js/boot.js) and the settings panel's wiring.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { introWait, isDeepLink, keepPageSize, tabsAsideWhileTyping, textZoom, INTRO_MS, INTRO_BEAT_MS } from '../js/boot.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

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

test('an iPhone does not enlarge the page when a field is tapped; on Android two fingers still can', () => {
  // Measured on an iPhone simulator in December 2026: after one tap into the field for a sync code only 367 of the
  // page's 402 points were on the screen, until the phone was turned. No check in a desktop browser shows it.
  const html = read('index.html');
  const [, content] = html.match(/<meta name="viewport" content="([^"]+)">/);
  assert.doesNotMatch(content, /maximum-scale|user-scalable/, 'the page itself forbids nobody to enlarge it');
  const phone = { content };
  keepPageSize(phone, 'ios');
  assert.equal(phone.content, `${content}, maximum-scale=1`);
  keepPageSize(phone, 'ios');
  assert.equal(phone.content, `${content}, maximum-scale=1`, 'only once');
  for (const system of ['android', 'mac', 'windows', 'other']) {
    const other = { content };
    keepPageSize(other, system);
    assert.equal(other.content, content, system);
  }
  keepPageSize(null, 'ios');
  assert.match(read('js/app.js'), /keepPageSize\(document\.querySelector\('meta\[name="viewport"\]'\)\)/);
});

test('how much a phone enlarges the letters is read from the page', () => {
  // Measured on an Android emulator: with large text in the app the root's letters are 18 px, 27 at the phone's largest
  // text, and 10rem stay 180 px in both cases.
  const at = (letters, tenRem) => {
    let there = 0;
    const probe = { style: {}, getBoundingClientRect: () => ({ width: tenRem }), remove: () => { there--; } };
    const zoom = textZoom({ documentElement: {}, body: { append: () => { there++; } }, createElement: () => probe }, () => ({ fontSize: `${letters}px` }));
    assert.equal(there, 0, 'the measure leaves nothing behind');
    return zoom;
  };
  assert.equal(at(18, 180), 1);
  assert.equal(at(27, 180), 1.5);
  assert.equal(at(20, 200), 1, 'a browser with larger letters of its own enlarges lengths as well');
  assert.equal(at(16, 0), 1, 'a page that is not drawn yet');
  assert.match(read('js/app.js'), /setProperty\('--text-zoom', String\(textZoom\(\)\)\)/);
  assert.match(read('css/nav.css'), /var\(--text-zoom, 1\)/);
});

test('the tabs step aside while the phone’s keyboard is open, and only then', () => {
  // On an iPhone the bar stood above the open keyboard and took 98 of the 400 points that were left to see.
  let resized;
  const view = { width: 402, height: 874, addEventListener: (what, fn) => { assert.equal(what, 'resize'); resized = fn; } };
  const classes = new Set();
  const body = { classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) } };
  let field = null;
  const at = (width, height, tag) => {
    field = tag && { matches: (sel) => sel.split(', ').includes(tag) };
    Object.assign(view, { width, height });
    resized();
    return classes.has('typing');
  };
  tabsAsideWhileTyping(body, view, () => field);
  assert.equal(classes.size, 0);
  assert.equal(at(402, 478, 'input'), true, 'typing on an iPhone');
  assert.equal(at(402, 874, 'input'), false, 'the keyboard is closed, the field still has the focus (Android)');
  assert.equal(at(402, 478, 'textarea'), true);
  assert.equal(at(402, 478, 'button'), false, 'no field: something else took the height');
  assert.equal(at(402, 800, 'input'), false, 'a browser’s own bars come and go');
  assert.equal(at(874, 402, 'input'), false, 'turned with the keyboard closed: lower, but not covered');
  assert.equal(at(874, 200, 'input'), true);
  assert.doesNotThrow(() => tabsAsideWhileTyping(body, null), 'a browser that cannot tell');
  assert.match(read('js/app.js'), /tabsAsideWhileTyping\(document\.body\)/);
  assert.match(read('css/nav.css'), /body\.typing \.tabbar \{ display: none; \}/);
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
  assert.match(app, /class: 'icon-btn top-settings', 'aria-label': uiText\('Settings'\)/, 'the top Settings button uses the teaching language');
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
