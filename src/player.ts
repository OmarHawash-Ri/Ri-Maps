import type { Track } from './engine'
import { getFile } from './library'

export interface PlayerState { index: number; playing: boolean }

/** Plays the traveller's own files in order, with lock-screen controls where supported. */
class Player {
  private audio = new Audio()
  private queue: Track[] = []
  private url = ''
  private listeners = new Set<() => void>()
  private state: PlayerState = { index: -1, playing: false }

  constructor() {
    this.audio.onended = () => void this.go(this.state.index + 1)
    this.audio.onplay = () => this.set({ playing: true })
    this.audio.onpause = () => this.set({ playing: false })
    const media = navigator.mediaSession
    media?.setActionHandler('play', () => void this.audio.play())
    media?.setActionHandler('pause', () => this.audio.pause())
    media?.setActionHandler('nexttrack', () => void this.go(this.state.index + 1))
    media?.setActionHandler('previoustrack', () => void this.go(this.state.index - 1))
  }

  snapshot = () => this.state
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  private set(next: Partial<PlayerState>) {
    this.state = { ...this.state, ...next }
    this.listeners.forEach((fn) => fn())
  }

  start(queue: Track[], index = 0) {
    this.lastSong = false
    this.queue = queue
    return this.go(index)
  }

  /** The same music under a new numbering, after a new route. Nothing stops playing. */
  renumber(queue: Track[], index: number) {
    this.queue = queue
    if (this.state.index >= 0) this.set({ index })
  }

  /** How long the song has left, in ms. Null when nothing is playing. */
  left = (): number | null => (this.state.index >= 0 && this.audio.duration ? (this.audio.duration - this.audio.currentTime) * 1000 : null)

  /** Arrived: the song may finish, but no other starts. */
  lastSong = false

  async go(index: number) {
    const track = this.queue[index]
    if (!track || (this.lastSong && index > this.state.index)) return this.stop()
    this.set({ index })
    const file = await getFile(track.id)
    if (this.queue[this.state.index] !== track) return // skipped again while loading
    if (!file) throw new Error(`“${track.title}” is no longer stored here. Add the file again.`)
    URL.revokeObjectURL(this.url)
    this.url = URL.createObjectURL(file)
    this.audio.src = this.url
    if (navigator.mediaSession) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title, artist: track.artist, album: 'Ri Maps',
        // Shown on the lock screen and in the car
        artwork: location.protocol === 'file:' ? [] : [{ src: `${import.meta.env.BASE_URL}icon-512.png`, sizes: '512x512', type: 'image/png' }],
      })
    }
    await this.audio.play()
  }

  toggle = () => (this.audio.paused ? void this.audio.play() : this.audio.pause())

  stop() {
    this.audio.pause()
    this.audio.removeAttribute('src')
    URL.revokeObjectURL(this.url)
    this.queue = []
    this.set({ index: -1, playing: false })
  }
}

export const player = new Player()
