/** The playlists chosen for a trip, joined into one, and what can play them. */
import { mixTracks, type Track } from './engine'
import { serviceOf, unread } from './links'
import type { Music } from './MusicPicker'
import { native } from './platform'

/** On a website YouTube and SoundCloud play inside the page. Their players refuse the phone apps, which have no web address. */
const page = !native && typeof location !== 'undefined' && /^https?:$/.test(location.protocol)

export type Source = 'file' | 'youtube' | 'soundcloud'

/** What plays this song inside Ri Maps, if anything can. */
export function sourceOf(song: Track, web = page): Source | null {
  if (song.id.startsWith('file:')) return 'file'
  if (!web || song.away) return null
  if (song.url?.startsWith('https://www.youtube.com/watch?')) return 'youtube'
  return /^sc\d+$/.test(song.id) ? 'soundcloud' : null
}

/** Whether Ri Maps plays this music itself. Songs that only play on YouTube's own site are left out of the trip. */
export const playsHere = (music: Music | null, web = page): boolean =>
  !!music && music.tracks.some((t) => sourceOf(t, web)) && music.tracks.every((t) => t.away || sourceOf(t, web))

/** Several playlists as one. A song that is in two of them counts once. */
export function merge(parts: Music[]): Music | null {
  if (parts.length < 2) return parts[0] ?? null
  const [first] = parts
  const alike = parts.every((p) => p.kind === first.kind && p.service === first.service)
  return {
    kind: alike ? first.kind : 'mix', service: alike ? first.service : undefined,
    name: parts.length === 2 ? `${first.name} + ${parts[1].name}` : `${first.name} + ${parts.length - 1} more`,
    tracks: parts.map((p) => p.tracks).reduce(mixTracks), image: parts.find((p) => p.image)?.image,
  }
}

/** Why these can't play one after the other in the same trip, if they can't. */
export function clash(parts: Music[], connected: boolean, web = page): string | null {
  if (parts.length < 2) return null
  const closed = parts.find(unread)
  if (closed) return `“${closed.name}” can’t be mixed, because ${serviceOf(closed)} doesn’t share its songs. To use it, remove the others first`
  if (parts.every((p) => playsHere(p, web)) || parts.every((p) => p.kind === 'youtube') || (connected && parts.every((p) => p.kind === 'spotify'))) return null
  const odd = parts.find((p) => !playsHere(p, web)) ?? parts[0]
  return `“${odd.name}” can’t be mixed: ${serviceOf(odd)} songs only play in ${serviceOf(odd)}. ${web ? 'YouTube, SoundCloud and your own files mix freely' : 'On rimaps.app, YouTube, SoundCloud and your own files mix freely'}`
}

const same = (a: Music, b: Music) => (a.url || b.url ? a.url === b.url : a.kind === b.kind && a.name === b.name)

export interface Added { parts: Music[]; /** Worth telling the traveller. */ note: string }

/**
 * Adds a playlist to the trip. One that can't play with the only other one takes its place, as pasting always did;
 * a mix somebody has put together is never thrown away like that.
 */
export function add(parts: Music[], music: Music, connected: boolean, web = page): Added {
  const at = parts.findIndex((p) => same(p, music))
  if (at >= 0) {
    // Pasted again: songs already looked up stay.
    const fresh = unread(music) ? { ...music, tracks: parts[at].tracks } : music
    return { parts: parts.map((p, i) => (i === at ? fresh : p)), note: parts.length > 1 ? `“${music.name}” is already in the mix` : '' }
  }
  const next = [...parts, music]
  const why = clash(next, connected, web)
  if (!why) return { parts: next, note: parts.length ? `Added “${music.name}”. ${merge(next)!.tracks.length} songs together` : '' }
  if (parts.length > 1) throw new Error(why)
  return { parts: [music], note: `“${music.name}” replaced “${parts[0].name}”. They can’t play in the same trip` }
}
