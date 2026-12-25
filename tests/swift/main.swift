// Replays ios/plugins/speech against doubles.swift. Run by tests/ios-speech.test.js.
import Foundation

func check(_ ok: Bool, _ what: String, line: Int = #line) {
    if !ok { print("FAILED line \(line): \(what)"); exit(1) }
}

/// Let everything already sent to the main queue run, and what that sends on.
func settle() {
    for _ in 0..<3 {
        var done = false
        DispatchQueue.main.async { done = true }
        while !done { RunLoop.main.run(until: Date().addingTimeInterval(0.002)) }
    }
}

// ---------- Microphone ----------

let mic = SpeechRecognition()
let session = AVAudioSession.sharedInstance()

func listen(_ options: [String: Any] = ["language": "tr-TR"]) -> CAPPluginCall {
    let call = CAPPluginCall(options)
    mic.start(call)
    settle()
    return call
}
func stop() {
    let call = CAPPluginCall()
    mic.stop(call)
    settle()
    check(call.answer == "ok", "stop is always answered")
}
func open(_ expected: Bool, line: Int = #line) {
    check(AVAudioInputNode.open == (expected ? 1 : 0), "microphone open: \(expected)", line: line)
    check(session.active == expected, "audio session held: \(expected)", line: line)
}
func post(_ name: Notification.Name, _ info: [String: Any] = [:]) {
    NotificationCenter.default.post(name: name, object: nil, userInfo: info)
    settle()
}
func interruption(_ type: AVAudioSession.InterruptionType) {
    post(AVAudioSession.interruptionNotification, [AVAudioSessionInterruptionTypeKey: type.rawValue])
}
var task: SFSpeechRecognitionTask { SFSpeechRecognizer.tasks.last! }

// Nothing opens without the app in front, both permissions, a language and an input.
UIApplication.shared.applicationState = .inactive
check(listen().answer == "Speech interrupted", "not while another app is in front")
UIApplication.shared.applicationState = .active
SFSpeechRecognizer.status = .denied
check(listen().answer == "Missing permission", "speech permission")
SFSpeechRecognizer.status = .authorized
session.recordPermission = .denied
check(listen().answer == "Missing permission", "microphone permission")
session.recordPermission = .granted
check(listen(["language": "xx"]).answer == "Language not supported", "language")
session.busy = true
check(listen().answer == "Microphone is already in use.", "busy microphone")
session.busy = false
session.isInputAvailable = false
check(listen().answer == "audio-capture", "no input")
session.isInputAvailable = true
for bad in [AVAudioFormat(sampleRate: 0), AVAudioFormat(sampleRate: .nan), AVAudioFormat(channelCount: 0)] {
    AVAudioInputNode.hardware = bad
    check(listen().answer == "audio-capture", "empty input format")
    AVAudioInputNode.hardware = AVAudioFormat()
    AVAudioInputNode.format = bad
    check(listen().answer == "audio-capture", "empty tap format")
    AVAudioInputNode.format = AVAudioFormat()
}
check(SFSpeechRecognizer.tasks.isEmpty, "none of these reached the recognizer")
AVAudioEngine.fails = true
check(listen().answer == "audio-capture", "engine failure")
AVAudioEngine.fails = false
open(false)

// A normal attempt: stopped, then the last words arrive.
mic.events = []
let normal = listen(["language": "tr-TR", "maxResults": 1])
open(true)
check(task.request.sounds == 1, "sound reaches the recognizer")
check(listen().answer == "Ongoing speech recognition", "one attempt at a time")
task.reply(SFSpeechRecognitionResult(isFinal: false), nil)
settle()
check(normal.answer == nil, "only final words count")
stop()
stop()
open(false)
check(normal.answer == nil && !task.cancelled, "still waiting for the last words")
task.reply(SFSpeechRecognitionResult(), nil)
task.reply(nil, Unavailable())
settle()
check(normal.data["matches"] as? [String] == ["merhaba"], "the words, at most maxResults")
check(mic.events == ["started", "stopped"], "one start and one stop reported")

// An attempt with no answer must not touch the next one.
let unanswered = listen()
let old = task
let kept = MainActor.assumeIsolated { mic.capture } // still in memory when its late answer comes
stop()
let next = listen()
check(unanswered.answer == "Speech interrupted" && old.cancelled, "the old attempt is over")
old.reply(SFSpeechRecognitionResult(), nil)
settle()
open(true)
check(kept != nil && next.answer == nil, "a late answer is not the next attempt's")

// The end of an earlier interruption is not a new one.
interruption(.ended)
open(true)
check(next.answer == nil, "an ended interruption leaves the attempt alone")
interruption(.began)
open(false)
check(next.answer == "Speech interrupted", "a phone call ends it")
interruption(.began)

for name in [UIApplication.willResignActiveNotification, UIApplication.didEnterBackgroundNotification] {
    let call = listen()
    open(true)
    post(name)
    open(false)
    check(call.answer == "Speech interrupted", "leaving the app ends it")
}

let failed = listen()
task.reply(nil, Unavailable())
settle()
check(failed.answer == "Retry" && failed.code == "kAFAssistantErrorDomain 203", "the recognizer's own error and its code")
open(false)

let silent = listen()
stop()
let limit = Date().addingTimeInterval(6)
while silent.answer == nil && Date() < limit { RunLoop.main.run(until: Date().addingTimeInterval(0.02)) }
check(silent.answer == "No speech", "silence is answered after two seconds")
open(false)

let granted = CAPPluginCall()
mic.requestPermissions(granted)
check(granted.data["speechRecognition"] as? String == "granted", "both permissions")
session.recordPermission = .denied
let refused = CAPPluginCall()
mic.requestPermissions(refused)
check(refused.data["speechRecognition"] as? String == "denied", "microphone refused")

// ---------- Voice ----------

let voice = TextToSpeechPlugin()
func say(_ text: String, _ options: [String: Any] = [:]) -> CAPPluginCall {
    let call = CAPPluginCall(["text": text, "lang": "tr-TR", "rate": Float(1)].merging(options) { $1 })
    voice.speak(call)
    settle()
    return call
}
func hush() {
    let call = CAPPluginCall()
    voice.stop(call)
    settle()
    check(call.answer == "ok", "stop is always answered")
}

hush() // the first screen stops any old speech before anything was read
check(AVSpeechSynthesizer.made.isEmpty, "no engine before the first word")
check(say("x", ["lang": "xx"]).answer == "This language is not supported.", "language")
UIApplication.shared.applicationState = .inactive
check(say("x").answer == "Speech interrupted", "answered, not held until the app returns")
UIApplication.shared.applicationState = .active

let one = say("bir", ["voice": 1])
var held = AVSpeechSynthesizer.made[0].engine
var engine: AVSpeechSynthesizer { held! }
check(engine.reading?.voice?.language == "ar-EG" && engine.reading?.rate == 0.5, "voice and speed")
engine.losesCancel = true
let first = engine.reading!
let two = say("iki", ["voice": 9])
check(engine.reading?.voice?.language == "tr-TR", "an unknown voice falls back to the language")
check(one.answer == "ok" && two.answer == nil, "a replaced text is answered even if iOS says nothing")
voice.speechSynthesizer(engine, didCancel: first)
settle()
check(two.answer == nil, "a late report does not answer for the next text")
engine.losesCancel = false
let second = engine.reading!
engine.reading = nil
DispatchQueue.global().async { voice.speechSynthesizer(engine, didFinish: second) }
let wait = Date().addingTimeInterval(3)
while two.answer == nil && Date() < wait { settle() }
check(two.answer == "ok", "finished")
voice.speechSynthesizer(engine, didFinish: second)
let three = say("üç")
hush()
hush()
check(three.answer == "ok" && engine.reading == nil, "stopped")
check(AVSpeechSynthesizer.made.count == 1, "one engine throughout")

// An engine that has spoken would close the next microphone.
held = nil
check(AVSpeechSynthesizer.closesMicrophone, "an ordinary stop keeps the engine")
func release() {
    let call = CAPPluginCall(["release": true])
    voice.stop(call)
    settle()
    check(call.answer == "ok", "release is answered")
}
release()
release()
check(!AVSpeechSynthesizer.closesMicrophone, "released before the microphone opens")
let four = say("dört")
check(AVSpeechSynthesizer.made.count == 2 && four.answer == nil, "a word straight after gets a new engine")
release()
check(four.answer == "ok" && !AVSpeechSynthesizer.closesMicrophone, "released while reading")

print("Replay passed")
