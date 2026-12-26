/**
 * Real song lengths for playlists whose service keeps them to itself. The traveller copies the songs over there and
 * pastes them here: Spotify's app copies a link for each song, others copy names.
 */
import { AVERAGE_SONG_MS, type Track } from './engine'
import { hear } from './links'
import * as wolfSpotify from './wolfSpotify'

const MAX_SONGS = 500
/** Looking up names is slower, and Deezer allows 50 questions in 5 seconds. */
const MAX_NAMES = 200
const DEEZER_GAP_MS = 125
/** ReccoBeats takes this many songs at a time. */
const AT_ONCE = 40

/** `guessed`: songs nobody knew the length of. */
export interface Found { tracks: Track[]; guessed: number }

/** The Spotify songs in what was pasted, in order. */
export const songLinks = (text: string): string[] =>
  [...new Set([...text.matchAll(/(?:open\.spotify\.com\/(?:intl-[\w-]+\/)?track\/|spotify:track:)([A-Za-z0-9]{22})\b/g)].map((m) => m[1]))].slice(0, MAX_SONGS)

export interface Named { title: string; artist: string; ms?: number }

/** Lines like “Rihanna - Diamonds”, or a table with the length in one column. One line alone is a search, not a list. */
export function songNames(text: string): Named[] {
  if (/https?:\/\/|spotify:/.test(text)) return []
  const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*\d{1,3}[.)]\s+/, '').trim()).filter((l) => /\p{L}|\d{3}/u.test(l))
  if (lines.length < 2) return []
  return lines.slice(0, MAX_NAMES).map((line) => {
    const time = /(?:^|[\s\t(])(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)(?=$|[\s\t)])/.exec(line)
    const ms = time ? ((Number(time[1] ?? 0) * 60 + Number(time[2])) * 60 + Number(time[3])) * 1000 : undefined
    const cells = (time ? line.replace(time[0], '\t') : line).split('\t').map((c) => c.trim()).filter(Boolean)
    if (cells.length > 1) return { title: cells[0], artist: cells[1], ms }
    const [first = '', ...rest] = (cells[0] ?? '').split(/\s+[-–—]\s+/)
    return rest.length ? { title: rest.join(' - '), artist: first, ms } : { title: first, artist: '', ms }
  })
}

export async function spotifySongs(ids: string[]): Promise<Found> {
  type Row = { href: string; trackTitle: string; durationMs: number; artists?: { name: string }[] }
  const known = new Map<string, Row>()
  for (let i = 0; i < ids.length; i += AT_ONCE) {
    try {
      const res = await fetch(`https://api.reccobeats.com/v1/track?ids=${ids.slice(i, i + AT_ONCE).join(',')}`)
      if (!res.ok) break // busy: the rest are counted at an average song or looked up via wolfXspotify
      for (const row of ((await res.json()) as { content?: Row[] }).content ?? []) known.set(row.href.slice(-22), row)
    } catch {
      break
    }
  }
  const wolfTracks = new Map<string, Track>()
  const missing = ids.filter((id) => !known.get(id)?.durationMs)
  for (const id of missing.slice(0, 20)) {
    try {
      const track = await wolfSpotify.fetchTrack(id)
      if (track) wolfTracks.set(id, track)
    } catch {
      // ignore and fall back to average duration
    }
  }
  if (!known.size && !wolfTracks.size) throw new Error('The song lengths couldn’t be looked up right now. Try again in a minute')
  const tracks = ids.map((id, i): Track => {
    const wolf = wolfTracks.get(id)
    if (wolf) return wolf
    const row = known.get(id)
    return {
      id, uri: `spotify:track:${id}`, url: `https://open.spotify.com/track/${id}`,
      title: row?.trackTitle ?? `Song ${i + 1}`, artist: row?.artists?.[0]?.name ?? '', ms: row?.durationMs || AVERAGE_SONG_MS,
    }
  })
  return { tracks, guessed: ids.filter((id) => !known.get(id)?.durationMs && !wolfTracks.has(id)).length }
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export interface Hit { title?: string; title_short?: string; duration?: number; artist?: { name?: string }; album?: { cover_medium?: string } }

/** The first answer that really is the song asked for. */
export function bestHit(song: Named, hits: Hit[]): Hit | undefined {
  const asked = ` ${plain(`${song.artist} ${song.title}`)} `
  const has = (words?: string) => !!plain(words ?? '') && asked.includes(` ${plain(words!)} `)
  return hits.find((h) => h.duration && has(h.title_short ?? h.title) && (!song.artist || has(h.artist?.name))) ?? hits.find((h) => h.duration && has(h.title_short ?? h.title))
}

/** Asks Deezer for each name. It answers only as a script, so that runs in a sealed frame, as in `links.ts`. */
export async function askNames(names: Named[]): Promise<Record<number, Hit[]>> {
  const asks = names.flatMap((n, i) => (n.ms ? [] : [{ i, q: `${n.artist} ${n.title}`.trim() }]))
  return asks.length
    ? hear<Record<number, Hit[]>>(
      (frame) => {
        frame.setAttribute('sandbox', 'allow-scripts')
        const list = JSON.stringify(asks).replace(/</g, '\\u003c')
        frame.srcdoc = `<script>const asks=${list},out={};let left=asks.length;const done=(i,d)=>{if(i in out)return;out[i]=d;if(!--left)parent.postMessage({out:JSON.parse(JSON.stringify(out))},'*')}
asks.forEach(({i,q},n)=>setTimeout(()=>{window['got'+i]=(d)=>done(i,(d&&d.data)||[]);const s=document.createElement('script');s.onerror=()=>done(i,[]);s.src='https://api.deezer.com/search?limit=5&output=jsonp&callback=got'+i+'&q='+encodeURIComponent(q);document.head.append(s)},n*${DEEZER_GAP_MS}))</script>`
      },
      (message) => (message && typeof message === 'object' && 'out' in message ? (message.out as Record<number, Hit[]>) : undefined),
      20_000 + asks.length * DEEZER_GAP_MS,
    )
    : {}
}

export async function namedSongs(names: Named[]): Promise<Found> {
  const answers = await askNames(names)
  let guessed = 0
  const tracks = names.map((n, i): Track => {
    const hit = n.ms ? undefined : bestHit(n, Array.isArray(answers[i]) ? answers[i] : [])
    const ms = n.ms ?? Number(hit?.duration ?? 0) * 1000
    if (!ms) guessed++
    const cover = hit?.album?.cover_medium
    return {
      id: `name:${i}:${plain(`${n.artist} ${n.title}`)}`, title: n.title, artist: n.artist || String(hit?.artist?.name ?? ''), ms: ms || AVERAGE_SONG_MS,
      image: typeof cover === 'string' && cover.startsWith('https://') ? cover : undefined,
    }
  })
  return { tracks, guessed }
}
