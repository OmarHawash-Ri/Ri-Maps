import AVFoundation
import Capacitor

/// Spoken directions for `src/voice.ts`. Other apps' music turns down while it talks, and comes back after.
final class VoicePlugin: CAPPlugin, CAPBridgedPlugin, AVSpeechSynthesizerDelegate {
    let identifier = "VoicePlugin"
    let jsName = "Voice"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "speak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
    ]

    // Kept for as long as the plugin: a synthesizer that is let go stops mid-word.
    // Only touched on the main thread, which the compiler cannot see.
    nonisolated(unsafe) private let synth = AVSpeechSynthesizer()
    // The newest thing said, so that the end of a replaced one does not turn the music back up.
    private var current: AVSpeechUtterance?

    override func load() {
        synth.delegate = self
    }

    @objc func speak(_ call: CAPPluginCall) {
        guard let text = call.getString("text"), !text.isEmpty else { return call.resolve() }
        let lang = call.getString("lang") ?? "en-GB"
        DispatchQueue.main.async {
            let words = AVSpeechUtterance(string: text)
            words.voice = Self.voice(lang)
            self.current = words
            self.synth.stopSpeaking(at: .immediate)
            let session = AVAudioSession.sharedInstance()
            try? session.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
            try? session.setActive(true)
            self.synth.speak(words)
            call.resolve()
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.synth.stopSpeaking(at: .immediate)
            call.resolve()
        }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        done(utterance)
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        done(utterance)
    }

    private func done(_ utterance: AVSpeechUtterance) {
        DispatchQueue.main.async {
            guard utterance === self.current else { return }
            self.current = nil
            let session = AVAudioSession.sharedInstance()
            do {
                try session.setActive(false, options: .notifyOthersOnDeactivation)
                // Back to how the app starts, for the traveller's own songs.
                try? session.setCategory(.playback, mode: .default)
            } catch {
                // Still busy with other sound. Mixing ends the duck without cutting anyone off.
                try? session.setCategory(.playback, mode: .default, options: .mixWithOthers)
            }
        }
    }

    /// The best voice on the phone for the language; an enhanced or premium one if the traveller has downloaded it.
    private static func voice(_ lang: String) -> AVSpeechSynthesisVoice? {
        let all = AVSpeechSynthesisVoice.speechVoices().filter { !$0.voiceTraits.contains(.isNoveltyVoice) }
        let exact = all.filter { $0.language == lang }
        let tag = exact.isEmpty ? "en-GB" : lang
        let standard = AVSpeechSynthesisVoice(language: tag)
        let best = all.filter { $0.language == tag }.max { $0.quality.rawValue < $1.quality.rawValue }
        // Among equals the system's own choice wins: the rest include some very robotic ones.
        guard let best, best.quality.rawValue > (standard?.quality.rawValue ?? 0) else { return standard }
        return best
    }
}
