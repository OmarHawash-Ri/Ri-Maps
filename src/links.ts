import { AVERAGE_SONG_MS } from './engine'
import type { Music } from './MusicPicker'
import * as wolfSpotify from './wolfSpotify'
import * as youtube from './youtube'

/**
 * A pasted playlist, from anywhere. YouTube, SoundCloud, Deezer and Apple Music albums tell the songs and their lengths
 * to whoever has the link. Spotify and the others only say its name, so those trips are counted at an average song.
 */
export interface Link { service: string; url: string; id?: string; uri?: string; what: 'spotify' | 'youtube' | 'soundcloud' | 'deezer' | 'apple-album' | 'other' }

const OTHERS: [RegExp, string][] = [
  [/(^|\.)music\.apple\.com$/, 'Apple Music'], [/(^|\.)tidal\.com$/, 'TIDAL'], [/^music\.amazon\./, 'Amazon Music'], [/(^|\.)anghami\.com$/, 'Anghami'],
  [/(^|\.)qobuz\.com$/, 'Qobuz'], [/(^|\.)bandcamp\.com$/, 'Bandcamp'], [/(^|\.)audiomack\.com$/, 'Audiomack'], [/^music\.yandex\./, 'Yandex Music'], [/(^|\.)mixcloud\.com$/, 'Mixcloud'],
]
const is = (host: string, name: string) => host === name || host.endsWith(`.${name}`)

/** Finds the playlist in what was pasted, which may have words around it. */
export function playlistLink(text: string): Link | null {
  const uri = /spotify:(playlist|album):([A-Za-z0-9]{10,})/.exec(text)
  if (uri) return { what: 'spotify', service: 'Spotify', url: `https://open.spotify.com/${uri[1]}/${uri[2]}`, uri: uri[0] }
  let url: URL
  try {
    url = new URL(/https:\/\/\S+/.exec(text)?.[0] ?? '')
  } catch {
    return null
  }
  const { hostname: host, pathname: path } = url
  if (host === 'open.spotify.com') {
    const [, kind, id] = /^\/(?:intl-[\w-]+\/)?(playlist|album)\/([A-Za-z0-9]{10,})/.exec(path) ?? []
    return id ? { what: 'spotify', service: 'Spotify', url: `https://open.spotify.com/${kind}/${id}`, uri: `spotify:${kind}:${id}` } : null
  }
  if (is(host, 'youtube.com') || host === 'youtu.be') {
    const list = url.searchParams.get('list')
    if (!list || !/^[\w-]{10,}$/.test(list)) return null
    return { what: 'youtube', service: 'YouTube', url: `https://${host === 'music.youtube.com' ? 'music' : 'www'}.youtube.com/playlist?list=${list}` }
  }
  if (is(host, 'soundcloud.com')) return path.length > 1 ? { what: 'soundcloud', service: 'SoundCloud', url: `https://${host.replace(/^(m|www)\./, '')}${path}` } : null
  if (is(host, 'deezer.com')) {
    const [, kind, id] = /\/(playlist|album)\/(\d+)/.exec(path) ?? []
    if (id) return { what: 'deezer', service: 'Deezer', url: `https://www.deezer.com/${kind}/${id}`, id: `${kind}/${id}` }
  }
  if (host === 'music.apple.com') {
    const album = /\/album\/(?:[^/]+\/)?(\d+)/.exec(path)?.[1]
    if (album) return { what: 'apple-album', service: 'Apple Music', url: url.href, id: album }
  }
  const known = OTHERS.find(([hosts]) => hosts.test(host))
  return known && path.length > 1 ? { what: 'other', service: known[1], url: url.href } : null
}

/** Every playlist in what was pasted, so several can be added in one go. */
export function playlistLinks(text: string): string[] {
  const found = (text.match(/https:\/\/\S+|spotify:(?:playlist|album):\w+/g) ?? []).filter((word) => playlistLink(word))
  return [...new Set(found)]
}

/** “todays-hits” in the address, as a name. Numbers and codes aren't names. */
function nameIn(url: string): string {
  const word = new URL(url).pathname.split('/').reverse().find((p) => /[a-z]{3}/i.test(p) && !/^(pl\.|playlists?$|albums?$|sets$|browse$|share$)/.test(p) && !/\d{4}/.test(p) && !/^[0-9a-f-]{20,}$/i.test(p) && p.length > 3)
  const plain = word ? decodeURIComponent(word).replace(/[-_]+/g, ' ').trim() : ''
  return plain && plain.charAt(0).toUpperCase() + plain.slice(1)
}

const gone = (service: string) => new Error(`${service} couldn’t open that playlist. Check that it isn’t private`)

/** The playlist's name and cover, which these services tell anyone with the link. */
async function describe(link: Link): Promise<{ title?: string; thumbnail_url?: string; html?: string }> {
  const params = new URLSearchParams({ format: 'json', url: link.url.replace('music.youtube.com', 'www.youtube.com') })
  const at = { spotify: 'https://open.spotify.com/oembed', youtube: 'https://www.youtube.com/oembed', soundcloud: 'https://soundcloud.com/oembed' }[link.what as 'spotify']
  if (!at) return {}
  const res = await fetch(`${at}?${params}`)
  // YouTube refuses this for some public playlists, which still open fine. Only a 404 means there is no such playlist.
  if (!res.ok && link.what === 'youtube' && res.status !== 404) return {}
  if (!res.ok) throw gone(link.service)
  return res.json()
}

/**
 * Opens a page of another service out of sight and waits for what it posts back. It runs apart from the app, so it can't
 * see anything of the traveller's.
 */
export function hear<T>(set: (frame: HTMLIFrameElement) => void, read: (message: unknown, frame: HTMLIFrameElement, from: string) => T | undefined, wait = 20_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.style.cssText = 'position:fixed;left:-999px;width:300px;height:200px;visibility:hidden'
    const done = () => {
      clearTimeout(timer)
      removeEventListener('message', listen)
      frame.remove()
    }
    const listen = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow) return
      const found = read(e.data, frame, e.origin)
      if (found === undefined) return
      done()
      resolve(found)
    }
    const timer = setTimeout(() => { done(); reject(new Error('That took too long. Check your connection and try again')) }, wait)
    addEventListener('message', listen)
    set(frame)
    document.body.append(frame)
  })
}

export const parse = (text: string) => {
  try {
    return JSON.parse(text) ?? {}
  } catch {
    return {}
  }
}

interface Sound { id: number; title?: string; duration?: number; artwork_url?: string; permalink_url?: string; user?: { username?: string } }
/** SoundCloud's own player lists what is in a set. Songs far down a long set come without a length. */
async function soundcloud(link: Link): Promise<Music> {
  const about = await describe(link)
  const src = /src="([^"]+)"/.exec(about.html ?? '')?.[1]?.replace(/&amp;/g, '&')
  if (!src?.startsWith('https://w.soundcloud.com/player/')) throw gone('SoundCloud')
  const ask = (frame: HTMLIFrameElement, method: string, value: string | null = null) => frame.contentWindow?.postMessage(JSON.stringify({ method, value }), 'https://w.soundcloud.com')
  const sounds = await hear<Sound[]>(
    (frame) => {
      frame.src = src
      frame.onload = () => ask(frame, 'addEventListener', 'ready')
    },
    (message, frame, from) => {
      if (from !== 'https://w.soundcloud.com' || typeof message !== 'string') return
      const { method, value } = parse(message)
      if (method === 'ready') setTimeout(() => ask(frame, 'getSounds'), 400)
      if (method === 'getSounds') return value
    },
  )
  const [title] = (about.title ?? 'SoundCloud playlist').split(/ by (?=[^ ].*$)/)
  return {
    kind: 'link', service: 'SoundCloud', url: link.url, name: title, image: about.thumbnail_url,
    tracks: sounds.map((s, i) => ({ id: `sc${s.id}`, title: s.title ?? `Song ${i + 1}`, artist: s.user?.username ?? '', ms: s.duration || AVERAGE_SONG_MS, url: s.permalink_url, image: s.artwork_url?.replace('-large', '-t300x300') })),
  }
}

/** Deezer answers only as a script, so it is run inside a sealed frame that hands the words back. */
async function deezer(link: Link): Promise<Music> {
  type Song = { id: number; title: string; duration: number; link?: string; artist?: { name?: string }; album?: { cover_medium?: string } }
  const list = await hear<{ title?: string; picture_medium?: string; cover_medium?: string; error?: unknown; tracks?: { data: Song[] } }>(
    (frame) => {
      frame.setAttribute('sandbox', 'allow-scripts')
      frame.srcdoc = `<script>onerror=()=>parent.postMessage({error:1},'*');function got(d){parent.postMessage(JSON.parse(JSON.stringify(d)),'*')}</script><script src="https://api.deezer.com/${link.id}?output=jsonp&callback=got" onerror="parent.postMessage({error:1},'*')"></script>`
    },
    (message) => (message && typeof message === 'object' ? message : undefined),
  )
  if (list.error || !list.tracks) throw gone('Deezer')
  const image = list.picture_medium ?? list.cover_medium
  return {
    kind: 'link', service: 'Deezer', url: link.url, name: String(list.title ?? 'Deezer playlist'), image,
    tracks: list.tracks.data.map((s) => ({ id: `dz${s.id}`, title: String(s.title), artist: String(s.artist?.name ?? ''), ms: Number(s.duration) * 1000, url: `https://www.deezer.com/track/${Number(s.id)}`, image: s.album?.cover_medium })),
  }
}

async function appleAlbum(link: Link): Promise<Music> {
  const store = /music\.apple\.com\/([a-z]{2})\//.exec(link.url)?.[1] ?? 'us'
  const res = await fetch(`https://itunes.apple.com/lookup?${new URLSearchParams({ id: link.id!, entity: 'song', limit: '200', country: store })}`)
  if (!res.ok) throw gone('Apple Music')
  type Row = { wrapperType: string; collectionName: string; artworkUrl100?: string; trackId: number; trackName: string; artistName: string; trackTimeMillis?: number; trackViewUrl?: string }
  const { results }: { results: Row[] } = await res.json()
  const songs = results.filter((r) => r.wrapperType === 'track' && r.trackTimeMillis)
  if (!songs.length) throw gone('Apple Music')
  const image = songs[0].artworkUrl100?.replace('100x100', '300x300')
  return {
    kind: 'link', service: 'Apple Music', url: link.url, name: songs[0].collectionName, image,
    tracks: songs.map((s) => ({ id: `am${s.trackId}`, title: s.trackName, artist: s.artistName, ms: s.trackTimeMillis!, url: s.trackViewUrl, image })),
  }
}

/** Turns a pasted link into music for the trip. */
export async function readLink(text: string): Promise<Music> {
  const link = playlistLink(text)
  if (!link) {
    if (/spotify\.link|link\.deezer|deezer\.page/.test(text)) throw new Error('That is a short link. Open it once, then copy the full address')
    throw new Error('That isn’t a playlist link. Open the playlist, tap Share, then Copy link')
  }
  if (link.what === 'soundcloud') return soundcloud(link)
  if (link.what === 'deezer') return deezer(link)
  if (link.what === 'apple-album') return appleAlbum(link)
  if (link.what === 'youtube' && youtube.canRead) {
    const list = youtube.listIdOf(link.url)
    const [tracks, { name = 'YouTube playlist', image }] = await Promise.all([youtube.playlistTracks(list), youtube.playlistAbout(list)])
    if (!tracks.length) throw new Error(`“${name}” has no songs that can be played`)
    return { kind: 'youtube', name, tracks, url: link.url, image: image ?? tracks[0].image }
  }
  if (link.what === 'spotify') {
    const target = wolfSpotify.extractSpotifyTarget(link.uri ?? link.url)
    if (target && (target.kind === 'playlist' || target.kind === 'album')) {
      try {
        const collection = target.kind === 'album'
          ? await wolfSpotify.fetchAlbum(target.id)
          : await wolfSpotify.fetchPlaylist(target.id)
        if (collection.tracks.length > 0) {
          return { kind: 'spotify', name: collection.name, tracks: collection.tracks, url: link.url, uri: link.uri, image: collection.image }
        }
      } catch (err) {
        if (err instanceof wolfSpotify.WolfSpotifyError && err.kind === 'not_found') throw gone(link.service)
      }
    }
  }
  const about = await describe(link)
  const name = about.title || nameIn(link.url) || `${link.service} playlist`
  if (link.what === 'youtube') return { kind: 'youtube', name, tracks: [], url: link.url, image: about.thumbnail_url }
  if (link.what === 'spotify') return { kind: 'spotify', name, tracks: [], url: link.url, uri: link.uri, image: about.thumbnail_url }
  return { kind: 'link', service: link.service, name, tracks: [], url: link.url }
}

export const serviceOf = (music: { kind: string; service?: string }) =>
  music.service ?? ({ youtube: 'YouTube', files: 'Your files', mix: 'Several places' }[music.kind] ?? 'Spotify')

/** Chosen music whose songs the app can't see. */
export const unread = (music: { tracks: unknown[] } | null) => !!music && !music.tracks.length
