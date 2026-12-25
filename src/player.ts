import { DECKS, type Deck } from './decks'
import type { Track } from './engine'
import { sourceOf, type Source } from './mix'

export interface PlayerState { index: number; playing: boolean }

/** After this many songs in a row that won't play, something else is wrong. */
const MAX_REFUSED = 5

/** Plays the trip's songs in order: the traveller's own files, and on the website YouTube and SoundCloud. */
class Player {
  private decks: Partial<Record<Source, Deck>> = {}
  private deck: Deck | null = null
  private queue: Track[] = []
  private round = 0
  private refused = 0
  private listeners = new Set<() => void>()
  private state: PlayerState = { index: -1, playing: false }
  /** Told when a song is passed over, or the music has to stop. */
  onTrouble: (text: string) => void = () => {}

  constructor() {
    const media = navigator.mediaSession
    media?.setActionHandler('play', () => this.state.playing || this.toggle())
    media?.setActionHandler('pause', () => this.state.playing && this.toggle())
    media?.setActionHandler('nexttrack', () => this.next())
    media?.setActionHandler('previoustrack', () => void this.go(this.state.index - 1).catch(this.report))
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
  private report = (e: unknown) => this.onTrouble((e as Error).message)

  private deckFor(source: Source): Deck {
    const made: Deck = (this.decks[source] ??= DECKS[source]({
      // One that has been put aside may still have something to say.
      playing: (playing) => {
        if (this.deck !== made || this.state.index < 0) return
        if (playing) this.refused = 0
        this.set({ playing })
      },
      ended: () => this.deck === made && this.next(),
      refused: () => this.deck === made && this.passOver(),
    }))
    return made
  }

  private next = () => void this.go(this.state.index + 1).catch(this.report)

  private passOver() {
    const song = this.queue[this.state.index]
    if (!song) return
    if (++this.refused >= MAX_REFUSED) {
      this.stop()
      return this.onTrouble('These songs won’t play here. Try them in their own app or page')
    }
    this.onTrouble(`“${song.title}” can’t play here, so it was skipped`)
    this.next()
  }

  start(queue: Track[], index = 0) {
    this.lastSong = false
    this.refused = 0
    this.queue = queue
    return this.go(index)
  }

  /** The same music under a new numbering, after a new route. Nothing stops playing. */
  renumber(queue: Track[], index: number) {
    this.queue = queue
    if (this.state.index >= 0) this.set({ index })
  }

  /** How long the song has left, in ms. Null when nothing is playing. */
  left = (): number | null => (this.state.index >= 0 ? (this.deck?.left() ?? null) : null)

  /** Arrived: the song may finish, but no other starts. */
  lastSong = false

  async go(index: number) {
    const song = this.queue[index]
    const source = song && sourceOf(song)
    if (!source || (this.lastSong && index > this.state.index)) return this.stop()
    const round = ++this.round
    const deck = this.deckFor(source)
    if (this.deck && this.deck !== deck) this.deck.pause()
    this.deck = deck
    this.set({ index })
    await deck.play(song, () => round === this.round) // it may be skipped again while loading
  }

  toggle = () => this.deck?.toggle()

  stop() {
    this.round++
    Object.values(this.decks).forEach((deck) => deck.stop())
    this.deck = null
    this.queue = []
    this.set({ index: -1, playing: false })
  }
}

export const player = new Player()
