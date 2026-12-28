// The store screenshots' captions (scripts/store-screenshots.cjs): six to
// eight shots, headlines short enough to read as a thumbnail, no em or en
// dashes (the owner's rule for store text), at most one dark shot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { meta } from '../js/languages/meta.js';

const src = readFileSync(new URL('../scripts/store-screenshots.cjs', import.meta.url), 'utf8');
const block = src.match(/const SHOTS = \[([\s\S]*?)\n\];/)[1];
const shots = [...block.matchAll(/\{ id: '([^']+)'.*?title: '([^']+)', sub: '([^']+)'.*\}/g)].map((m) => ({ id: m[1], title: m[2], sub: m[3], dark: /dark: true/.test(m[0]) }));

test('store screenshots: 6 to 8, short headlines, one short subline, no dashes, one dark shot at most', () => {
  assert.equal(shots.length, block.split('\n').filter((l) => l.trim().startsWith('{ id:')).length, 'every shot was read');
  assert.ok(shots.length >= 6 && shots.length <= 8, `${shots.length} shots`);
  shots.forEach((s, i) => assert.ok(s.id.startsWith(String(i + 1).padStart(2, '0')), `${s.id} is numbered in order`));
  for (const s of shots) {
    assert.ok(s.title.split(/\s+/).length <= 6, `${s.id}: “${s.title}” has more than six words`);
    assert.ok(s.sub.length <= 70, `${s.id}: the subline is one short sentence`);
    assert.doesNotMatch(s.title + s.sub, /[\u2013\u2014]/, `${s.id}: no em or en dashes`);
  }
  assert.ok(shots.filter((s) => s.dark).length <= 1, 'at most one dark-mode shot');
});

test('store screenshots: every set holds every shot at the exact size its store asks for', () => {
  const targets = [...src.matchAll(/\{ dir: '([^']+)', w: (\d+), h: (\d+),/g)].map((m) => ({ dir: m[1], w: +m[2], h: +m[3] }));
  const root = new URL('../store/screenshots/', import.meta.url);
  assert.deepEqual(readdirSync(root).sort(), targets.map((t) => t.dir).sort(), 'one folder per set, and no leftover one');
  // Apple requires this iPhone size (December 2026).
  assert.ok(targets.some((t) => t.dir.startsWith('ios-iphone') && t.w === 1206 && t.h === 2622));
  for (const t of targets) {
    assert.deepEqual(readdirSync(new URL(t.dir + '/', root)).sort(), shots.map((s) => s.id + '.png'), t.dir);
    for (const s of shots) {
      const png = readFileSync(new URL(`${t.dir}/${s.id}.png`, root));
      // A PNG names its width and height in the header, at bytes 16 and 20.
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [t.w, t.h], `${t.dir}/${s.id}`);
    }
  }
});

// Until December 2026 the words were typed in three places, and none of them knew that English had become a course.
test('store pictures name every course of the app, and only those', () => {
  const { COURSES, SHOTS, mocks } = createRequire(import.meta.url)('../scripts/store-screenshots.cjs');
  const courses = Object.values(meta);
  const sorted = (list) => list.map((c) => `${c.code} ${c.name}`).sort();
  assert.deepEqual(sorted(COURSES), sorted(courses), 'the feature graphic');
  const count = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][courses.length];
  assert.ok(SHOTS[0].title.startsWith(`${count} languages`), `“${SHOTS[0].title}” for ${courses.length} courses`);
  for (const { code, name } of courses) {
    assert.ok(SHOTS[0].sub.includes(name), `the first picture leaves out ${name}`);
    assert.ok(mocks.toString().includes(`'${code}-`), `no pretend voice for ${name}: its screens would say that none is installed`);
  }
  // The owner's choice, 28 December 2026: the news of this version, second in every set.
  const { from } = SHOTS[1].settings;
  assert.ok(from !== 'en' && Object.hasOwn(meta, from), 'the second picture shows the app read in another language than English');
});

test('store pictures: a set or picture nobody knows stops the run', () => {
  const { chosen } = createRequire(import.meta.url)('../scripts/store-screenshots.cjs');
  try {
    delete process.env.STORE_TEST;
    assert.equal(chosen('STORE_TEST', ['a', 'b']), null, 'nothing chosen means all');
    process.env.STORE_TEST = 'a,b';
    assert.deepEqual(chosen('STORE_TEST', ['a', 'b']), ['a', 'b']);
    process.env.STORE_TEST = 'a,c';
    assert.throws(() => chosen('STORE_TEST', ['a', 'b']), /no c\. There are a, b/);
  } finally { delete process.env.STORE_TEST; }
});

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('the iOS builds use the registered app ID and include the privacy manifest', () => {
  const project = read('ios/App/App.xcodeproj/project.pbxproj');
  const { appId } = JSON.parse(read('capacitor.config.json'));
  assert.equal(appId, 'com.ammarmahdi.lisan');
  const bundleIds = [...project.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map((m) => m[1]);
  assert.deepEqual(bundleIds, [appId, appId]);
  assert.match(project, /isa = PBXResourcesBuildPhase;[^}]*PrivacyInfo\.xcprivacy in Resources/);
  const manifest = read('ios/App/App/PrivacyInfo.xcprivacy');
  assert.match(manifest, /NSPrivacyAccessedAPICategoryUserDefaults[\s\S]+?CA92\.1/);
  assert.match(manifest, /NSPrivacyAccessedAPICategoryFileTimestamp[\s\S]+?C617\.1/);
  const info = read('ios/App/App/Info.plist');
  assert.match(info, /NSMicrophoneUsageDescription<\/key>\s*<string>[^<]+<\/string>/);
  assert.match(info, /NSSpeechRecognitionUsageDescription<\/key>\s*<string>[^<]*Apple/);
});

test('support and privacy stay in the offline app with the same contact', () => {
  const assets = read('sw.js');
  const settings = read('js/views/settings.js');
  for (const path of ['support.html', 'privacy.html']) {
    assert.ok(assets.includes("'" + path + "'"));
    assert.ok(settings.includes("href: '" + path + "'"));
    assert.ok(read(path).includes('mailto:info@ammarmahdi.com'));
  }
});

test('from support and privacy there is a way back that a finger can reach', () => {
  // On an iPhone the link stood under the clock, where iOS keeps every touch for itself, and an iPhone has no Back
  // button: whoever opened Support in Settings had to close the app (1.0.0 too; found on the walk in December 2026).
  for (const path of ['support.html', 'privacy.html']) {
    const page = read(path);
    assert.match(page, /<meta name="viewport" content="[^"]*viewport-fit=cover">/, path);
    assert.match(page, /<body>\s*<nav><a href="index\.html#\/settings">[^<]*Back to Verbuzo<\/a><\/nav>\s*<main>/, path);
    assert.match(page, /nav \{ position: sticky; top: 0; background: var\(--bg\); padding: env\(safe-area-inset-top\) /, path);
    assert.match(page, /nav a \{[^}]*min-height: 48px;/, path);
  }
});

test('iOS leaves window creation to the Verbuzo scene and keeps its launch art', () => {
  const info = read('ios/App/App/Info.plist');
  const project = read('ios/App/App.xcodeproj/project.pbxproj');
  const delegate = read('ios/App/App/AppDelegate.swift');
  const scene = read('ios/App/App/SceneDelegate.swift');
  assert.doesNotMatch(info + project, /UIMainStoryboardFile|UISceneStoryboardFile|Main\.storyboard/);
  assert.match(info, /UILaunchStoryboardName<\/key>\s*<string>LaunchScreen<\/string>/);
  assert.match(project, /isa = PBXResourcesBuildPhase;[^}]*LaunchScreen\.storyboard in Resources/);
  assert.match(info, /UISceneDelegateClassName<\/key>\s*<string>\$\(PRODUCT_MODULE_NAME\)\.SceneDelegate<\/string>/);
  assert.match(delegate, /delegateClass = SceneDelegate\.self/);
  assert.equal((scene.match(/UIWindow\(windowScene:/g) || []).length, 1);
  assert.equal((scene.match(/rootViewController = VerbuzoViewController\(\)/g) || []).length, 1);
  assert.match(scene, /SceneDelegateProxy\.shared\.scene\(scene, willConnectTo:/);
});

test('iPad uses every orientation in a resizable window without changing iPhone rotation', () => {
  const info = read('ios/App/App/Info.plist');
  assert.doesNotMatch(info, /UIRequiresFullScreen<\/key>\s*<true/);
  const orientations = (device) => info.split('UISupportedInterfaceOrientations' + device + '</key>')[1]
    .split('</array>')[0].match(/UIInterfaceOrientation\w+/g).sort();
  const phone = ['UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight', 'UIInterfaceOrientationPortrait'];
  assert.deepEqual(orientations(''), phone);
  assert.deepEqual(orientations('~ipad'), [...phone, 'UIInterfaceOrientationPortraitUpsideDown']);
  const bridge = read('ios/App/App/SceneDelegate.swift');
  assert.match(bridge, /rootViewController = VerbuzoViewController\(\)/);
  assert.match(bridge, /userInterfaceIdiom == \.pad \? \.all : super\.supportedInterfaceOrientations/);
});
