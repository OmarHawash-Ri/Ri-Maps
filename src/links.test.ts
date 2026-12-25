import { describe, expect, it } from 'vitest'
import { playlistLink, readLink } from './links'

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
  it('refuses other links', () => {
    for (const text of ['', 'hello', 'https://open.spotify.com/track/37i9dQZF1DXcBWIGoYBM5M', 'https://evil.example/playlist?list=PLx0sYbCqOb8TBPR', 'https://open.spotify.com.evil.example/playlist/37i9dQZF1DXcBWIGoYBM5M'])
      expect(playlistLink(text)).toBeNull()
  })
})
