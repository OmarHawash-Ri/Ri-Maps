import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  WolfSpotifyError,
  clearCachedToken,
  extractSpotifyTarget,
  fetchAlbum,
  fetchPlaylist,
  fetchTrack,
  getAnonymousToken,
  searchPlaylists,
} from './wolfSpotify'
import { formatDuration, totalDuration } from './words'

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('wolfXspotify integration', () => {
  afterEach(() => {
    clearCachedToken()
    vi.unstubAllGlobals()
  })

  it('extracts playlist, album, and track IDs from URLs and URIs', () => {
    expect(extractSpotifyTarget('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=xyz')).toEqual({
      kind: 'playlist',
      id: '37i9dQZF1DXcBWIGoYBM5M',
      url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
      uri: 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M',
    })
    expect(extractSpotifyTarget('https://open.spotify.com/intl-de/album/4aawyAB9vmqN3uQ7FjRGTy')).toMatchObject({
      kind: 'album',
      id: '4aawyAB9vmqN3uQ7FjRGTy',
    })
    expect(extractSpotifyTarget('spotify:track:4iV5W9uYEdYUVa79Axb7Rh')).toMatchObject({
      kind: 'track',
      id: '4iV5W9uYEdYUVa79Axb7Rh',
    })
    expect(extractSpotifyTarget('https://open.spotify.com.evil.example/playlist/37i9dQZF1DXcBWIGoYBM5M')).toBeNull()
  })

  it('fetches playlist tracks and calculates total duration', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      expect(url).toBe('https://spotify.xwolf.space/api/playlist/37i9dQZF1DXcBWIGoYBM5M')
      return reply({
        success: true,
        playlist: {
          id: '37i9dQZF1DXcBWIGoYBM5M',
          name: 'Today’s Top Hits',
          owner: 'Spotify',
          total_tracks: 2,
          thumbnail: 'https://i.scdn.co/image/cover',
          tracks: [
            { id: 'track11111111111111111', title: 'Song One', artist: 'Artist A', duration_ms: 185_000 },
            { id: 'track22222222222222222', title: 'Song Two', artist: 'Artist B, Artist C', duration_ms: 215_000 },
          ],
        },
      })
    })

    const pl = await fetchPlaylist('37i9dQZF1DXcBWIGoYBM5M')
    expect(pl.name).toBe('Today’s Top Hits')
    expect(pl.tracks).toHaveLength(2)
    expect(pl.tracks[0]).toMatchObject({ title: 'Song One', artist: 'Artist A', ms: 185_000 })
    expect(pl.totalMs).toBe(400_000)
    expect(totalDuration(pl.tracks)).toBe(400_000)
    expect(formatDuration(pl.totalMs)).toBe('6m 40s')
  })

  it('fetches album and single track metadata', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('/album/')) {
        return reply({
          success: true,
          album: {
            id: '4aawyAB9vmqN3uQ7FjRGTy',
            name: 'Global Warming',
            tracks: [{ id: 't111111111111111111111', title: 'Intro', artist: 'Pitbull', duration_ms: 85_400 }],
          },
        })
      }
      return reply({
        success: true,
        track: { id: '4iV5W9uYEdYUVa79Axb7Rh', title: 'Prelude', artist: 'Eduard', duration_ms: 248_293 },
      })
    })

    const album = await fetchAlbum('4aawyAB9vmqN3uQ7FjRGTy')
    expect(album.name).toBe('Global Warming')
    expect(album.totalMs).toBe(85_400)

    const track = await fetchTrack('4iV5W9uYEdYUVa79Axb7Rh')
    expect(track).toMatchObject({ title: 'Prelude', artist: 'Eduard', ms: 248_293 })
  })

  it('caches anonymous tokens and searches public playlists without OAuth', async () => {
    let tokenCalls = 0
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.endsWith('/token')) {
        tokenCalls++
        return reply({ success: true, accessToken: `anon-${tokenCalls}`, expiresIn: 360 })
      }
      return reply({
        success: true,
        results: [{ id: '37i9dQZF1DX9wC1KY45plY', name: 'Classic Road Trip Songs', thumbnail: 'https://i.scdn.co/image/x', owner: 'Spotify' }],
      })
    })

    expect(await getAnonymousToken()).toBe('anon-1')
    expect(await getAnonymousToken()).toBe('anon-1')
    expect(tokenCalls).toBe(1)

    const found = await searchPlaylists('road trip', 5)
    expect(found).toEqual([
      { id: '37i9dQZF1DX9wC1KY45plY', name: 'Classic Road Trip Songs', count: null, image: 'https://i.scdn.co/image/x', owner: 'Spotify', theirs: true },
    ])
  })

  it('classifies invalid IDs, 404s, rate limits, and network failures', async () => {
    await expect(fetchPlaylist('bad')).rejects.toMatchObject({ kind: 'invalid' })

    vi.stubGlobal('fetch', async () => reply({ error: 'Not found' }, 404))
    await expect(fetchPlaylist('37i9dQZF1DXcBWIGoYBM5M')).rejects.toBeInstanceOf(WolfSpotifyError)
    await expect(fetchPlaylist('37i9dQZF1DXcBWIGoYBM5M')).rejects.toMatchObject({ kind: 'not_found' })

    vi.stubGlobal('fetch', async () => reply({}, 429))
    await expect(fetchPlaylist('37i9dQZF1DXcBWIGoYBM5M')).rejects.toMatchObject({ kind: 'rate_limit' })

    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch') })
    await expect(fetchPlaylist('37i9dQZF1DXcBWIGoYBM5M')).rejects.toMatchObject({ kind: 'unavailable' })
  })
})
