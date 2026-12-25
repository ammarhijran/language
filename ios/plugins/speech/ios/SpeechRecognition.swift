import AVFoundation
import Capacitor
import Foundation
import Speech
import UIKit

/// One attempt at the microphone. It owns everything it opened, so a late
/// answer or an ending can only ever close its own attempt.
@MainActor
final class VoiceCapture {
    private let call: CAPPluginCall
    private let recognizer: SFSpeechRecognizer
    private let request = SFSpeechAudioBufferRecognitionRequest()
    private weak var plugin: SpeechRecognition?
    private var task: SFSpeechRecognitionTask?
    private var engine: AVAudioEngine?
    private var tapped = false
    private var observers = [NSObjectProtocol]()
    var listening: Bool { engine?.isRunning == true }

    init(call: CAPPluginCall, plugin: SpeechRecognition, recognizer: SFSpeechRecognizer) {
        self.call = call
        self.plugin = plugin
        self.recognizer = recognizer
        request.shouldReportPartialResults = false
    }

    func begin() {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playAndRecord, options: .defaultToSpeaker)
            try session.setMode(.default)
            try session.setActive(true)
        } catch {
            finish(error: session.isInputAvailable ? "Microphone is already in use." : "audio-capture")
            return
        }
        let engine = AVAudioEngine()
        self.engine = engine
        // Asking for the input node without an input, or tapping it with an
        // empty format, raises an exception that Swift cannot catch.
        guard session.isInputAvailable else {
            finish(error: "audio-capture")
            return
        }
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard Self.usable(input.inputFormat(forBus: 0)), Self.usable(format) else {
            finish(error: "audio-capture")
            return
        }
        let request = self.request
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
            request.append(buffer)
        }
        tapped = true
        watchForInterruptions()
        task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            DispatchQueue.main.async { self?.heard(result, error) }
        }
        engine.prepare()
        do {
            try engine.start()
            plugin?.notifyListeners("listeningState", data: ["status": "started"])
        } catch {
            finish(error: "audio-capture")
        }
    }

    private static func usable(_ format: AVAudioFormat) -> Bool {
        format.sampleRate.isFinite && format.sampleRate > 0 && format.channelCount > 0
    }

    // The web page can be suspended before it gets to say stop.
    private func watchForInterruptions() {
        let center = NotificationCenter.default
        for name in [UIApplication.willResignActiveNotification, UIApplication.didEnterBackgroundNotification] {
            observers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.finish(error: "Speech interrupted") }
            })
        }
        observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            // The same notification reports the end of an earlier interruption,
            // which can arrive after the learner has already started again.
            let type = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            guard type == AVAudioSession.InterruptionType.began.rawValue else { return }
            MainActor.assumeIsolated { self?.finish(error: "Speech interrupted") }
        })
    }

    private func heard(_ result: SFSpeechRecognitionResult?, _ error: Error?) {
        if let result, result.isFinal {
            let limit = max(0, call.getInt("maxResults") ?? 5)
            finish(matches: result.transcriptions.prefix(limit).map { $0.formattedString })
        } else if let error {
            // The text is translated and often vague ("Retry"): js/speech.js reads the code.
            let apple = error as NSError
            finish(error: apple.localizedDescription, code: "\(apple.domain) \(apple.code)")
        }
    }

    /// The microphone closes at once. The recognizer gets the same two seconds
    /// as js/speech.js to return the words already spoken.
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
        if tapped {
            engine.inputNode.removeTap(onBus: 0)
            request.endAudio()
        }
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        plugin?.notifyListeners("listeningState", data: ["status": "stopped"])
    }

    /// Answers the call once; whatever arrives later is ignored.
    func finish(matches: [String] = [], error: String? = nil, code: String? = nil) {
        guard let plugin, plugin.capture === self else { return }
        plugin.capture = nil
        observers.forEach { NotificationCenter.default.removeObserver($0) }
        observers.removeAll()
        closeInput()
        if let error {
            task?.cancel()
            call.reject(error, code)
        } else {
            call.resolve(["matches": matches])
        }
        task = nil
    }
}

@objc(SpeechRecognition)
public class SpeechRecognition: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SpeechRecognition"
    public let jsName = "SpeechRecognition"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSupportedLanguages", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermissions", returnType: CAPPluginReturnPromise)
    ]
    @MainActor var capture: VoiceCapture?

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["available": SFSpeechRecognizer()?.isAvailable ?? false])
    }

    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard UIApplication.shared.applicationState == .active else {
                call.reject("Speech interrupted")
                return
            }
            guard self.capture?.listening != true else {
                call.reject("Ongoing speech recognition")
                return
            }
            // js/speech.js has already asked for both permissions.
            guard SFSpeechRecognizer.authorizationStatus() == .authorized,
                  AVAudioSession.sharedInstance().recordPermission == .granted else {
                call.reject("Missing permission")
                return
            }
            guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: call.getString("language") ?? "en-US")) else {
                call.reject("Language not supported")
                return
            }
            self.capture?.finish(error: "Speech interrupted")
            let attempt = VoiceCapture(call: call, plugin: self, recognizer: recognizer)
            self.capture = attempt
            attempt.begin()
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.capture?.stopListening()
            call.resolve()
        }
    }

    @objc func getSupportedLanguages(_ call: CAPPluginCall) {
        call.resolve(["languages": SFSpeechRecognizer.supportedLocales().map { $0.identifier }])
    }

    /// Speech permission only: js/speech.js asks for both before listening.
    @objc override public func checkPermissions(_ call: CAPPluginCall) {
        let permission: String
        switch SFSpeechRecognizer.authorizationStatus() {
        case .authorized: permission = "granted"
        case .denied, .restricted: permission = "denied"
        default: permission = "prompt"
        }
        call.resolve(["speechRecognition": permission])
    }

    @objc override public func requestPermissions(_ call: CAPPluginCall) {
        SFSpeechRecognizer.requestAuthorization { status in
            guard status == .authorized else {
                self.checkPermissions(call)
                return
            }
            AVAudioSession.sharedInstance().requestRecordPermission { granted in
                call.resolve(["speechRecognition": granted ? "granted" : "denied"])
            }
        }
    }
}
