// The installer checks the upstream Swift and the result against their reviewed hashes.
// Capacitor loads this plugin before Welcome, which also calls stop before the first word.
export function deferSynthesis(source) {
  return source
    .replace('import AVFoundation', 'import AVFoundation\nimport UIKit')
    .replace(/    let synthesizer = AVSpeechSynthesizer\(\)[\s\S]*?\n    }/, `    private var synthesizer: AVSpeechSynthesizer?
    private var calls: [ObjectIdentifier: CAPPluginCall] = [:]
    private let callsLock = NSLock()

    // Keep engine changes in bridge submission order, including stop during startup.
    private func onMain(_ action: @MainActor () -> Void) {
        if Thread.isMainThread {
            MainActor.assumeIsolated { action() }
        } else {
            DispatchQueue.main.sync { action() }
        }
    }`)
    .replaceAll('self.resolveCurrentCall()', 'resolve(utterance)')
    .replace(/        if queueStrategy == [\s\S]*?        self\.calls\.append\(call\)\n\n/, '')
    .replace('        synthesizer.speak(utterance)', `        onMain {
            guard UIApplication.shared.applicationState == .active else {
                call.reject("Speech interrupted")
                return
            }
            if queueStrategy == QUEUE_STRATEGY.QUEUE_FLUSH.rawValue {
                cancelQueuedSpeech()
            }
            let engine = synthesizer ?? AVSpeechSynthesizer()
            if synthesizer == nil {
                engine.usesApplicationAudioSession = false
                engine.delegate = self
                synthesizer = engine
            }
            callsLock.lock()
            calls[ObjectIdentifier(utterance)] = call
            callsLock.unlock()
            engine.speak(utterance)
        }`)
    .replace('        synthesizer.stopSpeaking(at: .immediate)', `        onMain { cancelQueuedSpeech() }
    }

    @MainActor private func cancelQueuedSpeech() {
        // A flush can discard queued words without a delegate callback. Detach
        // their calls before stopSpeaking, which can also call back inline.
        callsLock.lock()
        let cancelled = calls
        calls.removeAll()
        callsLock.unlock()
        synthesizer?.stopSpeaking(at: .immediate)
        for call in cancelled.values { call.resolve() }`)
    .replace(/    @objc private func resolveCurrentCall\(\) \{[\s\S]*?\n    }/, `    private func resolve(_ utterance: AVSpeechUtterance) {
        // A delayed cancellation must never settle a newer word's promise.
        callsLock.lock()
        let call = calls.removeValue(forKey: ObjectIdentifier(utterance))
        callsLock.unlock()
        call?.resolve()
    }`);
}
