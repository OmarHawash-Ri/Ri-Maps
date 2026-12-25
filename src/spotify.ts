import { App } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'
import type { Track } from './engine'

const API = 'https://api.spotify.com/v1'
const TOKEN_URL = 'https://accounts.spotify.com/api/token'
const SCOPES = 'playlist-read-private playlist-read-collaborative user-library-read playlist-modify-private user-read-playback-state user-modify-playback-state'
const KEYS = { client: 'spotify.client', tokens: 'spotify.tokens', login: 'spotify.login' }
/** Keeps very large playlists from eating the account's request quota. */
const MAX_TRACKS = 500
const MAX_LIKED = 2000
const MAX_PLAY_URIS = 100

const native = Capacitor.isNativePlatform()
/** Spotify needs an address to come back to, which a page opened from a file doesn't have. */
export const available = native || location.protocol.startsWith('http')
export const redirectUri = native ? 'rimaps://callback' : `${location.origin}${import.meta.env.BASE_URL}callback`

interface Tokens { access: string; refresh: string; expires: number }
export interface Playlist { id: string; name: string; count: number | null; image?: string; /** Changes when the songs do. */ version?: string; theirs?: boolean }
export interface SyncedList extends Playlist { tracks: Track[] }
export interface Library { at: number; lists: SyncedList[] }

export const getClientId = (): string =>
  localStorage.getItem(KEYS.client) || import.meta.env.VITE_SPOTIFY_CLIENT_ID || ''
export const setClientId = (id: string) => localStorage.setItem(KEYS.client, id.trim())
export const isConnected = () => localStorage.getItem(KEYS.tokens) !== null
export const disconnect = () => localStorage.removeItem(KEYS.tokens)

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export async function connect() {
  if (!native && location.hostname === 'localhost') {
    throw new Error(`Spotify doesn’t accept “localhost”. Open this page at http://127.0.0.1:${location.port} and connect there.`)
  }
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)))
  const state = base64url(crypto.getRandomValues(new Uint8Array(16)))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  localStorage.setItem(KEYS.login, JSON.stringify({ verifier, state }))
  const url = `https://accounts.spotify.com/authorize?${new URLSearchParams({
    client_id: getClientId(),
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: SCOPES,
    state,
    code_challenge_method: 'S256',
    code_challenge: base64url(new Uint8Array(digest)),
  })}`
  if (native) await Browser.open({ url })
  else location.assign(url)
}

/** Finishes sign-in if `url` is Spotify's reply to a login this app started. */
async function finishLogin(url: string): Promise<boolean> {
  if (!url.startsWith(redirectUri)) return false
  const params = new URL(url).searchParams
  const login = JSON.parse(localStorage.getItem(KEYS.login) ?? 'null')
  if (!login || params.get('state') !== login.state) return false
  localStorage.removeItem(KEYS.login)
  if (native) await Browser.close().catch(() => {})
  const code = params.get('code')
  if (!code) throw new Error('Spotify was not connected, because access was declined.')
  await requestTokens({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: login.verifier })
  return true
}

let started = false
export function listenForLogin(onConnected: () => void, onError: (e: unknown) => void) {
  if (started) return
  started = true
  const handle = (url: string) => finishLogin(url).then((ok) => ok && onConnected(), onError)
  if (native) {
    App.addListener('appUrlOpen', ({ url }) => handle(url))
    App.getLaunchUrl().then((launch) => launch && handle(launch.url))
  } else if (location.pathname.replace(/\/$/, '') === `${import.meta.env.BASE_URL}callback`) {
    const url = location.href
    history.replaceState(null, '', import.meta.env.BASE_URL)
    handle(url)
  }
}

async function requestTokens(body: Record<string, string>): Promise<string> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ client_id: getClientId(), ...body }),
  })
  if (!res.ok) {
    if (res.status === 429 || res.status >= 500) throw new Error('Spotify is not responding. Try again in a moment.')
    if ((await res.json().catch(() => null))?.error !== 'invalid_client') disconnect()
    throw new Error(
      body.grant_type === 'refresh_token'
        ? 'Your Spotify sign-in has expired. Connect Spotify again.'
        : 'Spotify did not accept the sign-in. Check the Client ID and redirect URI, then try again.',
    )
  }
  const data = await res.json()
  const tokens: Tokens = {
    access: data.access_token,
    refresh: data.refresh_token ?? body.refresh_token,
    expires: Date.now() + data.expires_in * 1000,
  }
  localStorage.setItem(KEYS.tokens, JSON.stringify(tokens))
  return tokens.access
}

// Shared, because Spotify may rotate the refresh token: two refreshes at once would lose the session.
let refreshing: Promise<string> | null = null
function accessToken(force = false): Promise<string> {
  const tokens: Tokens | null = JSON.parse(localStorage.getItem(KEYS.tokens) ?? 'null')
  if (!tokens) return Promise.reject(new Error('Connect Spotify first.'))
  if (!force && Date.now() < tokens.expires - 60_000) return Promise.resolve(tokens.access)
  refreshing ??= requestTokens({ grant_type: 'refresh_token', refresh_token: tokens.refresh }).finally(() => {
    refreshing = null
  })
  return refreshing
}

class SpotifyError extends Error {
  constructor(message: string, readonly status: number, readonly reason: string) {
    super(message)
  }
}

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let forced = false
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(path.startsWith(API) ? path : API + path, {
      method,
      headers: { Authorization: `Bearer ${await accessToken(forced)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (res.status === 401 && !forced) {
      forced = true
      continue
    }
    const text = await res.text()
    let data
    try {
      data = text ? JSON.parse(text) : undefined
    } catch {
      data = undefined
    }
    if (res.ok) return data as T
    const reason: string = data?.error?.reason ?? ''
    const wait = Number(res.headers.get('Retry-After') || 1)
    if (res.status === 429 && reason !== 'QUOTA_EXCEEDED' && attempt < 3 && wait <= 10) {
      await new Promise((r) => setTimeout(r, wait * 1000))
      continue
    }
    throw new SpotifyError(explain(res.status, reason, data?.error?.message ?? text.trim().slice(0, 160)), res.status, reason)
  }
}

function explain(status: number, reason: string, message?: string): string {
  if (status === 429) return 'Spotify’s request limit has been reached. Try again later.'
  if (reason === 'PREMIUM_REQUIRED') return 'Spotify only allows remote play with Premium. You can still save the playlist.'
  if (status === 401) return 'Your Spotify sign-in has expired. Connect Spotify again.'
  if (status === 403 && /not (be )?registered/i.test(message ?? ''))
    return 'This Spotify account isn’t on Ri Maps’ list yet. Whoever made the app adds it under User Management in the Spotify dashboard.'
  if (status === 403) return `Spotify refused this${message ? ` (${message})` : ''}.`
  return `Spotify could not do that${message ? ` (${message})` : ''}.`
}

interface Page<T> { items: T[]; next: string | null; total: number }
interface ApiTrack {
  id: string; name: string; type: string; uri: string; duration_ms: number
  is_local?: boolean; is_playable?: boolean
  artists?: { name: string }[]; external_urls?: { spotify?: string }
  album?: { images?: { url: string }[] }
}

async function allPages<T>(path: string, max: number): Promise<T[]> {
  const out: T[] = []
  let next: string | null = path
  while (next && out.length < max) {
    const page: Page<T> = await api(next)
    out.push(...page.items)
    next = page.next
  }
  return out.slice(0, max)
}

export async function listPlaylists(): Promise<Playlist[]> {
  type Raw = { id: string; name: string; snapshot_id?: string; collaborative?: boolean; owner?: { id?: string }; images?: { url: string }[] | null; items?: { total: number }; tracks?: { total: number } } | null
  const [me, lists, liked] = await Promise.all([
    api<{ id: string }>('/me').catch(() => null),
    allPages<Raw>('/me/playlists?limit=50', 200),
    api<{ total: number; items: { added_at?: string }[] }>('/me/tracks?limit=1').catch(() => null),
  ])
  return [
    { id: 'liked', name: 'Liked Songs', count: liked?.total ?? null, version: liked ? `${liked.total}:${liked.items[0]?.added_at ?? ''}` : undefined },
    // Since 2026 only your own and shared-with-you playlists show their songs; the rest can still be played.
    ...lists.flatMap((p) => (p
      ? [{ id: p.id, name: p.name, count: p.items?.total ?? p.tracks?.total ?? null, image: p.images?.[0]?.url, version: p.snapshot_id, theirs: !!me && p.owner?.id !== me.id && !p.collaborative }]
      : [])),
  ]
}

// The synced music is kept on the device, so picking a playlist is instant and Spotify is only asked on Sync.
function shelf(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('ri-spotify', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('kept')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('kept', mode)
      const request = work(tx.objectStore('kept'))
      tx.oncomplete = () => (open.result.close(), resolve(request.result))
      tx.onerror = tx.onabort = () => (open.result.close(), reject(tx.error))
    }
  })
}

export const synced = () => shelf('readonly', (s) => s.get('library')).then((l) => (l ?? null) as Library | null, () => null)
const keep = (library: Library) => shelf('readwrite', (s) => s.put(library, 'library')).catch(() => {})
/** Throws away the synced music, when the traveller disconnects. */
export const forget = () => shelf('readwrite', (s) => s.clear()).catch(() => {})

/**
 * Reads every playlist and Liked Songs. Lists that haven't changed since the last time aren't read again.
 * If Spotify says stop, what was read is kept and `missed` counts the rest.
 */
export async function sync(onProgress: (done: number, total: number) => void): Promise<Library & { missed: number }> {
  const before = new Map((await synced())?.lists.map((l) => [l.id, l]))
  const found = await listPlaylists()
  const lists: SyncedList[] = []
  let missed = 0
  let stopped: unknown = null
  for (const [i, list] of found.entries()) {
    onProgress(i, found.length)
    if (list.theirs) {
      lists.push({ ...list, tracks: [] })
      continue
    }
    const old = before.get(list.id)
    if (old && list.version && old.version === list.version) {
      lists.push({ ...list, tracks: old.tracks })
      continue
    }
    if (!stopped) {
      try {
        const tracks = await loadTracks(list.id)
        lists.push({ ...list, tracks })
        continue
      } catch (e) {
        if (!isConnected()) throw e
        if (e instanceof TypeError || (e instanceof SpotifyError && e.status === 429)) stopped = e
      }
    }
    missed++
    if (old) lists.push(old)
  }
  if (stopped && !lists.length) throw stopped
  const library = { at: Date.now(), lists }
  await keep(library)
  return { ...library, missed }
}

/** Public playlists matching a mood. Spotify allows ten results at a time. */
export async function searchPlaylists(query: string): Promise<Playlist[]> {
  type Raw = { id: string; name: string; owner?: { id?: string }; items?: { total: number }; tracks?: { total: number } } | null
  const { playlists } = await api<{ playlists: { items: Raw[] } }>(`/search?${new URLSearchParams({ q: query, type: 'playlist', limit: '10' })}`)
  // Found playlists are other people's, so they play without the app seeing their songs.
  return playlists.items.flatMap((p) => (p ? [{ id: p.id, name: p.name, count: p.items?.total ?? p.tracks?.total ?? null, theirs: true }] : []))
}

export async function loadTracks(playlistId: string): Promise<Track[]> {
  type Raw = { item?: ApiTrack | null; track?: ApiTrack | null }
  const rows = await allPages<Raw>(
    playlistId === 'liked' ? '/me/tracks?limit=50' : `/playlists/${encodeURIComponent(playlistId)}/items?limit=100`,
    playlistId === 'liked' ? MAX_LIKED : MAX_TRACKS,
  )
  return rows
    .map((r) => r.item ?? r.track)
    .filter((t): t is ApiTrack => !!t && t.type === 'track' && !t.is_local && t.is_playable !== false && t.duration_ms > 0)
    .map((t) => ({
      id: t.id,
      title: t.name,
      artist: t.artists?.map((a) => a.name).join(', ') ?? '',
      ms: t.duration_ms,
      uri: t.uri,
      url: t.external_urls?.spotify,
      image: t.album?.images?.[1]?.url ?? t.album?.images?.[0]?.url,
    }))
}

export async function savePlaylist(name: string, songs: Track[]): Promise<{ uri: string; url: string }> {
  const list = await api<{ id: string; uri: string; external_urls: { spotify: string } }>('/me/playlists', 'POST', {
    name,
    description: 'Made to last the trip by Ri Maps.',
    public: false,
  })
  const uris = songs.map((s) => s.uri)
  for (let i = 0; i < uris.length; i += 100) {
    await api(`/playlists/${list.id}/items`, 'POST', { uris: uris.slice(i, i + 100) })
  }
  return { uri: list.uri, url: list.external_urls.spotify }
}

/** Spotify isn't running anywhere yet, so there is nothing to play on. */
export class NoDevice extends Error {
  constructor() {
    super('Open the Spotify app, then come back here')
  }
}

async function device(): Promise<{ on: string; name: string }> {
  type Device = { id: string | null; name: string; is_active: boolean; is_restricted: boolean; type: string }
  const { devices } = await api<{ devices: Device[] }>('/me/player/devices')
  const usable = devices.filter((d) => d.id && !d.is_restricted)
  const found = usable.find((d) => d.is_active) ?? usable.find((d) => d.type === 'Smartphone') ?? usable[0]
  if (!found) throw new NoDevice()
  return { on: `device_id=${encodeURIComponent(found.id!)}`, name: found.name }
}

export interface Playing { id: string; playing: boolean; left: number; /** When this was true. */ read: number }

/** What Spotify is playing, wherever it plays. */
export async function nowPlaying(): Promise<Playing | null> {
  const now = await api<{ is_playing: boolean; progress_ms: number | null; item: ApiTrack | null } | undefined>('/me/player')
  if (!now?.item) return null
  return { id: now.item.id, playing: now.is_playing, left: now.item.duration_ms - (now.progress_ms ?? 0), read: Date.now() }
}

export const control = {
  play: () => api('/me/player/play', 'PUT'),
  pause: () => api('/me/player/pause', 'PUT'),
  next: () => api('/me/player/next', 'POST'),
  previous: () => api('/me/player/previous', 'POST'),
}

/** Plays a whole playlist as Spotify has it, for one whose songs the app can't see. */
export async function playContext(uri: string): Promise<string> {
  const { on, name } = await device()
  await api(`/me/player/play?${on}`, 'PUT', { context_uri: uri })
  return name
}

export async function playOnSpotify(name: string, songs: Track[]): Promise<string> {
  const { on, name: speaker } = await device()
  const body =
    songs.length <= MAX_PLAY_URIS
      ? { uris: songs.map((s) => s.uri) }
      : { context_uri: (await savePlaylist(name, songs)).uri }
  await api(`/me/player/play?${on}`, 'PUT', body)
  // Shuffle would change which song you arrive on. Not worth failing the trip over.
  await api(`/me/player/shuffle?state=false&${on}`, 'PUT').catch(() => {})
  return speaker
}
