import { afterEach, describe, expect, it, vi } from 'vitest'
import { playlistLink, playlistLinks, readLink } from './links'

describe('playlist links', () => {
  it('reads Spotify share links', () => {
    const want = { what: 'spotify', service: 'Spotify', url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', uri: 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M' }
    expect(playlistLink('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc123')).toEqual(want)
    expect(playlistLink(' https://open.spotify.com/intl-de/playlist/37i9dQZF1DXcBWIGoYBM5M ')).toEqual(want)
    expect(playlistLink('spotify:playlist:37i9dQZF1DXcBWIGoYBM5M')).toEqual(want)
  })
  it('reads YouTube and YouTube Music links', () => {
    expect(playlistLink('https://music.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG&si=1')?.url)
      .toBe('https://music.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG')
    expect(playlistLink('https://youtu.be/abc?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG')?.what).toBe('youtube')
  })
  it('knows the other services', () => {
    const say = (t: string) => { const l = playlistLink(t); return l && [l.service, l.what, l.id ?? l.url] }
    expect(say('Listen to this https://soundcloud.com/forss/sets/soulhack?si=1 love')).toEqual(['SoundCloud', 'soundcloud', 'https://soundcloud.com/forss/sets/soulhack'])
    expect(say('https://on.soundcloud.com/AbC12')).toEqual(['SoundCloud', 'soundcloud', 'https://on.soundcloud.com/AbC12'])
    expect(say('https://www.deezer.com/en/playlist/908622995')).toEqual(['Deezer', 'deezer', 'playlist/908622995'])
    expect(say('https://music.apple.com/gb/album/in-between-dreams/1440857781')).toEqual(['Apple Music', 'apple-album', '1440857781'])
    expect(say('https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb')?.slice(0, 2)).toEqual(['Apple Music', 'other'])
    expect(say('https://tidal.com/browse/playlist/36ea71a8-445e-41a4-82ab-6628c581535d')?.[0]).toBe('TIDAL')
  })
  it('names a playlist from its address when nobody says more', async () => {
    expect(await readLink('https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb')).toMatchObject({ kind: 'link', service: 'Apple Music', name: 'Todays hits', tracks: [] })
    expect((await readLink('https://tidal.com/browse/playlist/36ea71a8-445e-41a4-82ab-6628c581535d')).name).toBe('TIDAL playlist')
  })
  it('finds several at once', () => {
    expect(playlistLinks('one https://www.deezer.com/playlist/908622995\nhttps://example.com/x two https://soundcloud.com/a/sets/b https://www.deezer.com/playlist/908622995'))
      .toEqual(['https://www.deezer.com/playlist/908622995', 'https://soundcloud.com/a/sets/b'])
  })
  it('refuses other links', () => {
    for (const text of ['', 'hello', 'https://open.spotify.com/track/37i9dQZF1DXcBWIGoYBM5M', 'https://evil.example/playlist?list=PLx0sYbCqOb8TBPR', 'https://open.spotify.com.evil.example/playlist/37i9dQZF1DXcBWIGoYBM5M'])
      expect(playlistLink(text)).toBeNull()
  })
})

describe('a public YouTube playlist whose link preview is refused', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules() })
  const url = 'https://youtube.com/playlist?list=PL0123456789abcdefghijklmnopqrstuv&si=abc123'
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

  it('is read from YouTube’s own list', async () => {
    vi.stubEnv('VITE_YOUTUBE_KEY', 'test')
    vi.stubGlobal('fetch', async (at: string) =>
      at.includes('oembed') ? reply('Unauthorized', 401)
      : at.includes('/playlistItems') ? reply({ items: [{ contentDetails: { videoId: 'YqeW9_5kURI' } }] })
      : at.includes('/playlists') ? reply({ items: [{ snippet: { title: 'road songs' } }] })
      : reply({ items: [{ id: 'YqeW9_5kURI', snippet: { title: 'Lean On', channelTitle: 'Major Lazer' }, contentDetails: { duration: 'PT2M59S' }, status: { embeddable: true } }] }))
    const { readLink: read } = await import('./links')
    expect(await read(url)).toMatchObject({ kind: 'youtube', name: 'road songs', tracks: [{ title: 'Lean On', ms: 179_000 }] })
  })
  it('still opens in a build without a key', async () => {
    vi.stubEnv('VITE_YOUTUBE_KEY', '')
    vi.stubGlobal('fetch', async () => reply('Unauthorized', 401))
    const { readLink: read } = await import('./links')
    expect(await read(url)).toMatchObject({ kind: 'youtube', name: 'YouTube playlist', tracks: [] })
  })
  it('says so when it really is private or gone', async () => {
    vi.stubEnv('VITE_YOUTUBE_KEY', 'test')
    vi.stubGlobal('fetch', async () => reply({}, 404))
    const { readLink: read } = await import('./links')
    await expect(read(url)).rejects.toThrow('Check that it isn’t private')
  })
})

describe('Spotify playlists via wolfXspotify', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })
  const url = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

  it('reads tracks and durations from wolfXspotify', async () => {
    vi.stubGlobal('fetch', async (at: string) => {
      if (at.startsWith('https://spotify.xwolf.space/api/playlist/')) {
        return reply({
          success: true,
          playlist: {
            id: '37i9dQZF1DXcBWIGoYBM5M',
            name: 'Today’s Top Hits',
            thumbnail: 'https://i.scdn.co/image/cover',
            tracks: [{ id: '3h5T5JypYU7huFiVYhv1dr', title: 'BbY WOW', artist: 'KAROL G', duration_ms: 225_834 }],
          },
        })
      }
      return reply({}, 500)
    })
    const { readLink: read } = await import('./links')
    expect(await read(url)).toMatchObject({
      kind: 'spotify',
      name: 'Today’s Top Hits',
      url,
      tracks: [{ id: '3h5T5JypYU7huFiVYhv1dr', title: 'BbY WOW', artist: 'KAROL G', ms: 225_834 }],
    })
  })

  it('falls back to oEmbed metadata when wolfXspotify is unavailable', async () => {
    vi.stubGlobal('fetch', async (at: string) =>
      at.startsWith('https://spotify.xwolf.space/')
        ? reply({}, 503)
        : reply({ title: 'Today’s Top Hits', thumbnail_url: 'https://i.scdn.co/image/cover' }))
    const { readLink: read } = await import('./links')
    expect(await read(url)).toMatchObject({
      kind: 'spotify',
      name: 'Today’s Top Hits',
      tracks: [],
      url,
    })
  })
})
