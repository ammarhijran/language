import AVFoundation
import Capacitor
import Foundation
import UIKit

/// Reads one text at a time: a new one replaces what is being read. All state
/// is used on the main queue only.
@objc(TextToSpeechPlugin)
public class TextToSpeechPlugin: CAPPlugin, CAPBridgedPlugin, AVSpeechSynthesizerDelegate {
    public let identifier = "TextToSpeechPlugin"
    public let jsName = "TextToSpeech"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "speak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openInstall", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSupportedVoices", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isLanguageSupported", returnType: CAPPluginReturnPromise)
    ]
    private var synthesizer: AVSpeechSynthesizer?
    private var current: (utterance: AVSpeechUtterance, call: CAPPluginCall)?

    @objc public func speak(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "en-US"
        guard let standard = AVSpeechSynthesisVoice(language: lang) else {
            call.reject("This language is not supported.")
            return
        }
        let utterance = AVSpeechUtterance(string: call.getString("text") ?? "")
        utterance.rate = Self.nativeRate(call.getFloat("rate") ?? 1)
        // js/speech.js sends the voice's place in the list it was given.
        let voices = AVSpeechSynthesisVoice.speechVoices()
        let index = call.getInt("voice") ?? -1
        utterance.voice = voices.indices.contains(index) ? voices[index] : standard
        DispatchQueue.main.async {
            // iOS would hold the text and answer nobody until the app returns.
            guard UIApplication.shared.applicationState == .active else {
                call.reject("Speech interrupted")
                return
            }
            self.cancel()
            let engine = self.synthesizer ?? AVSpeechSynthesizer()
            if self.synthesizer == nil {
                engine.usesApplicationAudioSession = false
                engine.delegate = self
                self.synthesizer = engine
            }
            self.current = (utterance, call)
            engine.speak(utterance)
        }
    }

    @objc public func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.cancel()
            // About two seconds after its last word an engine deactivates its
            // audio, which closes any microphone opened meanwhile. Let it go
            // before one opens; the next word makes a new engine.
            if call.getBool("release") == true {
                self.synthesizer?.delegate = nil
                self.synthesizer = nil
            }
            call.resolve()
        }
    }

    // iOS can drop a text without reporting it, so it is answered here.
    private func cancel() {
        let cancelled = current
        current = nil
        synthesizer?.stopSpeaking(at: .immediate)
        cancelled?.call.resolve()
    }

    // A late report about an earlier text must not answer for this one.
    private func ended(_ utterance: AVSpeechUtterance) {
        DispatchQueue.main.async {
            guard let current = self.current, current.utterance === utterance else { return }
            self.current = nil
            current.call.resolve()
        }
    }

    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        ended(utterance)
    }

    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        ended(utterance)
    }

    // Closer to how fast the same setting sounds on Android.
    private static func nativeRate(_ rate: Float) -> Float {
        let normal = AVSpeechUtteranceDefaultSpeechRate
        return rate >= 1 ? 0.1 * rate + normal - 0.1 : rate * normal
    }

    @objc public func openInstall(_ call: CAPPluginCall) {
        call.resolve() // iOS has no link to the page where voices are added
    }

    @objc func getSupportedVoices(_ call: CAPPluginCall) {
        let voices: [[String: Any]] = AVSpeechSynthesisVoice.speechVoices().map {
            ["default": false, "lang": $0.language, "localService": true, "name": $0.name, "voiceURI": $0.identifier]
        }
        call.resolve(["voices": voices])
    }

    @objc func isLanguageSupported(_ call: CAPPluginCall) {
        call.resolve(["supported": AVSpeechSynthesisVoice(language: call.getString("lang") ?? "") != nil])
    }
}
