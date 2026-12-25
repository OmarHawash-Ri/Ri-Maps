import { Capacitor, registerPlugin } from '@capacitor/core'

/** The apps' own speech, which turns other music down while it talks. See VoicePlugin in iphone/ and android/. */
interface VoicePlugin {
  speak(options: { text: string; lang: string }): Promise<void>
  stop(): Promise<void>
}

const Voice = registerPlugin<VoicePlugin>('Voice')
const available = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Voice')
// The words are English, so a phone set to another language still gets an English voice.
const own = typeof navigator === 'undefined' ? '' : navigator.language
const lang = /^en-/i.test(own) ? own : 'en-GB'
const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null)
// Directions are a bonus: a device that cannot speak stays quiet, and the trip carries on.
const quietly = (work: () => void) => {
  try {
    work()
  } catch (e) {
    console.warn('Voice:', e)
  }
}
let woken = false

export function say(text: string): void {
  quietly(() => {
    if (available) return void Voice.speak({ text, lang }).catch((e) => console.warn('Voice:', e))
    const speech = synth()
    if (!speech) return
    speech.cancel()
    const words = new SpeechSynthesisUtterance(text)
    words.lang = lang
    // Some browsers write en_GB, and some ignore `lang` unless a voice is picked too.
    const voices = speech.getVoices()
    const tag = (v: SpeechSynthesisVoice) => v.lang.replace('_', '-')
    const voice = voices.find((v) => tag(v) === lang) ?? voices.find((v) => tag(v).startsWith('en-'))
    if (voice) words.voice = voice
    speech.speak(words)
  })
}

export function hush(): void {
  quietly(() => {
    if (available) return void Voice.stop().catch((e) => console.warn('Voice:', e))
    synth()?.cancel()
  })
}

/** Call from a tap: some browsers only allow speech that a touch has started once. */
export function wake(): void {
  quietly(() => {
    const speech = synth()
    if (available || woken || !speech) return
    woken = true
    speech.getVoices() // The list loads late; asking now has it ready for the first direction.
    const silent = new SpeechSynthesisUtterance(' ')
    silent.volume = 0
    speech.speak(silent)
  })
}
