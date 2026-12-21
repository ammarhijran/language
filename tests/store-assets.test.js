// The store screenshots' captions (scripts/store-screenshots.cjs): six to
// eight shots, headlines short enough to read as a thumbnail, no em or en
// dashes (the owner's rule for store text), at most one dark shot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('the iOS builds use the registered app ID and include the privacy manifest', () => {
  const project = read('ios/App/App.xcodeproj/project.pbxproj');
  const { appId } = JSON.parse(read('capacitor.config.json'));
  assert.equal(appId, 'com.ammarmahdi.lisan');
  const phoneBuilds = [...project.matchAll(/buildSettings = \{([^}]+)\};/g)]
    .map(m => m[1]).filter(config => config.includes('INFOPLIST_FILE = App/Info.plist;'));
  assert.equal(phoneBuilds.length, 2, 'iOS Debug and Release');
  for (const config of phoneBuilds) {
    assert.ok(config.includes(`PRODUCT_BUNDLE_IDENTIFIER = ${appId};`));
    assert.match(config, /TARGETED_DEVICE_FAMILY = "1,2";/);
    assert.match(config, /SUPPORTS_MAC_DESIGNED_FOR_IPHONE_IPAD = YES;/);
    assert.match(config, /SUPPORTS_MACCATALYST = NO;/);
  }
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

test('the phone embeds its own Watch companion in both configurations', () => {
  const project = read('ios/App/App.xcodeproj/project.pbxproj');
  const { appId } = JSON.parse(read('capacitor.config.json'));
  const ids = [...project.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map(m => m[1]);
  assert.deepEqual(ids.sort(), [appId, appId, appId + '.watchkitapp', appId + '.watchkitapp']);
  assert.match(project, /VerbuzoWatch.app in Embed Watch Content/);
  assert.match(read('ios/App/Watch/Info.plist'), /WKCompanionAppBundleIdentifier<\/key>\s*<string>com\.ammarmahdi\.lisan<\/string>/);
  assert.match(read('ios/App/Watch/PrivacyInfo.xcprivacy'), /NSPrivacyTracking<\/key>\s*<false\s*\/>/);
});

test('every Apple Watch card matches the Arabic course, reading and English meaning', async () => {
  const { vocab } = await import('../js/languages/ar/vocab.js');
  const essentials = new Map(vocab.filter(word => word.cat === 'essentials').map(word => [word.tr, word]));
  const source = read('ios/App/Watch/WatchApp.swift').split('static let cards = [')[1].split(']')[0];
  const cards = [...source.matchAll(/\("([^"]+)", "([^"]+)", "([^"]+)"\)/g)];
  assert.equal(cards.length, source.trim().split('\n').length);
  assert.equal(cards.length, 7);
  assert.equal(new Set(cards.map(card => card[1])).size, cards.length);
  for (const [, arabic, reading, english] of cards) {
    const word = essentials.get(arabic);
    assert.ok(word, arabic);
    assert.equal(reading, word.tl);
    assert.equal(english.toLowerCase(), word.en);
  }
});
