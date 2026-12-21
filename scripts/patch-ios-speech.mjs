// Local fixes for Capacitor Community's speech plugins (MIT).
// npm prepare and CocoaPods run this. Keep each dependency and LICENSE in place.
import { deferSynthesis } from './ios-speech-synthesis.mjs';
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));

function file(dependency, name) {
  const path = join(root, 'node_modules', dependency, name);
  if (!lstatSync(path).isFile() || realpathSync(path) !== path) {
    throw new Error('Refusing a linked or non-file plugin path: ' + name);
  }
  return path;
}

// Keep Capacitor registration, permission and locale handling from the verified plugin.
// Replace its mutable recognition state and start/stop methods as a single unit.
function harden(source) {
  const recognition = readFileSync(new URL('./ios-speech/Recognition.swift', import.meta.url), 'utf8');
  const fields = source.indexOf('    private var speechRecognizer:');
  const available = source.indexOf('    @objc func available(', fields);
  const start = source.indexOf('    @objc func start(', available);
  const languages = source.indexOf('    @objc func getSupportedLanguages(', start);
  if (!(fields > 0 && fields < available && available < start && start < languages)) {
    throw new Error('Unexpected Swift recognition methods.');
  }
  return source.slice(0, fields) + '    fileprivate var capture: VoiceCapture?\n\n' +
    source.slice(available, start) + source.slice(languages) + '\n' + recognition;
}

function prepare({ dependency, version, swift, original, reviewed, transform }) {
  const pkg = JSON.parse(readFileSync(file(dependency, 'package.json'), 'utf8'));
  if (pkg.name !== dependency || pkg.version !== version) throw new Error('Unreviewed speech plugin version: ' + dependency);
  const path = file(dependency, swift);
  const bytes = readFileSync(path);
  const hash = digest(bytes);
  if (hash === reviewed) return;
  if (hash !== original) throw new Error('Unreviewed speech plugin source: ' + dependency);
  if (process.argv.includes('--verify')) throw new Error('Missing reviewed speech patch: ' + dependency);
  const output = transform(bytes.toString('utf8'));
  if (digest(output) !== reviewed) throw new Error('Unreviewed speech patch result: ' + dependency);
  return { dependency, swift, path, bytes, output };
}

function install({ dependency, swift, path, bytes, output }) {
  const temp = mkdtempSync(join(dirname(path), '.verbuzo-speech-'));
  try {
    const next = join(temp, 'Plugin.swift');
    writeFileSync(next, output, { flag: 'wx', mode: 0o600 });
    if (!readFileSync(file(dependency, swift)).equals(bytes)) {
      throw new Error('Speech plugin changed during patching.');
    }
    renameSync(next, path);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

try {
  // The unmodified wrapper must still validate languages before calling speak
  // and resolve stop even if the synthesizer has never been created.
  const synthesis = '@capacitor-community/text-to-speech';
  const sources = 'ios/Sources/TextToSpeechPlugin/';
  const wrapper = readFileSync(file(synthesis, sources + 'TextToSpeechPlugin.swift'));
  if (digest(wrapper) !== '9085ee014aad6bb21fa59db1f4a56a413df41eb55ab50892277f7dc5d4d4dd75') {
    throw new Error('Unreviewed speech plugin wrapper: ' + synthesis);
  }

  // Validate both plugins before changing either source.
  const patches = [
    prepare({
      dependency: '@capacitor-community/speech-recognition', version: '7.0.1',
      swift: 'ios/Plugin/Plugin.swift', transform: harden,
      original: '34a2d843d1d24fd8b4e5c3e0f50f8b6eb9dd0ec66ceab04d2fec6864b20ed9f6',
      reviewed: '0e2033ccd12e252fc76b470a21e4587057b43c35504a6a2f6851e2f757861161',
    }),
    prepare({
      dependency: synthesis, version: '8.0.2',
      swift: sources + 'TextToSpeech.swift', transform: deferSynthesis,
      original: 'cbe77d5b0fca3ee1be1b1a9a5e7a56351e0dd285655c2cb67bb27dd1f6f0e898',
      reviewed: 'd22ba4e2452b04712ab2b39e76a12e5e4c911fb1bc33ca39ee4a79d72487b208',
    }),
  ];
  for (const patch of patches) if (patch) install(patch);
} catch (error) {
  console.error('Verbuzo iOS speech patch failed.', error.message,
    'Run npm ci with the reviewed lockfile. Review plugin updates before changing this patch.');
  process.exitCode = 1;
}
