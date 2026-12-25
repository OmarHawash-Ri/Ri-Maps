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
const MAX_PLAY_URIS = 100

const native = Capacitor.isNativePlatform()
export const redirectUri = native ? 'rimaps://callback' : `${location.origin}/callback`

interface Tokens { access: string; refresh: string; expires: number }
export interface Playlist { id: string; name: string; count: number | null }

export const getClientId = (): string =>
  localStorage.getItem(KEYS.client) || import.meta.env.VITE_SPOTIFY_CLIENT_ID || ''
export const setClientId = (id: string) => localStorage.setItem(KEYS.client, id.trim())
export const isConnected = () => localStorage.getItem(KEYS.tokens) !== null
export const disconnect = () => localStorage.removeItem(KEYS.tokens)

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export async function connect() {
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
  } else if (location.pathname === '/callback') {
    const url = location.href
    history.replaceState(null, '', '/')
    handle(url)
  }
}

async function requestTokens(body: Record<string, string>): Promise<string> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ client_id: getClientId(), ...body }),
  })
  if (!res.ok) {
    if (res.status >= 500) throw new Error('Spotify is not responding. Try again in a moment.')
    disconnect()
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
    throw new SpotifyError(explain(res.status, reason, data?.error?.message), res.status, reason)
  }
}

function explain(status: number, reason: string, message?: string): string {
  if (status === 429) return 'Spotify’s request limit has been reached. Try again later.'
  if (reason === 'PREMIUM_REQUIRED') return 'Spotify only allows remote play with Premium. You can still save the playlist.'
  if (status === 401) return 'Your Spotify sign-in has expired. Connect Spotify again.'
  if (status === 403)
    return 'Spotify refused this. If this isn’t your own Client ID, its owner has to add your account under User Management.'
  return `Spotify could not do that${message ? ` (${message})` : ''}.`
}

interface Page<T> { items: T[]; next: string | null; total: number }
interface ApiTrack {
  id: string; name: string; type: string; uri: string; duration_ms: number
  is_local?: boolean; is_playable?: boolean
  artists?: { name: string }[]; external_urls?: { spotify?: string }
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
  type Raw = { id: string; name: string; items?: { total: number }; tracks?: { total: number } } | null
  const lists = await allPages<Raw>('/me/playlists?limit=50', 200)
  return [
    { id: 'liked', name: 'Liked Songs', count: null },
    ...lists.flatMap((p) => (p ? [{ id: p.id, name: p.name, count: p.items?.total ?? p.tracks?.total ?? null }] : [])),
  ]
}

export async function loadTracks(playlistId: string): Promise<Track[]> {
  type Raw = { item?: ApiTrack | null; track?: ApiTrack | null }
  const rows = await allPages<Raw>(
    playlistId === 'liked' ? '/me/tracks?limit=50' : `/playlists/${encodeURIComponent(playlistId)}/items?limit=100`,
    MAX_TRACKS,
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

export async function playOnSpotify(name: string, songs: Track[]): Promise<string> {
  type Device = { id: string | null; name: string; is_active: boolean; is_restricted: boolean; type: string }
  const { devices } = await api<{ devices: Device[] }>('/me/player/devices')
  const usable = devices.filter((d) => d.id && !d.is_restricted)
  const device = usable.find((d) => d.is_active) ?? usable.find((d) => d.type === 'Smartphone') ?? usable[0]
  if (!device) throw new Error('Spotify isn’t open anywhere. Open the Spotify app, then press play here again.')
  const on = `device_id=${encodeURIComponent(device.id!)}`
  const body =
    songs.length <= MAX_PLAY_URIS
      ? { uris: songs.map((s) => s.uri) }
      : { context_uri: (await savePlaylist(name, songs)).uri }
  await api(`/me/player/play?${on}`, 'PUT', body)
  // Shuffle would change which song you arrive on. Not worth failing the trip over.
  await api(`/me/player/shuffle?state=false&${on}`, 'PUT').catch(() => {})
  return device.name
}
