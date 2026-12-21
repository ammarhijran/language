// node --test tests/patch-ios-speech.test.js after npm ci. Patch only disposable copies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync,
  rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const relative = 'node_modules/@capacitor-community/speech-recognition';
const source = new URL('../' + relative + '/', import.meta.url);
const ttsRelative = 'node_modules/@capacitor-community/text-to-speech';
const ttsSource = new URL('../' + ttsRelative + '/', import.meta.url);
const ttsFiles = 'ios/Sources/TextToSpeechPlugin';
const helper = 'scripts/patch-ios-speech.mjs';

// Web-only CI and Pages intentionally run npm test without installing Capacitor.
// Whenever node_modules is present, an incomplete native dependency must fail.
const native = existsSync(new URL('../node_modules/', import.meta.url)) ? test : test.skip;

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'Verbuzo speech '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const plugin = join(root, relative);
  const swift = join(plugin, 'ios/Plugin/Plugin.swift');
  const script = join(root, helper);
  const metadata = join(plugin, 'package.json');
  mkdirSync(dirname(script));
  mkdirSync(dirname(swift), { recursive: true });
  for (const file of [helper, 'scripts/ios-speech-synthesis.mjs', 'scripts/ios-speech/Recognition.swift']) {
    const dest = join(root, file);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(new URL('../' + file, import.meta.url), dest);
  }
  for (const name of ['ios/Plugin/Plugin.swift', 'package.json', 'LICENSE']) {
    copyFileSync(new URL(name, source), join(plugin, name));
  }
  const tts = join(root, ttsRelative);
  const synthesis = join(tts, ttsFiles, 'TextToSpeech.swift');
  mkdirSync(dirname(synthesis), { recursive: true });
  for (const name of [ttsFiles + '/TextToSpeech.swift', ttsFiles + '/TextToSpeechPlugin.swift', 'package.json', 'LICENSE']) {
    copyFileSync(new URL(name, ttsSource), join(tts, name));
  }
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' });
  return { root, plugin, swift, run, metadata, tts, synthesis };
}

test('CocoaPods patches the pinned Swift source outside the regenerated capacitor_pods section', () => {
  const podfile = readFileSync(new URL('../ios/App/Podfile', import.meta.url), 'utf8')
    .replace(/def capacitor_pods[\s\S]+?\nend/, '');
  assert.match(podfile, /pre_install do [^\n]+\n\s*Pod::Executable\.execute_command\('node',/);
  assert.ok(podfile.includes("File.expand_path('../../" + helper + "', __dir__)"));
});

native('route guards precede the tap, cleanup allows retry and repeated installs leave the source alone', t => {
  const { plugin, swift, run } = fixture(t);
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const patched = readFileSync(swift, 'utf8');
  assert.equal(createHash('sha256').update(patched).digest('hex'),
    '0e2033ccd12e252fc76b470a21e4587057b43c35504a6a2f6851e2f757861161');
  const [before, after, duplicate] = patched.split('input.installTap(');
  assert.equal(duplicate, undefined);
  assert.ok(before.includes('session.isInputAvailable'));
  for (const name of ['hardware', 'format']) {
    assert.ok(before.includes(name + '.sampleRate.isFinite'));
    assert.ok(before.includes(name + '.sampleRate > 0'));
    assert.ok(before.includes(name + '.channelCount > 0'));
  }
  const start = patched.slice(patched.indexOf('@objc func start('), patched.indexOf('@objc func stop('));
  assert.ok(start.includes('recordPermission == .granted'));
  assert.ok(!start.includes('requestRecordPermission'));
  assert.ok(start.includes('UIApplication.shared.applicationState == .active'));
  assert.ok(after.includes('guard let self, self.plugin?.capture === self'));
  assert.ok(after.includes('engine.inputNode.removeTap(onBus: 0)'));
  assert.ok(after.includes('setActive(false, options: .notifyOthersOnDeactivation)'));
  const inode = statSync(swift).ino;
  assert.equal(run('--verify').status, 0);
  const second = run();
  assert.equal(second.status, 0, second.stderr);
  assert.equal(statSync(swift).ino, inode);
  assert.equal(readFileSync(swift, 'utf8'), patched);
  assert.deepEqual(readdirSync(dirname(swift)), ['Plugin.swift']);
  assert.deepEqual(readFileSync(join(plugin, 'LICENSE')), readFileSync(new URL('LICENSE', source)));
});

native('rejects unreviewed plugin versions and source changes before writing', t => {
  const { metadata, swift, run } = fixture(t);
  const pkg = readFileSync(metadata, 'utf8');
  const original = readFileSync(swift);
  writeFileSync(metadata, JSON.stringify({ ...JSON.parse(pkg), version: '7.0.2' }));
  const wrong = run();
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /Unreviewed speech plugin version/);
  assert.deepEqual(readFileSync(swift), original);
  writeFileSync(metadata, pkg);
  writeFileSync(swift, '// unrelated edit\n', { flag: 'a' });
  const changed = readFileSync(swift);
  assert.equal(run('--verify').status, 1);
  const unexpected = run();
  assert.equal(unexpected.status, 1);
  assert.match(unexpected.stderr, /Unreviewed speech plugin source/);
  assert.deepEqual(readFileSync(swift), changed);
  assert.deepEqual(readdirSync(dirname(swift)), ['Plugin.swift']);
});

native('a linked plugin directory cannot redirect writes', t => {
  const { root, swift, run } = fixture(t);
  const original = readFileSync(swift);
  const redirected = join(root, 'elsewhere');
  renameSync(dirname(swift), redirected);
  symlinkSync(redirected, dirname(swift), 'junction');
  const rejected = run();
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /Refusing a linked/);
  assert.deepEqual(readFileSync(swift), original);
});

native('synthesis stays dormant for Welcome and the plugin wrapper and license are preserved', t => {
  const { tts, synthesis, run } = fixture(t);
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const patched = readFileSync(synthesis, 'utf8');
  assert.equal(createHash('sha256').update(patched).digest('hex'),
    'd22ba4e2452b04712ab2b39e76a12e5e4c911fb1bc33ca39ee4a79d72487b208');
  const [startup, playback] = patched.split('@objc public func speak(');
  assert.doesNotMatch(startup, /AVSpeechSynthesizer\(\)/);
  assert.match(playback, /synthesizer \?\? AVSpeechSynthesizer\(\)/);
  assert.match(playback, /func stop\(\)[\s\S]+synthesizer\?\.stopSpeaking/);
  assert.doesNotMatch(patched, /\.async\b/);
  const inode = statSync(synthesis).ino;
  assert.equal(run('--verify').status, 0);
  assert.equal(run().status, 0);
  assert.equal(statSync(synthesis).ino, inode);
  for (const name of [ttsFiles + '/TextToSpeechPlugin.swift', 'LICENSE']) {
    assert.deepEqual(readFileSync(join(tts, name)), readFileSync(new URL(name, ttsSource)));
  }
});

native('rejects unknown synthesis versions and source before changing either plugin', t => {
  const { swift, synthesis, tts, run } = fixture(t);
  const metadata = join(tts, 'package.json');
  const manifest = readFileSync(metadata);
  const microphone = readFileSync(swift);
  const original = readFileSync(synthesis);
  writeFileSync(metadata, JSON.stringify({ ...JSON.parse(manifest), version: '8.0.3' }));
  assert.match(run().stderr, /Unreviewed speech plugin version/);
  assert.deepEqual(readFileSync(synthesis), original);
  writeFileSync(metadata, manifest);
  writeFileSync(synthesis, '// unrelated edit\n', { flag: 'a' });
  const changed = readFileSync(synthesis);
  assert.equal(run('--verify').status, 1);
  assert.match(run().stderr, /Unreviewed speech plugin source/);
  assert.deepEqual(readFileSync(synthesis), changed);
  writeFileSync(synthesis, original);
  writeFileSync(join(tts, ttsFiles, 'TextToSpeechPlugin.swift'), '// unrelated edit\n', { flag: 'a' });
  assert.match(run().stderr, /Unreviewed speech plugin wrapper/);
  assert.deepEqual(readFileSync(synthesis), original);
  assert.deepEqual(readFileSync(swift), microphone);
});

native('a linked synthesis source is never overwritten', t => {
  const { root, synthesis, run } = fixture(t);
  const original = readFileSync(synthesis);
  const elsewhere = join(root, 'elsewhere.swift');
  renameSync(synthesis, elsewhere);
  symlinkSync(elsewhere, synthesis);
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Refusing a linked/);
  assert.deepEqual(readFileSync(elsewhere), original);
});

// Compile the patched method bodies against local doubles on macOS and Linux.
function replay(t, root, source, tests, expected) {
  const implementation = source.replace(/^import .*$/gm, '').replaceAll('@objc ', '').replaceAll('public ', '');
  const fixtureSource = readFileSync(new URL('../scripts/speech-tests/' + tests, import.meta.url), 'utf8');
  const main = join(root, 'main.swift');
  const exe = join(root, 'test');
  writeFileSync(main, 'import Foundation\n' + implementation + '\n' + fixtureSource);
  const build = spawnSync('swiftc', ['-swift-version', '5', main, '-o', exe], { encoding: 'utf8', timeout: 90000 });
  if (process.platform !== 'darwin' && build.error?.code === 'ENOENT') return t.skip('Swift compiler unavailable');
  assert.equal(build.status, 0, build.stderr || build.error?.message);
  const result = spawnSync(exe, [], { encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  assert.equal(result.stdout.trim(), expected);
}

native('Swift replay checks synthesis startup, selection and delayed or duplicate cancellation', t => {
  const { root, synthesis, run } = fixture(t);
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  replay(t, root, readFileSync(synthesis, 'utf8'), 'main.swift', 'Synthesis replay passed');
});

native('Swift replay checks recognition interruptions, invalid routes, late callbacks and retries', t => {
  const { root, swift, run } = fixture(t);
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const patched = readFileSync(swift, 'utf8');
  const start = patched.indexOf('// Compiled in the pinned Capacitor speech plugin');
  assert.notEqual(start, -1);
  replay(t, root, patched.slice(start), 'recognition.swift', 'Recognition replay passed');
});
