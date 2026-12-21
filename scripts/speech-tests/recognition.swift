// The Node test prepends the production capture implementation. Only the OS
// and bridge are doubles. Use the real main queue, notifications and deadline.
@MainActor final class UIApplication {
    enum State { case active, inactive }
    static let shared = UIApplication()
    static let willResignActiveNotification = Notification.Name("resign")
    static let didEnterBackgroundNotification = Notification.Name("background")
    var applicationState = State.active
}

enum UIScene {
    static let willDeactivateNotification = Notification.Name("deactivate")
}

final class CAPPluginCall {
    var arguments: [String: Any] = [:]
    var response: [String: Any]?
    var error: String?
    var settled: Bool { response != nil || error != nil }
    func getBool(_ name: String) -> Bool? { arguments[name] as? Bool }
    func getString(_ name: String) -> String? { arguments[name] as? String }
    func getInt(_ name: String) -> Int? { arguments[name] as? Int }
    func resolve(_ result: [String: Any] = [:]) {
        precondition(!settled)
        response = result
    }
    func reject(_ reason: String) {
        precondition(!settled)
        error = reason
    }
}

final class SpeechRecognition {
    fileprivate var capture: VoiceCapture?
    let messageMissingPermission = "Missing permission"
    let messageOngoing = "Ongoing speech recognition"
    var events: [String] = []
    var partialResults: [[String]] = []
    func notifyListeners(_ event: String, data: [String: Any]) {
        precondition(Thread.isMainThread)
        switch event {
        case "listeningState": events.append(data["status"] as! String)
        case "partialResults": partialResults.append(data["matches"] as! [String])
        default: preconditionFailure("Unexpected event")
        }
    }
}

enum CaptureError: Error { case unavailable }

final class AVAudioSession {
    enum Permission { case granted, denied }
    enum Category { case playAndRecord }
    enum Mode { case `default` }
    enum Option { case defaultToSpeaker, notifyOthersOnDeactivation }
    static let interruptionNotification = Notification.Name("interruption")
    private static let session = AVAudioSession()
    static func sharedInstance() -> AVAudioSession { session }
    var recordPermission = Permission.granted
    var isInputAvailable = true
    var active = false
    var busy = false
    func setCategory(_ category: Category, options: Option) throws {}
    func setMode(_ mode: Mode) throws {}
    func setActive(_ enabled: Bool, options: Option? = nil) throws {
        precondition(Thread.isMainThread && enabled != active)
        if enabled && busy { throw CaptureError.unavailable }
        if !enabled { precondition(options == .notifyOthersOnDeactivation) }
        active = enabled
    }
}

struct Format {
    var sampleRate: Double = 44_100
    var channelCount = 1
}

final class InputNode {
    static var hardware = Format()
    static var output = Format()
    static var installations = 0
    static var removals = 0
    var tap: ((Int, Int) -> Void)?
    func inputFormat(forBus: Int) -> Format { Self.hardware }
    func outputFormat(forBus: Int) -> Format { Self.output }
    func installTap(onBus: Int, bufferSize: Int, format: Format, block: @escaping (Int, Int) -> Void) {
        precondition(Thread.isMainThread && tap == nil && Self.installations == Self.removals)
        Self.installations += 1
        tap = block
    }
    func removeTap(onBus: Int) {
        precondition(Thread.isMainThread && tap != nil)
        Self.removals += 1
        tap = nil
    }
}

final class AVAudioEngine {
    static var failStart = false
    let inputNode = InputNode()
    var isRunning = false
    func prepare() { precondition(inputNode.tap != nil) }
    func start() throws {
        precondition(Thread.isMainThread && AVAudioSession.sharedInstance().active)
        if Self.failStart { throw CaptureError.unavailable }
        isRunning = true
        inputNode.tap?(1, 0)
    }
    func stop() { isRunning = false }
}

final class SFSpeechAudioBufferRecognitionRequest {
    var shouldReportPartialResults = false
    var ended = false
    var buffers = 0
    func append(_ buffer: Int) { precondition(!ended); buffers += 1 }
    func endAudio() { precondition(!ended); ended = true }
}

struct Transcription { let formattedString: String }
struct RecognitionResult {
    var isFinal = true
    let transcriptions = ["first", "second"].map(Transcription.init)
}

final class SFSpeechRecognitionTask {
    let request: SFSpeechAudioBufferRecognitionRequest
    let reply: (RecognitionResult?, Error?) -> Void
    var cancelled = false
    init(_ request: SFSpeechAudioBufferRecognitionRequest, _ reply: @escaping (RecognitionResult?, Error?) -> Void) {
        self.request = request
        self.reply = reply
    }
    func cancel() { precondition(!cancelled); cancelled = true }
}

final class SFSpeechRecognizer {
    enum Permission { case authorized, denied }
    static var permission = Permission.authorized
    static var latest: SFSpeechRecognitionTask!
    static func authorizationStatus() -> Permission { permission }
    init?(locale: Locale) { if locale.identifier.hasPrefix("xx") { return nil } }
    func recognitionTask(with request: SFSpeechAudioBufferRecognitionRequest,
                         resultHandler: @escaping (RecognitionResult?, Error?) -> Void) -> SFSpeechRecognitionTask {
        let task = SFSpeechRecognitionTask(request, resultHandler)
        Self.latest = task
        return task
    }
}

// Drain through a marker instead of assuming callbacks run immediately.
func drain() {
    let marker = DispatchSemaphore(value: 0)
    DispatchQueue.main.async { marker.signal() }
    while marker.wait(timeout: .now()) == .timedOut {
        RunLoop.main.run(until: Date().addingTimeInterval(0.005))
    }
}

@MainActor private func replayRecognition() {
    let plugin = SpeechRecognition()
    let session = AVAudioSession.sharedInstance()
    func start(_ arguments: [String: Any] = [:]) -> CAPPluginCall {
        let call = CAPPluginCall()
        call.arguments = arguments
        plugin.start(call)
        drain()
        return call
    }
    func stop() {
        let call = CAPPluginCall()
        plugin.stop(call)
        drain()
        precondition(call.response != nil)
    }
    func checkListening(_ expected: Bool) {
        let call = CAPPluginCall()
        plugin.isListening(call)
        drain()
        precondition(call.response?["listening"] as? Bool == expected)
        precondition(session.active == expected)
        precondition(InputNode.installations - InputNode.removals == (expected ? 1 : 0))
    }

    // A queued bridge call must recheck the foreground before opening input.
    let queued = CAPPluginCall()
    plugin.start(queued)
    UIApplication.shared.applicationState = .inactive
    drain()
    precondition(queued.error == "Speech interrupted")
    UIApplication.shared.applicationState = .active
    SFSpeechRecognizer.permission = .denied
    precondition(start().error == plugin.messageMissingPermission)
    SFSpeechRecognizer.permission = .authorized
    session.recordPermission = .denied
    precondition(start().error == plugin.messageMissingPermission)
    session.recordPermission = .granted
    precondition(start(["language": "xx"]).error == "Language not supported")
    session.busy = true
    precondition(start().error?.contains("in use") == true)
    session.busy = false
    session.isInputAvailable = false
    precondition(start().error == "audio-capture")
    session.isInputAvailable = true
    for invalid in [Format(sampleRate: 0), Format(sampleRate: .nan),
                    Format(sampleRate: .infinity), Format(channelCount: 0)] {
        InputNode.hardware = invalid
        precondition(start().error == "audio-capture")
        InputNode.hardware = Format()
        InputNode.output = invalid
        precondition(start().error == "audio-capture")
        InputNode.output = Format()
    }
    checkListening(false)
    precondition(InputNode.installations == 0 && SFSpeechRecognizer.latest == nil)

    AVAudioEngine.failStart = true
    precondition(start().error == "audio-capture")
    precondition(SFSpeechRecognizer.latest.cancelled && SFSpeechRecognizer.latest.request.ended)
    AVAudioEngine.failStart = false
    checkListening(false)

    plugin.events.removeAll()
    let first = start(["maxResults": 1])
    let task = SFSpeechRecognizer.latest!
    precondition(task.request.buffers == 1 && !first.settled)
    precondition(start().error == plugin.messageOngoing)
    checkListening(true)
    task.reply(RecognitionResult(isFinal: false), nil)
    stop()
    stop()
    checkListening(false)
    precondition(!first.settled && !task.cancelled && task.request.ended)
    task.reply(RecognitionResult(), CaptureError.unavailable)
    task.reply(nil, CaptureError.unavailable)
    drain()
    precondition(first.response?["matches"] as? [String] == ["first"])
    precondition(plugin.events == ["started", "stopped"] && plugin.capture == nil)

    let replaced = start()
    let stale = SFSpeechRecognizer.latest!
    stop()
    let next = start()
    precondition(replaced.error == "Speech interrupted" && stale.cancelled)
    stale.reply(RecognitionResult(), nil)
    checkListening(true)
    precondition(!next.settled)
    SFSpeechRecognizer.latest.reply(nil, CaptureError.unavailable)
    checkListening(false)
    precondition(next.error != nil && SFSpeechRecognizer.latest.cancelled)

    for event in [UIApplication.willResignActiveNotification, UIApplication.didEnterBackgroundNotification,
                  UIScene.willDeactivateNotification, AVAudioSession.interruptionNotification] {
        let call = start()
        let interrupted = SFSpeechRecognizer.latest!
        interrupted.reply(RecognitionResult(), nil)
        NotificationCenter.default.post(name: event, object: nil)
        checkListening(false)
        precondition(call.error == "Speech interrupted" && interrupted.cancelled && interrupted.request.ended)
    }

    let partial = start(["partialResults": true])
    precondition(partial.response != nil)
    SFSpeechRecognizer.latest.reply(RecognitionResult(isFinal: false), nil)
    drain()
    precondition(plugin.partialResults == [["first", "second"]])
    SFSpeechRecognizer.latest.reply(nil, CaptureError.unavailable)
    checkListening(false)

    let silent = start()
    stop()
    let deadline = Date().addingTimeInterval(5)
    while !silent.settled && Date() < deadline {
        RunLoop.main.run(until: Date().addingTimeInterval(0.02))
    }
    precondition(silent.error == "No speech" && SFSpeechRecognizer.latest.cancelled)
    checkListening(false)
}

MainActor.assumeIsolated { replayRecognition() }
print("Recognition replay passed")
