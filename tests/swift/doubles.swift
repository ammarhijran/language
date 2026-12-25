// Stand-ins for the parts of iOS and Capacitor that ios/plugins/speech uses.
// They fail loudly on what the real frameworks punish: work off the main
// thread, an empty sound format, a second tap, a call answered twice.
import Foundation

let CAPPluginReturnPromise = "promise"
struct CAPPluginMethod { let name: String; let returnType: String }
protocol CAPBridgedPlugin {}

final class CAPPluginCall {
    let options: [String: Any]
    var answer: String?
    var code: String?
    var data: [String: Any] = [:]
    init(_ options: [String: Any] = [:]) { self.options = options }
    func getString(_ name: String) -> String? { options[name] as? String }
    func getInt(_ name: String) -> Int? { options[name] as? Int }
    func getBool(_ name: String) -> Bool? { options[name] as? Bool }
    func getFloat(_ name: String) -> Float? { options[name] as? Float }
    func resolve(_ data: [String: Any] = [:]) { settle("ok"); self.data = data }
    func reject(_ reason: String, _ code: String? = nil) { settle(reason); self.code = code }
    private func settle(_ value: String) { precondition(answer == nil, "answered twice"); answer = value }
}

class CAPPlugin: NSObject {
    var events = [String]()
    func notifyListeners(_ event: String, data: [String: Any]) { events.append(data["status"] as! String) }
    func checkPermissions(_ call: CAPPluginCall) {}
    func requestPermissions(_ call: CAPPluginCall) {}
}

final class UIApplication {
    enum State { case active, inactive }
    static let shared = UIApplication()
    static let willResignActiveNotification = Notification.Name("resign")
    static let didEnterBackgroundNotification = Notification.Name("background")
    var applicationState = State.active
}

// ---------- Microphone ----------

/// What Apple answered to silence in the simulator (25 December).
func Unavailable() -> Error {
    NSError(domain: "kAFAssistantErrorDomain", code: 203, userInfo: [NSLocalizedDescriptionKey: "Retry"])
}
let AVAudioSessionInterruptionTypeKey = "type"

final class AVAudioSession {
    enum Permission { case granted, denied }
    enum Category { case playAndRecord }
    enum Mode { case `default` }
    enum Option { case defaultToSpeaker, notifyOthersOnDeactivation }
    enum InterruptionType: UInt { case ended = 0, began = 1 }
    static let interruptionNotification = Notification.Name("interruption")
    private static let session = AVAudioSession()
    static func sharedInstance() -> AVAudioSession { session }
    var recordPermission = Permission.granted
    var isInputAvailable = true
    var busy = false
    var active = false
    func requestRecordPermission(_ reply: @escaping (Bool) -> Void) { reply(recordPermission == .granted) }
    func setCategory(_: Category, options: Option) throws {}
    func setMode(_: Mode) throws {}
    func setActive(_ on: Bool, options: Option? = nil) throws {
        precondition(Thread.isMainThread)
        if on && busy { throw Unavailable() }
        active = on
    }
}

struct AVAudioFormat { var sampleRate = 48_000.0; var channelCount = 1 }

final class AVAudioInputNode {
    static var hardware = AVAudioFormat()
    static var format = AVAudioFormat()
    static var open = 0
    private var tap: ((Int, Int) -> Void)?
    func inputFormat(forBus: Int) -> AVAudioFormat { Self.hardware }
    func outputFormat(forBus: Int) -> AVAudioFormat { Self.format }
    func installTap(onBus: Int, bufferSize: Int, format: AVAudioFormat, block: @escaping (Int, Int) -> Void) {
        precondition(format.sampleRate > 0 && format.channelCount > 0, "iOS raises an exception here")
        precondition(tap == nil && Self.open == 0, "two microphones open")
        Self.open += 1
        tap = block
    }
    func removeTap(onBus: Int) { precondition(tap != nil); Self.open -= 1; tap = nil }
    func sound() { tap?(1, 0) }
}

final class AVAudioEngine {
    static var fails = false
    static weak var latest: AVAudioEngine?
    private let node = AVAudioInputNode()
    var inputNode: AVAudioInputNode {
        precondition(AVAudioSession.sharedInstance().isInputAvailable, "iOS raises an exception here")
        return node
    }
    private(set) var isRunning = false
    init() { Self.latest = self }
    func prepare() {}
    func start() throws {
        if Self.fails { throw Unavailable() }
        isRunning = true
        node.sound()
    }
    func stop() { isRunning = false }
}

final class SFSpeechAudioBufferRecognitionRequest {
    var shouldReportPartialResults = true
    var sounds = 0
    var ended = false
    func append(_: Int) { precondition(!ended); sounds += 1 }
    func endAudio() { precondition(!ended); ended = true }
}

struct SFTranscription { let formattedString: String }
struct SFSpeechRecognitionResult {
    var isFinal = true
    var transcriptions = ["merhaba", "merhabalar"].map(SFTranscription.init)
}

final class SFSpeechRecognitionTask {
    let request: SFSpeechAudioBufferRecognitionRequest
    let reply: (SFSpeechRecognitionResult?, Error?) -> Void
    var cancelled = false
    init(_ request: SFSpeechAudioBufferRecognitionRequest, _ reply: @escaping (SFSpeechRecognitionResult?, Error?) -> Void) {
        self.request = request
        self.reply = reply
    }
    // Apple reports a cancelled task as a late error.
    func cancel() { cancelled = true; reply(nil, Unavailable()) }
}

final class SFSpeechRecognizer {
    enum Status { case authorized, denied, restricted, notDetermined }
    static var status = Status.authorized
    static var tasks = [SFSpeechRecognitionTask]()
    static func authorizationStatus() -> Status { status }
    static func requestAuthorization(_ reply: @escaping (Status) -> Void) { reply(status) }
    static func supportedLocales() -> Set<Locale> { [Locale(identifier: "tr-TR")] }
    let isAvailable = true
    init?() {}
    init?(locale: Locale) { if locale.identifier.hasPrefix("xx") { return nil } }
    func recognitionTask(with request: SFSpeechAudioBufferRecognitionRequest,
                         resultHandler: @escaping (SFSpeechRecognitionResult?, Error?) -> Void) -> SFSpeechRecognitionTask {
        precondition(!request.shouldReportPartialResults)
        Self.tasks.append(SFSpeechRecognitionTask(request, resultHandler))
        return Self.tasks.last!
    }
}

// ---------- Voice ----------

let AVSpeechUtteranceDefaultSpeechRate: Float = 0.5

final class AVSpeechSynthesisVoice {
    let language: String
    var name: String { language }
    var identifier: String { "voice." + language }
    init?(language: String) { if language.hasPrefix("xx") { return nil }; self.language = language }
    static func speechVoices() -> [AVSpeechSynthesisVoice] { ["tr-TR", "ar-EG"].compactMap { .init(language: $0) } }
}

final class AVSpeechUtterance {
    let speechString: String
    var rate: Float = 0
    var voice: AVSpeechSynthesisVoice?
    init(string: String) { speechString = string }
}

protocol AVSpeechSynthesizerDelegate: AnyObject {
    func speechSynthesizer(_: AVSpeechSynthesizer, didFinish: AVSpeechUtterance)
    func speechSynthesizer(_: AVSpeechSynthesizer, didCancel: AVSpeechUtterance)
}

final class AVSpeechSynthesizer {
    enum Boundary { case immediate }
    struct Made { weak var engine: AVSpeechSynthesizer? }
    static var made = [Made]()
    // About two seconds after its last word an engine deactivates its audio
    // and closes any microphone with it (App's simulator logs, 25 December).
    static var closesMicrophone: Bool { made.contains { $0.engine.map { $0.spoke && $0.reading == nil } ?? false } }
    private var spoke = false
    weak var delegate: AVSpeechSynthesizerDelegate?
    var usesApplicationAudioSession = true
    var reading: AVSpeechUtterance?
    var losesCancel = false // iOS may say nothing about a text stopped before it began
    init() { precondition(Thread.isMainThread); Self.made.append(Made(engine: self)) }
    func speak(_ utterance: AVSpeechUtterance) {
        precondition(Thread.isMainThread && !usesApplicationAudioSession && reading == nil)
        reading = utterance
        spoke = true
    }
    func stopSpeaking(at: Boundary) {
        precondition(Thread.isMainThread)
        let stopped = reading
        reading = nil
        if let stopped, !losesCancel { delegate?.speechSynthesizer(self, didCancel: stopped) }
    }
}
