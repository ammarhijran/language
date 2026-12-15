// Local fix for @capacitor-community/speech-recognition 7.0.1 (MIT).
// Run from CocoaPods after npm ci. Keep the dependency and its LICENSE in place.
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const original = '34a2d843d1d24fd8b4e5c3e0f50f8b6eb9dd0ec66ceab04d2fec6864b20ed9f6';
const reviewed = 'b523e4386c760af0032ebeac3a8ae70a4624da7f4009f01ff576bb877c1cc138';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const dependency = '@capacitor-community/speech-recognition';

function file(name) {
  const path = join(root, 'node_modules', dependency, name);
  if (!lstatSync(path).isFile() || realpathSync(path) !== path) {
    throw new Error('Refusing a linked or non-file plugin path: ' + name);
  }
  return path;
}

// Check the active input and the format used by the tap before creating a
// recognition task. An invalid format can assert outside Swift error handling.
function harden(source) {
  const start = source.indexOf('            self.audioEngine = AVAudioEngine.init()');
  const handler = source.indexOf('                if result != nil {', start);
  const oldTap = source.indexOf('            inputNode.installTap(', handler);
  const prepare = source.indexOf('            self.audioEngine?.prepare()', oldTap);
  const stop = source.indexOf('    @objc func stop(', prepare);
  if (!(start >= 0 && start < handler && handler < oldTap && oldTap < prepare && prepare < stop)) {
    throw new Error('Expected the reviewed Swift speech start method.');
  }
  const setup = `            // Verbuzo: validate the audio route before installing a microphone tap.
            guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: language)) else {
                call.reject("Language not supported")
                return
            }
            let audioSession = AVAudioSession.sharedInstance()
            func rejectCapture() {
                self.recognitionRequest?.endAudio()
                self.recognitionRequest = nil
                self.recognitionTask?.cancel()
                self.recognitionTask = nil
                self.speechRecognizer = nil
                self.audioEngine = nil
                try? audioSession.setActive(false, options: .notifyOthersOnDeactivation)
                call.reject("audio-capture", "audio-capture")
            }

            do {
                try audioSession.setCategory(.playAndRecord, options: .defaultToSpeaker)
                try audioSession.setMode(.default)
                try audioSession.setActive(true)
            } catch {
                if audioSession.isInputAvailable {
                    call.reject("Microphone is already in use by another application.")
                } else {
                    rejectCapture()
                }
                return
            }

            guard audioSession.isInputAvailable else { rejectCapture(); return }
            let engine = AVAudioEngine()
            let request = SFSpeechAudioBufferRecognitionRequest()
            request.shouldReportPartialResults = partialResults
            self.audioEngine = engine
            self.recognitionRequest = request
            self.speechRecognizer = recognizer

            let inputNode = engine.inputNode
            let hardware = inputNode.inputFormat(forBus: 0)
            let format = inputNode.outputFormat(forBus: 0)
            guard audioSession.isInputAvailable,
                  hardware.sampleRate.isFinite, hardware.sampleRate > 0, hardware.channelCount > 0,
                  format.sampleRate.isFinite, format.sampleRate > 0, format.channelCount > 0 else {
                rejectCapture()
                return
            }
            inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
                request.append(buffer)
            }
            self.recognitionTask = recognizer.recognitionTask(with: request, resultHandler: { (result, error) in
                // A cancelled attempt must not tear down a subsequent recording.
                guard self.recognitionRequest === request else { return }
`;
  const callback = source.slice(handler, oldTap)
    .replaceAll('self.audioEngine!.stop()', 'engine.stop()')
    .replaceAll('self.audioEngine?.inputNode.removeTap(onBus: 0)', 'inputNode.removeTap(onBus: 0)');
  const launch = source.slice(prepare, stop)
    .replaceAll('self.audioEngine?.', 'engine.')
    .replace('call.reject(self.messageUnknown)', `engine.stop()
                inputNode.removeTap(onBus: 0)
                rejectCapture()`);
  return source.slice(0, start) + setup + callback + launch + source.slice(stop);
}

function patch() {
  const pkg = JSON.parse(readFileSync(file('package.json'), 'utf8'));
  if (pkg.name !== dependency || pkg.version !== '7.0.1') throw new Error('Unreviewed speech plugin version.');
  const path = file('ios/Plugin/Plugin.swift');
  const bytes = readFileSync(path);
  const hash = digest(bytes);
  if (hash === reviewed) return;
  if (process.argv.includes('--verify')) throw new Error('Missing reviewed microphone guard.');
  if (hash !== original) throw new Error('Unreviewed speech plugin source.');
  const output = harden(bytes.toString('utf8'));
  if (digest(output) !== reviewed) throw new Error('Unreviewed speech patch result.');

  const temp = mkdtempSync(join(dirname(path), '.verbuzo-speech-'));
  try {
    const next = join(temp, 'Plugin.swift');
    writeFileSync(next, output, { flag: 'wx', mode: 0o600 });
    if (!readFileSync(file('ios/Plugin/Plugin.swift')).equals(bytes)) {
      throw new Error('Speech plugin changed during patching.');
    }
    renameSync(next, path);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

try {
  patch();
} catch (error) {
  console.error('Verbuzo iOS speech patch failed.', error.message,
    'Run npm ci with the reviewed lockfile. Review plugin updates before changing this patch.');
  process.exitCode = 1;
}
