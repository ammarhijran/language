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
  copyFileSync(new URL('../' + helper, import.meta.url), script);
  for (const name of ['ios/Plugin/Plugin.swift', 'package.json', 'LICENSE']) {
    copyFileSync(new URL(name, source), join(plugin, name));
  }
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' });
  return { root, plugin, swift, run, metadata };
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
    'b523e4386c760af0032ebeac3a8ae70a4624da7f4009f01ff576bb877c1cc138');
  const [before, after, duplicate] = patched.split('inputNode.installTap(');
  assert.equal(duplicate, undefined);
  assert.match(before, /guard audioSession\.isInputAvailable,[\s\S]+rejectCapture\(\)\s+return\s+}\s*$/);
  for (const format of ['hardware', 'format']) {
    assert.ok(before.includes(format + '.sampleRate.isFinite'));
    assert.ok(before.includes(format + '.sampleRate > 0'));
    assert.ok(before.includes(format + '.channelCount > 0'));
  }
  assert.ok(before.includes('call.reject("audio-capture", "audio-capture")'));
  assert.ok(before.includes('setActive(false, options: .notifyOthersOnDeactivation)'));
  assert.ok(after.includes('guard self.recognitionRequest === request'));
  assert.match(after, /catch \{\s*engine.stop\(\)\s*inputNode.removeTap\(onBus: 0\)\s*rejectCapture\(\)/);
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
