/**
 * Each song's own cover. Some playlists come without them, and until version 1.5 such songs all wore the playlist's.
 * Spotify tells anyone the cover of a song by its link, Deezer finds it by name, and audio files carry their own.
 */
import type { Track } from './engine'
import { askNames, bestHit, type Named } from './lengths'
import { fileCover } from './library'
import type { Music } from './MusicPicker'

/** Shown as soon as this many are in, so a long playlist fills in as it goes. */
const AT_ONCE = 24
const TOGETHER = 4

const isSpotify = (t: Track) => !!t.uri?.startsWith('spotify:track:')
const isNamed = (t: Track) => t.id.startsWith('name:')
const isFile = (t: Track) => t.id.startsWith('file:')

/** The songs still without a cover of their own. One that was looked for and not found isn't asked again. */
export const coverless = (parts: Music[]): Track[] =>
  parts.flatMap((p) => p.tracks.filter((t) => !t.looked && (isSpotify(t) || isNamed(t) || isFile(t)) && (!t.image || t.image === p.image)))

/** Takes the playlist's cover off the songs that only borrowed it. They show their number until their own is found. */
export const unborrow = (parts: Music[]): Music[] => {
  const borrowed = new Set(coverless(parts).filter((t) => t.image))
  return borrowed.size ? parts.map((p) => ({ ...p, tracks: p.tracks.map((t) => (borrowed.has(t) ? { ...t, image: undefined } : t)) })) : parts
}

/** Song id to cover, or null when there is none. */
export type Covers = Map<string, string | null>

export const wear = (tracks: Track[], covers: Covers): Track[] =>
  tracks.some((t) => covers.has(t.id)) ? tracks.map((t) => (covers.has(t.id) ? { ...t, image: covers.get(t.id) ?? undefined, looked: true } : t)) : tracks

/** Null: it has none. Throws when Spotify wants to be left alone for a while. */
async function spotifyCover(song: Track, signal: AbortSignal): Promise<string | null> {
  const res = await fetch(`https://open.spotify.com/oembed?${new URLSearchParams({ url: `https://open.spotify.com/track/${song.uri!.slice(14)}` })}`, { signal })
  if (res.status === 404 || res.status === 400) return null
  if (!res.ok) throw new Error('Covers are not responding')
  const { thumbnail_url: cover } = (await res.json()) as { thumbnail_url?: unknown }
  return typeof cover === 'string' && /^https:\/\/[\w.-]+\.(scdn\.co|spotifycdn\.com)\//.test(cover) ? cover : null
}

/** Goes through the songs a few at a time, and hands over each batch as it comes in. */
export async function findCovers(songs: Track[], signal: AbortSignal, found: (covers: Covers) => void): Promise<void> {
  const once = [...new Map(songs.map((s) => [s.id, s])).values()]
  const each = async (list: Track[], ask: (song: Track) => Promise<string | null>) => {
    for (let i = 0; i < list.length && !signal.aborted; i += AT_ONCE) {
      const covers: Covers = new Map()
      const batch = list.slice(i, i + AT_ONCE)
      const again = new Set<Track>()
      let refused = false
      await Promise.all(Array.from({ length: TOGETHER }, async () => {
        for (let song = batch.shift(); song && !refused; song = batch.shift()) {
          try {
            covers.set(song.id, await ask(song))
          } catch {
            // One hiccup is asked again. More than that is a service that is busy, or no network: next time then.
            if (signal.aborted || again.has(song) || again.size >= 3) refused = true
            else {
              again.add(song)
              batch.push(song)
              await new Promise((r) => setTimeout(r, 700))
            }
          }
        }
      }))
      if (signal.aborted) return
      if (covers.size) found(covers)
      if (refused) return
    }
  }
  await each(once.filter(isFile), (s) => fileCover(s.id))
  await each(once.filter(isSpotify), (s) => spotifyCover(s, signal))
  const named = once.filter((s) => isNamed(s) && !isSpotify(s))
  for (let i = 0; i < named.length && !signal.aborted; i += AT_ONCE) {
    const batch = named.slice(i, i + AT_ONCE)
    const asks: Named[] = batch.map(({ title, artist }) => ({ title, artist }))
    try {
      const answers = await askNames(asks)
      if (signal.aborted) return
      found(new Map(batch.map((s, n) => [s.id, coverIn(bestHit(asks[n], Array.isArray(answers[n]) ? answers[n] : []))])))
    } catch {
      return
    }
  }
}

export const coverIn = (hit?: { album?: { cover_medium?: string } }): string | null => {
  const cover = hit?.album?.cover_medium
  return typeof cover === 'string' && cover.startsWith('https://') ? cover : null
}
