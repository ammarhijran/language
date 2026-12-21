// The Node test prepends TextToSpeech.swift. No Apple frameworks or audio devices.
@MainActor final class UIApplication {
    enum State { case active, inactive }
    static let shared = UIApplication()
    var applicationState = State.active
}

final class CAPPluginCall {
    var resolutions = 0
    var rejection: String?
    func resolve() { resolutions += 1 }
    func reject(_ reason: String) { rejection = reason }
}

let AVSpeechUtteranceDefaultSpeechRate: Float = 0.5
struct AVSpeechSynthesisVoice {
    let language: String
    init?(language: String) {
        guard language != "unsupported" else { return nil }
        self.language = language
    }
    static func speechVoices() -> [Self] {
        ["en-US", "ar-EG"].compactMap { Self(language: $0) }
    }
}

final class AVSpeechUtterance {
    let string: String
    init(string: String) { self.string = string }
    var voice: AVSpeechSynthesisVoice?
    var rate: Float = 0
    var pitchMultiplier: Float = 0
    var volume: Float = 0
}

protocol AVSpeechSynthesizerDelegate {}
final class AVSpeechSynthesizer {
    enum Boundary { case immediate }
    static var instances = 0
    static weak var latest: AVSpeechSynthesizer?
    weak var delegate: TextToSpeech?
    var usesApplicationAudioSession = true
    var pending: [AVSpeechUtterance] = []
    var silentFlush = false
    init() {
        precondition(Thread.isMainThread)
        Self.instances += 1
        Self.latest = self
    }
    func speak(_ utterance: AVSpeechUtterance) {
        precondition(Thread.isMainThread && !usesApplicationAudioSession)
        pending.append(utterance)
    }
    func stopSpeaking(at: Boundary) {
        precondition(Thread.isMainThread)
        if silentFlush { pending.removeAll(); return }
        while !pending.isEmpty { delegate?.speechSynthesizer(self, didCancel: pending.removeFirst()) }
    }
}

let speech = TextToSpeech()
speech.stop() // Startup renders Welcome and cancels any old speech.
precondition(speech.getSupportedLanguages() == ["en-US", "ar-EG"])
precondition(!speech.isLanguageSupported("unsupported"))
precondition(speech.isLanguageSupported("ar-EG"))
precondition(AVSpeechSynthesizer.instances == 0)

func submit(_ text: String, voice: Int = -1, flush: Bool = false) -> CAPPluginCall {
    let call = CAPPluginCall()
    try! speech.speak(text, "en-US", 0.9, 1.2, "ambient", 0.7, voice, flush ? 0 : 1, call)
    return call
}

MainActor.assumeIsolated {
    UIApplication.shared.applicationState = .inactive
    let blocked = submit("blocked")
    precondition(blocked.rejection != nil && AVSpeechSynthesizer.instances == 0)
    UIApplication.shared.applicationState = .active
}

// Capacitor invokes methods on a serial queue. Pump main while the call runs.
let bridge = DispatchQueue(label: "test.bridge")
let done = DispatchSemaphore(value: 0)
bridge.async {
    let first = submit("first", voice: 1)
    let engine = AVSpeechSynthesizer.latest!
    let selected = engine.pending.first!
    precondition(selected.voice?.language == "ar-EG")
    precondition(selected.pitchMultiplier == 1.2 && selected.volume == 0.7)
    let second = submit("second", voice: 99)
    precondition(engine.pending.map(\.string) == ["first", "second"])
    precondition(engine.pending.last?.voice?.language == "en-US")
    speech.speechSynthesizer(engine, didFinish: engine.pending.removeFirst())
    precondition(first.resolutions == 1 && second.resolutions == 0)
    let flushed = engine.pending.first!
    let replacement = submit("replacement", flush: true)
    speech.speechSynthesizer(engine, didCancel: flushed)
    speech.speechSynthesizer(engine, didFinish: flushed)
    precondition(second.resolutions == 1 && replacement.resolutions == 0)
    precondition(engine.pending.map(\.string) == ["replacement"])
    speech.stop()
    speech.stop()
    precondition(replacement.resolutions == 1 && engine.pending.isEmpty)
    // The second word finishes first, with a late duplicate.
    let a = submit("A")
    let b = submit("B")
    let spokenB = engine.pending.removeLast()
    speech.speechSynthesizer(engine, didFinish: spokenB)
    speech.speechSynthesizer(engine, didCancel: spokenB)
    precondition(a.resolutions == 0 && b.resolutions == 1)
    let c = submit("C")
    let unheardA = engine.pending[0]
    engine.silentFlush = true
    let d = submit("D", flush: true)
    precondition(a.resolutions == 1 && c.resolutions == 1 && d.resolutions == 0)
    speech.speechSynthesizer(engine, didCancel: unheardA)
    precondition(d.resolutions == 0)
    let spokenD = engine.pending.removeLast()
    DispatchQueue.concurrentPerform(iterations: 25) { index in
        if index.isMultiple(of: 2) {
            speech.speechSynthesizer(engine, didFinish: spokenD)
        } else {
            speech.speechSynthesizer(engine, didCancel: spokenD)
        }
    }
    precondition(d.resolutions == 1)
    done.signal()
}
while done.wait(timeout: .now()) == .timedOut {
    RunLoop.main.run(until: Date().addingTimeInterval(0.01))
}
precondition(AVSpeechSynthesizer.instances == 1)
precondition(AVSpeechSynthesizer.latest!.pending.isEmpty)
print("Synthesis replay passed")
