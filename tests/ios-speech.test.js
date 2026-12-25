// Verbuzo's own iPhone microphone and voice plugins (ios/plugins/speech).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const SOURCES = 'ios/plugins/speech/ios/';
const PUBLISHED = ['@capacitor-community/speech-recognition', '@capacitor-community/text-to-speech'];

test('the iPhone gets every plugin except the two Verbuzo replaces', () => {
  const included = JSON.parse(read('capacitor.config.json')).ios.includePlugins;
  const { dependencies } = JSON.parse(read('package.json'));
  const platform = ['@capacitor/android', '@capacitor/core', '@capacitor/ios'];
  assert.deepEqual([...included].sort(), Object.keys(dependencies).filter((d) => ![...platform, ...PUBLISHED].includes(d)).sort());
  const podfile = read('ios/App/Podfile');
  assert.ok(podfile.includes("pod 'VerbuzoIosSpeech', :path => '../plugins/speech'"));
  assert.doesNotMatch(podfile, /CapacitorCommunity(SpeechRecognition|TextToSpeech)/);
  // Android keeps the published ones.
  const gradle = read('android/capacitor.settings.gradle');
  assert.ok(PUBLISHED.every((d) => gradle.includes(`node_modules/${d}/android`)));
});

test('the iPhone plugins offer every method js/speech.js calls', () => {
  const js = read('js/speech.js');
  for (const [name, file] of [['STT', 'SpeechRecognition'], ['TTS', 'TextToSpeechPlugin']]) {
    const swift = read(`${SOURCES}${file}.swift`);
    const called = new Set([...js.matchAll(new RegExp(`\\b${name}\\.(\\w+)\\(`, 'g'))].map((m) => m[1]).filter((m) => m !== 'addListener'));
    assert.ok(called.size >= 4);
    for (const method of called) {
      assert.ok(swift.includes(`CAPPluginMethod(name: "${method}"`) && swift.includes(`func ${method}(`), `${file}.${method}`);
    }
  }
});

// The iOS workflow's Mac always has a compiler; elsewhere this runs when one is installed.
test('the Swift files replayed against stand-ins for Apple\'s audio', { timeout: 300_000 }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'verbuzo-swift-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const files = readdirSync(new URL(SOURCES, root)).map((name) => {
    const source = read(SOURCES + name).replace(/^import .*$/gm, '').replace(/@objc(\(\w+\))? /g, '').replace(/@objc\(\w+\)$/gm, '').replaceAll('public ', '');
    writeFileSync(join(dir, name), `import Foundation\n${source}`);
    return join(dir, name);
  });
  for (const name of ['doubles.swift', 'main.swift']) {
    writeFileSync(join(dir, name), read(`tests/swift/${name}`));
    files.push(join(dir, name));
  }
  const exe = join(dir, 'replay');
  const build = spawnSync('swiftc', ['-swift-version', '5', ...files, '-o', exe], { encoding: 'utf8', timeout: 240_000 });
  if (build.error?.code === 'ENOENT' && process.platform !== 'darwin') { t.skip('no Swift compiler here'); return; }
  assert.equal(build.status, 0, build.stderr || String(build.error));
  const run = spawnSync(exe, [], { encoding: 'utf8', timeout: 30_000 });
  assert.equal(run.stdout.trim(), 'Replay passed', run.stderr);
});
