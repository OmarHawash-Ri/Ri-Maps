export interface Track {
  id: string
  title: string
  artist: string
  ms: number
  /** Its real length, when it was cut short on the way and `ms` is what was heard. */
  full?: number
  uri?: string
  url?: string
  /** Its cover, when the service has one. */
  image?: string
  /** Its cover was looked for, whether there was one or not. */
  looked?: boolean
  /** Its owner lets only YouTube's own site play it. */
  away?: boolean
  /** Known only for audio files with tags. Spotify doesn't share genres. */
  genre?: string
}

export type FillMode = 'fit' | 'order'

export interface Plan {
  songs: Track[]
  tripMs: number
  totalMs: number
  /** The music source is shorter than the trip, so songs come round again. */
  repeats: boolean
}

/** Used only until the traveller picks real music. */
export const AVERAGE_SONG_MS = 210_000
const TAIL_MS = 15 * 60_000
const MAX_TAIL_SONGS = 200

export const estimateSongs = (tripMs: number) => Math.max(1, Math.round(tripMs / AVERAGE_SONG_MS))

export function seededRandom(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Subset of `tracks` whose length is closest to targetMs (to the second). Ties run long. */
function closestSubset(tracks: Track[], targetMs: number): Track[] {
  const target = Math.round(targetMs / 1000)
  const lengths = tracks.map((t) => Math.max(1, Math.round(t.ms / 1000)))
  const cap = target + Math.max(0, ...lengths)
  const cameFrom = new Int32Array(cap + 1).fill(-1)
  let highest = 0
  for (let i = 0; i < tracks.length; i++) {
    const len = lengths[i]
    for (let s = Math.min(cap, highest + len); s >= len; s--) {
      if (cameFrom[s] === -1 && (s === len || cameFrom[s - len] !== -1)) {
        cameFrom[s] = i
        if (s > highest) highest = s
      }
    }
  }
  let best = 0
  for (let s = 1; s <= cap; s++) {
    if (cameFrom[s] !== -1 && Math.abs(s - target) <= Math.abs(best - target)) best = s
  }
  const picked: Track[] = []
  for (let s = best; s > 0; s -= lengths[cameFrom[s]]) picked.push(tracks[cameFrom[s]])
  return picked
}

export function planTrip(source: Track[], tripMs: number, mode: FillMode, seed = 1): Plan {
  const tracks = source.filter((t) => t.ms > 0)
  const songs: Track[] = []
  if (!tracks.length || tripMs <= 0) return { songs, tripMs, totalMs: 0, repeats: false }

  const sourceMs = tracks.reduce((sum, t) => sum + t.ms, 0)
  const repeats = sourceMs < tripMs
  let total = 0
  const take = (t: Track) => {
    songs.push(t)
    total += t.ms
  }

  if (mode === 'order') {
    for (let i = 0; total < tripMs; i++) take(tracks[i % tracks.length])
  } else {
    const random = seededRandom(seed)
    while (tripMs - total >= sourceMs) shuffled(tracks, random).forEach(take)
    // Random songs for most of the way, then an exact fit for the last stretch.
    const pool = shuffled(tracks, random)
    while (pool.length && tripMs - total - pool[0].ms > TAIL_MS) take(pool.shift()!)
    if (tripMs > total) closestSubset(pool.slice(0, MAX_TAIL_SONGS), tripMs - total).forEach(take)
    if (!songs.length) take(tracks.reduce((a, b) => (b.ms < a.ms ? b : a)))
  }
  return { songs, tripMs, totalMs: total, repeats }
}

/** Index of the song playing `elapsedMs` into the trip. */
export function songAt(plan: Plan, elapsedMs: number): number {
  let end = 0
  for (let i = 0; i < plan.songs.length; i++) {
    end += plan.songs[i].ms
    if (elapsedMs < end) return i
  }
  return plan.songs.length - 1
}

/** Songs still to hear, counting the current one. */
export function songsLeft(plan: Plan | null, tripMs: number, remainingMs: number): number {
  if (remainingMs <= 0) return 0
  if (!plan?.songs.length) return estimateSongs(remainingMs)
  return plan.songs.length - songAt(plan, Math.max(0, tripMs - remainingMs))
}

export function arrivalNote(plan: Plan): string {
  const gap = plan.tripMs - plan.totalMs
  if (Math.abs(gap) < 15_000) return 'The last song ends as you arrive'
  if (gap > 0) return `The music ends ${clock(gap)} before you arrive`
  const last = plan.songs[plan.songs.length - 1]
  return `You arrive ${clock(last.ms + gap)} into “${last.title}”`
}

export function clock(ms: number): string {
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function duration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000))
  if (min < 60) return `${min} min`
  if (min < 48 * 60) return `${Math.floor(min / 60)} h ${min % 60} min`
  const hours = Math.round(min / 60)
  if (hours >= 7 * 24) return `${Math.round(hours / 24)} days`
  return `${Math.floor(hours / 24)} days${hours % 24 ? ` ${hours % 24} h` : ''}`
}

export const BREAK_EVERY_MS = 2 * 60 * 60_000

/** Indexes of songs to take a break after, about every two hours, never right before arriving. */
export function breaksAfter(plan: Plan): number[] {
  const out: number[] = []
  let end = 0
  let last = 0
  plan.songs.forEach((song, i) => {
    end += song.ms
    if (end - last >= BREAK_EVERY_MS - song.ms / 2 && plan.tripMs - end > 30 * 60_000) {
      out.push(i)
      last = end
    }
  })
  return out
}

export function milestone(done: number): string {
  if (done >= 0.9) return 'Last stretch'
  if (done >= 0.5) return 'Over halfway'
  if (done >= 0.25) return 'A quarter down'
  return 'Road trip'
}

export function mixTracks(a: Track[], b: Track[]): Track[] {
  const seen = new Set(a.map((t) => t.id))
  return [...a, ...b.filter((t) => !seen.has(t.id))]
}
