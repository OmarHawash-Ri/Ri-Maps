import { describe, expect, it } from 'vitest'
import { bestHit, songLinks, songNames } from './lengths'

describe('songs copied from another app', () => {
  it('reads the links Spotify copies', () => {
    expect(songLinks('https://open.spotify.com/track/4PTG3Z6ehGkBFwjybzWkR8?si=1\nhttps://open.spotify.com/intl-de/track/0VjIjW4GlUZAMYd2vXMi3b\nspotify:track:4PTG3Z6ehGkBFwjybzWkR8'))
      .toEqual(['4PTG3Z6ehGkBFwjybzWkR8', '0VjIjW4GlUZAMYd2vXMi3b'])
    expect(songLinks('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')).toEqual([])
  })
  it('reads names, with or without lengths', () => {
    expect(songNames('1. Rihanna - Diamonds\n2. Coldplay – Viva La Vida 4:03\nHalo')).toEqual([
      { title: 'Diamonds', artist: 'Rihanna', ms: undefined }, { title: 'Viva La Vida', artist: 'Coldplay', ms: 243_000 }, { title: 'Halo', artist: '', ms: undefined },
    ])
    expect(songNames('Diamonds\t3:45\tRihanna\tUnapologetic\nLong\t1:02:03\tSomeone')).toEqual([
      { title: 'Diamonds', artist: 'Rihanna', ms: 225_000 }, { title: 'Long', artist: 'Someone', ms: 3_723_000 },
    ])
    expect(songNames('99 Luftballons - Nena\n21 Guns')[1]).toEqual({ title: '21 Guns', artist: '', ms: undefined })
  })
  it('leaves a search or a link alone', () => {
    expect(songNames('Rihanna - Diamonds')).toEqual([])
    expect(songNames('look\nhttps://www.youtube.com/playlist?list=PL0123456789')).toEqual([])
  })
  it('picks the answer that is the song asked for', () => {
    const hits = [{ title_short: 'Diamonds Are Forever', duration: 1, artist: { name: 'Shirley' } }, { title_short: 'Diamonds', duration: 2, artist: { name: 'Sam Smith' } }, { title_short: 'Diamonds', duration: 3, artist: { name: 'Rihanna' } }]
    expect(bestHit({ title: 'Diamonds', artist: 'Rihanna' }, hits)?.duration).toBe(3)
    expect(bestHit({ title: 'Déjà Vu', artist: 'Beyoncé' }, [{ title_short: 'Deja Vu', duration: 4, artist: { name: 'Beyonce' } }])?.duration).toBe(4)
    expect(bestHit({ title: 'Nothing like it', artist: '' }, hits)).toBeUndefined()
  })
})
