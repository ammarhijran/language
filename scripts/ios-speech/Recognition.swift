// Compiled in the pinned Capacitor speech plugin by patch-ios-speech.mjs.
// The app requests both permissions before start. Never begin recording from
// a permission callback that may outlive its lesson or its foreground visit.
import AVFoundation
import UIKit

@MainActor
private final class VoiceCapture {
    private let call: CAPPluginCall
    private let recognizer: SFSpeechRecognizer
    private let request = SFSpeechAudioBufferRecognitionRequest()
    private var task: SFSpeechRecognitionTask?
    private var engine: AVAudioEngine?
    private var started = false
    private var observers = [NSObjectProtocol]()
    private weak var plugin: SpeechRecognition?
    private var partial: Bool { request.shouldReportPartialResults }
    var listening: Bool { engine?.isRunning == true }

    init(call: CAPPluginCall, plugin: SpeechRecognition, recognizer: SFSpeechRecognizer) {
        self.call = call
        self.plugin = plugin
        self.recognizer = recognizer
        request.shouldReportPartialResults = call.getBool("partialResults") ?? false
    }

    func begin() {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playAndRecord, options: .defaultToSpeaker)
            try session.setMode(.default)
            try session.setActive(true)
        } catch {
            let reason = session.isInputAvailable ? "Microphone is already in use." : "audio-capture"
            finish(error: reason)
            return
        }
        guard session.isInputAvailable else {
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            finish(error: "audio-capture")
            return
        }
        let engine = AVAudioEngine()
        let input = engine.inputNode
        let hardware = input.inputFormat(forBus: 0)
        let format = input.outputFormat(forBus: 0)
        guard UIApplication.shared.applicationState == .active, session.isInputAvailable,
              hardware.sampleRate.isFinite, hardware.sampleRate > 0, hardware.channelCount > 0,
              format.sampleRate.isFinite, format.sampleRate > 0, format.channelCount > 0 else {
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            finish(error: "audio-capture")
            return
        }
        self.engine = engine
        let destination = request
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
            destination.append(buffer)
        }

        // Foreground and audio interruptions end this specific attempt even
        // if WebKit is suspended before its pause handler can call stop.
        let center = NotificationCenter.default
        for event in [UIApplication.willResignActiveNotification, UIApplication.didEnterBackgroundNotification,
                      UIScene.willDeactivateNotification, AVAudioSession.interruptionNotification] {
            observers.append(center.addObserver(forName: event, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.finish(error: "Speech interrupted") }
            })
        }
        task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            DispatchQueue.main.async {
                guard let self, self.plugin?.capture === self else { return }
                if let result, result.isFinal || self.partial {
                    let limit = max(0, self.call.getInt("maxResults") ?? 5)
                    let matches = result.transcriptions.prefix(limit).map { $0.formattedString }
                    if self.partial { self.plugin?.notifyListeners("partialResults", data: ["matches": matches]) }
                    if result.isFinal {
                        self.finish(matches: matches)
                        return
                    }
                }
                if let error { self.finish(error: error.localizedDescription) }
            }
        }
        engine.prepare()
        do {
            try engine.start()
            started = true
            plugin?.notifyListeners("listeningState", data: ["status": "started"])
            if partial { call.resolve() }
        } catch {
            finish(error: "audio-capture")
        }
    }

    // A normal stop closes the mic immediately. The recognizer gets the
    // same two seconds as js/speech.js to return words already spoken.
    func stopListening() {
        guard engine != nil else { return }
        closeInput()
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
            self?.finish(error: "No speech")
        }
    }

    private func closeInput() {
        guard let engine else { return }
        self.engine = nil
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        request.endAudio()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        plugin?.notifyListeners("listeningState", data: ["status": "stopped"])
    }

    func finish(matches: [String] = [], error: String? = nil) {
        guard let plugin, plugin.capture === self else { return }
        plugin.capture = nil
        for token in observers { NotificationCenter.default.removeObserver(token) }
        observers.removeAll()
        let alreadyResolved = partial && started
        closeInput()
        if error != nil { task?.cancel() }
        task = nil
        guard !alreadyResolved else { return }
        if let error { call.reject(error) }
        else { call.resolve(["matches": matches]) }
    }

}

extension SpeechRecognition {
    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard UIApplication.shared.applicationState == .active else {
                call.reject("Speech interrupted")
                return
            }
            guard self.capture?.listening != true else {
                call.reject(self.messageOngoing)
                return
            }
            guard SFSpeechRecognizer.authorizationStatus() == .authorized,
                  AVAudioSession.sharedInstance().recordPermission == .granted else {
                call.reject(self.messageMissingPermission)
                return
            }
            let language = call.getString("language") ?? "en-US"
            guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: language)) else {
                call.reject("Language not supported")
                return
            }
            self.capture?.finish(error: "Speech interrupted")
            let current = VoiceCapture(call: call, plugin: self, recognizer: recognizer)
            self.capture = current
            current.begin()
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.capture?.stopListening()
            call.resolve()
        }
    }

    @objc func isListening(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["listening": self.capture?.listening ?? false])
        }
    }
}
