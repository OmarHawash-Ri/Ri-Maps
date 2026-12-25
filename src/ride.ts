import type { Plan, Track } from './engine'

/**
 * The songs of a trip that is under way, as one line: those meant to last the trip, then a few spare for after a skip.
 * Songs already heard carry the time they really got, so the road can show where each one truly ended.
 */
const SPARE = 12

export function lineUp(songs: Track[], tracks: Track[]): Track[] {
  const used = new Set(songs.map((s) => s.id))
  const fresh = tracks.filter((t) => t.ms > 0 && !used.has(t.id))
  const from = fresh.length ? fresh : tracks.filter((t) => t.ms > 0)
  return [...songs, ...(from.length ? Array.from({ length: SPARE }, (_, i) => from[i % from.length]) : [])]
}

const whole = (t: Track): Track => (t.full ? { ...t, ms: t.full, full: undefined } : t)

/** Song `index` is starting now, `elapsed` ms into the trip: everything before it ends here. */
export function retime(line: Track[], index: number, elapsed: number): Track[] {
  let left = Math.max(0, elapsed)
  return line.map((song, i) => {
    if (i >= index) return whole(song)
    const ms = i === index - 1 ? left : Math.min(song.ms, left)
    left -= ms
    return ms === song.ms ? song : { ...song, ms, full: song.full ?? song.ms }
  })
}

/** A new route starts here, part way through song `index`, which has `left` ms to go. */
export function carryOn(line: Track[], index: number, left: number): Track[] {
  const [now, ...rest] = line.slice(Math.max(0, index))
  if (!now) return line
  return [{ ...now, ms: Math.max(1000, left), full: now.full ?? now.ms }, ...rest]
}

/** The part of the line that is heard before arriving. */
export function planOf(line: Track[], tripMs: number): Plan {
  const songs: Track[] = []
  let total = 0
  for (const song of line) {
    if (songs.length && total > tripMs - 15_000) break
    songs.push(song)
    total += song.ms
  }
  return { songs, tripMs, totalMs: total, repeats: false }
}

export const startOf = (songs: Track[], index: number): number => songs.slice(0, index).reduce((sum, s) => sum + s.ms, 0)
