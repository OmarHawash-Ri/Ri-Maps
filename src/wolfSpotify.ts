import { AVERAGE_SONG_MS, type Track } from './engine'

const BASE_URL = 'https://spotify.xwolf.space/api'
const DEFAULT_TOKEN_TTL_MS = 6 * 60_000

export type WolfErrorKind = 'invalid' | 'not_found' | 'rate_limit' | 'unavailable'

export class WolfSpotifyError extends Error {
  readonly kind: WolfErrorKind
  readonly status?: number

  constructor(message: string, kind: WolfErrorKind, status?: number) {
    super(message)
    this.name = 'WolfSpotifyError'
    this.kind = kind
    this.status = status
  }
}

export interface SpotifyTarget {
  kind: 'playlist' | 'album' | 'track'
  id: string
  url: string
  uri: string
}

export interface WolfCollection {
  id: string
  kind: 'playlist' | 'album'
  name: string
  description?: string
  owner?: string
  image?: string
  url: string
  uri: string
  totalTracks: number
  totalMs: number
  tracks: Track[]
}

export interface WolfSearchPlaylist {
  id: string
  name: string
  count: number | null
  image?: string
  owner?: string
  theirs: true
}

interface RawTrack {
  id?: string
  title?: string
  name?: string
  artist?: string
  artists?: { name?: string }[]
  duration_ms?: number
  url?: string
  preview_url?: string
  thumbnail?: string
  image?: string
}

interface RawPlaylistResponse {
  success?: boolean
  error?: string
  message?: string
  playlist?: {
    id?: string
    name?: string
    description?: string
    owner?: string
    total_tracks?: number
    thumbnail?: string
    images?: { url?: string }[]
    url?: string
    tracks?: RawTrack[]
  }
}

interface RawAlbumResponse {
  success?: boolean
  error?: string
  message?: string
  album?: {
    id?: string
    name?: string
    artist?: string
    total_tracks?: number
    thumbnail?: string
    images?: { url?: string }[]
    url?: string
    tracks?: RawTrack[]
  }
}

interface RawTrackResponse {
  success?: boolean
  error?: string
  message?: string
  track?: RawTrack
}

interface RawSearchResponse {
  success?: boolean
  error?: string
  results?: {
    id?: string
    name?: string
    thumbnail?: string
    owner?: string
  }[]
}

interface RawTokenResponse {
  success?: boolean
  accessToken?: string
  access_token?: string
  token?: string
  expiresIn?: number
  expires_in?: number
  expiresAt?: number
}

let cachedToken: { value: string; expiresAt: number } | null = null

/** Extracts a Spotify playlist, album, or track ID from a share URL or URI. */
export function extractSpotifyTarget(input: string): SpotifyTarget | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const uriMatch = /spotify:(playlist|album|track):([A-Za-z0-9]{10,})/.exec(trimmed)
  if (uriMatch) {
    const kind = uriMatch[1] as SpotifyTarget['kind']
    const id = uriMatch[2]
    return { kind, id, url: `https://open.spotify.com/${kind}/${id}`, uri: `spotify:${kind}:${id}` }
  }

  let parsed: URL
  try {
    parsed = new URL(/https:\/\/\S+/.exec(trimmed)?.[0] ?? '')
  } catch {
    return null
  }

  if (parsed.hostname !== 'open.spotify.com') return null
  const match = /^\/(?:intl-[\w-]+\/)?(playlist|album|track)\/([A-Za-z0-9]{10,})/.exec(parsed.pathname)
  if (!match) return null

  const kind = match[1] as SpotifyTarget['kind']
  const id = match[2]
  return { kind, id, url: `https://open.spotify.com/${kind}/${id}`, uri: `spotify:${kind}:${id}` }
}

async function requestJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE_URL}${path}`, { signal })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new WolfSpotifyError('Could not reach wolfXspotify. Check your connection and try again.', 'unavailable')
  }

  if (res.status === 404) {
    throw new WolfSpotifyError('Spotify couldn’t open that playlist. Check that it isn’t private.', 'not_found', 404)
  }
  if (res.status === 429) {
    throw new WolfSpotifyError('wolfXspotify is rate-limited right now. Try again in a moment.', 'rate_limit', 429)
  }
  if (!res.ok) {
    throw new WolfSpotifyError(`wolfXspotify returned an error (${res.status}).`, 'unavailable', res.status)
  }

  let data: T & { success?: boolean; error?: string; message?: string }
  try {
    data = (await res.json()) as T & { success?: boolean; error?: string; message?: string }
  } catch {
    throw new WolfSpotifyError('wolfXspotify returned an unreadable response.', 'unavailable', res.status)
  }

  if (data && data.success === false) {
    const msg = data.error || data.message || 'Spotify request failed.'
    const kind: WolfErrorKind = /not found|private|invalid/i.test(msg) ? 'not_found' : 'unavailable'
    throw new WolfSpotifyError(msg, kind)
  }

  return data
}

function mapTrack(raw: RawTrack, index: number, fallbackImage?: string): Track | null {
  const id = raw.id?.trim()
  if (!id) return null
  const title = (raw.title ?? raw.name ?? '').trim() || `Song ${index + 1}`
  const artist = (raw.artist ?? raw.artists?.map((a) => a.name).filter(Boolean).join(', ') ?? '').trim()
  const ms = typeof raw.duration_ms === 'number' && raw.duration_ms > 0 ? Math.round(raw.duration_ms) : AVERAGE_SONG_MS
  const image = raw.thumbnail ?? raw.image ?? fallbackImage

  return {
    id,
    title,
    artist,
    ms,
    uri: `spotify:track:${id}`,
    url: raw.url || `https://open.spotify.com/track/${id}`,
    ...(image ? { image } : {}),
  }
}

export const sumTracksMs = (tracks: Pick<Track, 'ms'>[]): number =>
  tracks.reduce((total, track) => total + (track.ms > 0 ? track.ms : 0), 0)

/** Fetches an anonymous web-player token from wolfXspotify, caching until near expiry. */
export async function getAnonymousToken(forceRefresh = false, signal?: AbortSignal): Promise<string> {
  if (!forceRefresh && cachedToken && Date.now() < cachedToken.expiresAt - 30_000) {
    return cachedToken.value
  }
  const data = await requestJson<RawTokenResponse>('/token', signal)
  const value = data.accessToken ?? data.access_token ?? data.token
  if (!value) throw new WolfSpotifyError('wolfXspotify did not return an access token.', 'unavailable')

  const ttlMs = typeof data.expiresIn === 'number'
    ? data.expiresIn * 1000
    : typeof data.expires_in === 'number'
      ? data.expires_in * 1000
      : DEFAULT_TOKEN_TTL_MS
  const expiresAt = typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + ttlMs
  cachedToken = { value, expiresAt }
  return value
}

export function clearCachedToken() {
  cachedToken = null
}

/** Checks whether the wolfXspotify service is reachable. */
export async function checkHealth(signal?: AbortSignal): Promise<boolean> {
  try {
    await requestJson<{ success?: boolean }>('/health', signal)
    return true
  } catch {
    return false
  }
}

/** Fetches playlist metadata and full track list (with durations) via wolfXspotify. */
export async function fetchPlaylist(id: string, signal?: AbortSignal): Promise<WolfCollection> {
  const cleanId = id.trim()
  if (!/^[A-Za-z0-9]{10,}$/.test(cleanId)) {
    throw new WolfSpotifyError('That isn’t a valid Spotify playlist ID.', 'invalid')
  }

  const data = await requestJson<RawPlaylistResponse>(`/playlist/${encodeURIComponent(cleanId)}`, signal)
  const pl = data.playlist
  if (!pl) throw new WolfSpotifyError('Spotify playlist data was empty.', 'not_found')

  const image = pl.thumbnail ?? pl.images?.[0]?.url
  const tracks = (pl.tracks ?? []).map((t, i) => mapTrack(t, i, image)).filter((t): t is Track => t !== null)

  return {
    id: pl.id || cleanId,
    kind: 'playlist',
    name: pl.name?.trim() || 'Spotify playlist',
    description: pl.description,
    owner: pl.owner,
    image,
    url: pl.url || `https://open.spotify.com/playlist/${cleanId}`,
    uri: `spotify:playlist:${cleanId}`,
    totalTracks: pl.total_tracks ?? tracks.length,
    totalMs: sumTracksMs(tracks),
    tracks,
  }
}

/** Fetches album metadata and full track list (with durations) via wolfXspotify. */
export async function fetchAlbum(id: string, signal?: AbortSignal): Promise<WolfCollection> {
  const cleanId = id.trim()
  if (!/^[A-Za-z0-9]{10,}$/.test(cleanId)) {
    throw new WolfSpotifyError('That isn’t a valid Spotify album ID.', 'invalid')
  }

  const data = await requestJson<RawAlbumResponse>(`/album/${encodeURIComponent(cleanId)}`, signal)
  const album = data.album
  if (!album) throw new WolfSpotifyError('Spotify album data was empty.', 'not_found')

  const image = album.thumbnail ?? album.images?.[0]?.url
  const tracks = (album.tracks ?? []).map((t, i) => mapTrack(t, i, image)).filter((t): t is Track => t !== null)

  return {
    id: album.id || cleanId,
    kind: 'album',
    name: album.name?.trim() || 'Spotify album',
    owner: album.artist,
    image,
    url: album.url || `https://open.spotify.com/album/${cleanId}`,
    uri: `spotify:album:${cleanId}`,
    totalTracks: album.total_tracks ?? tracks.length,
    totalMs: sumTracksMs(tracks),
    tracks,
  }
}

/** Fetches a single Spotify track's metadata and duration via wolfXspotify. */
export async function fetchTrack(id: string, signal?: AbortSignal): Promise<Track | null> {
  const cleanId = id.trim()
  if (!/^[A-Za-z0-9]{10,}$/.test(cleanId)) return null
  const data = await requestJson<RawTrackResponse>(`/track/${encodeURIComponent(cleanId)}`, signal)
  if (!data.track) return null
  return mapTrack(data.track, 0)
}

/** Searches public Spotify playlists without requiring visitor OAuth. */
export async function searchPlaylists(query: string, limit = 10, signal?: AbortSignal): Promise<WolfSearchPlaylist[]> {
  const q = query.trim()
  if (!q) return []
  const params = new URLSearchParams({ q, type: 'playlist', limit: String(limit) })
  const data = await requestJson<RawSearchResponse>(`/search?${params}`, signal)
  return (data.results ?? [])
    .filter((r): r is { id: string; name: string; thumbnail?: string; owner?: string } => !!r?.id && !!r?.name)
    .map((r) => ({
      id: r.id,
      name: r.name,
      count: null,
      image: r.thumbnail,
      owner: r.owner,
      theirs: true as const,
    }))
}
