// Local fixes for Capacitor Community's speech plugins (MIT).
// npm prepare and CocoaPods run this. Keep each dependency and LICENSE in place.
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

// Capacitor constructs every registered plugin during loadView. Welcome then
// calls stop(), so a lazy property alone would still start AVSpeechSynthesizer.
function deferSynthesis(source) {
  return source
    .replace('import AVFoundation', 'import AVFoundation\nimport UIKit')
    .replace(/    let synthesizer = AVSpeechSynthesizer\(\)[\s\S]*?\n    }/, `    private var synthesizer: AVSpeechSynthesizer?
    private var calls: [CAPPluginCall] = []
    private let callsLock = NSLock()

    // Keep synthesis on main. Capacitor submits calls on its serial bridge
    // queue. Do not enqueue a delayed start that can run after stop().
    private func onMain(_ action: @MainActor () -> Void) {
        if Thread.isMainThread {
            MainActor.assumeIsolated { action() }
        } else {
            DispatchQueue.main.sync { action() }
        }
    }`)
    .replace(/        if queueStrategy == [\s\S]*?        self\.calls\.append\(call\)\n\n/, '')
    .replace('        synthesizer.speak(utterance)', `        onMain {
            guard UIApplication.shared.applicationState == .active else {
                call.reject("Speech interrupted")
                return
            }
            let engine = synthesizer ?? AVSpeechSynthesizer()
            if synthesizer == nil {
                engine.usesApplicationAudioSession = false
                engine.delegate = self
                synthesizer = engine
            }
            if queueStrategy == QUEUE_STRATEGY.QUEUE_FLUSH.rawValue {
                engine.stopSpeaking(at: .immediate)
            }
            callsLock.lock()
            calls.append(call)
            callsLock.unlock()
            engine.speak(utterance)
        }`)
    .replace('        synthesizer.stopSpeaking(at: .immediate)',
      '        onMain { synthesizer?.stopSpeaking(at: .immediate) }')
    .replace(/        guard let call = calls\.first[\s\S]*?        calls\.removeFirst\(\)/,
      `        // Delegate callbacks can arrive while the next utterance is submitted.
        callsLock.lock()
        let call = calls.isEmpty ? nil : calls.removeFirst()
        callsLock.unlock()
        call?.resolve()`);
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
      reviewed: 'b523e4386c760af0032ebeac3a8ae70a4624da7f4009f01ff576bb877c1cc138',
    }),
    prepare({
      dependency: synthesis, version: '8.0.2',
      swift: sources + 'TextToSpeech.swift', transform: deferSynthesis,
      original: 'cbe77d5b0fca3ee1be1b1a9a5e7a56351e0dd285655c2cb67bb27dd1f6f0e898',
      reviewed: 'a48b4675520e92e3bfbe73cd84937224f5590262ca05fcce1a1d121ee6191d80',
    }),
  ];
  for (const patch of patches) if (patch) install(patch);
} catch (error) {
  console.error('Verbuzo iOS speech patch failed.', error.message,
    'Run npm ci with the reviewed lockfile. Review plugin updates before changing this patch.');
  process.exitCode = 1;
}
