import { describe, expect, it } from 'vitest'
import type { Track } from './engine'
import { add, clash, merge, playsHere, sourceOf } from './mix'
import type { Music } from './MusicPicker'

const yt = (id: string, away?: boolean): Track => ({ id, title: id, artist: '', ms: 1000, url: `https://www.youtube.com/watch?v=${id}`, away })
const list = (name: string, ...tracks: Track[]): Music => ({ kind: 'youtube', name, tracks, url: `https://www.youtube.com/playlist?list=${name}` })
const cloud: Music = { kind: 'link', service: 'SoundCloud', name: 'Cloud', url: 'https://soundcloud.com/a/sets/b', tracks: [{ id: 'sc12', title: 'x', artist: '', ms: 1 }] }
const files: Music = { kind: 'files', name: 'My files', tracks: [{ id: 'file:a.mp3:1', title: 'a', artist: '', ms: 1 }] }
const deezer: Music = { kind: 'link', service: 'Deezer', name: 'Deez', url: 'https://www.deezer.com/playlist/1', tracks: [{ id: 'dz1', title: 'x', artist: '', ms: 1, url: 'https://www.deezer.com/track/1' }] }
const closed: Music = { kind: 'spotify', name: 'Hits', url: 'https://open.spotify.com/playlist/1', tracks: [] }

describe('playing inside Ri Maps', () => {
  it('knows what plays which song', () => {
    expect([yt('a'), cloud.tracks[0], files.tracks[0], deezer.tracks[0]].map((t) => sourceOf(t, true))).toEqual(['youtube', 'soundcloud', 'file', null])
    expect([yt('a'), cloud.tracks[0], files.tracks[0]].map((t) => sourceOf(t, false))).toEqual([null, null, 'file'])
  })
  it('leaves out songs that only play on YouTube itself', () => {
    expect(playsHere(list('A', yt('a'), yt('b', true)), true)).toBe(true)
    expect(playsHere(list('A', yt('b', true)), true)).toBe(false)
    expect(playsHere(closed, true)).toBe(false)
  })
})

describe('mixing playlists', () => {
  it('joins them, counting a shared song once', () => {
    const both = merge([list('A', yt('a'), yt('b')), list('B', yt('b'), yt('c'))])!
    expect(both).toMatchObject({ kind: 'youtube', name: 'A + B' })
    expect(both.tracks.map((t) => t.id)).toEqual(['a', 'b', 'c'])
    expect(merge([list('A', yt('a')), cloud, files])).toMatchObject({ kind: 'mix', name: 'A + 2 more' })
    expect(merge([])).toBeNull()
  })
  it('adds what can play in one trip', () => {
    const { parts, note } = add([list('A', yt('a'))], cloud, false, true)
    expect(parts).toHaveLength(2)
    expect(note).toBe('Added “Cloud”. 2 songs together')
    expect(add(parts, files, false, true).parts).toHaveLength(3)
  })
  it('swaps a single playlist that cannot, but never a mix', () => {
    expect(add([list('A', yt('a'))], closed, false, true)).toMatchObject({ parts: [closed], note: '“Hits” replaced “A”. They can’t play in the same trip' })
    expect(() => add([list('A', yt('a')), cloud], closed, false, true)).toThrow('Spotify doesn’t share its songs')
    expect(() => add([list('A', yt('a')), cloud], deezer, false, true)).toThrow('Deezer songs only play in Deezer')
    expect(clash([list('A', yt('a')), cloud], false, false)).toContain('On rimaps.app')
  })
  it('mixes Spotify playlists once it is connected', () => {
    const known = (name: string): Music => ({ kind: 'spotify', name, tracks: [{ id: name, title: '', artist: '', ms: 1, uri: 'spotify:track:1' }] })
    expect(clash([known('A'), known('B')], true, true)).toBeNull()
    expect(clash([known('A'), known('B')], false, true)).toContain('only play in Spotify')
  })
  it('keeps looked-up songs when the same link is pasted again', () => {
    const filled = { ...closed, tracks: [yt('a')] }
    expect(add([filled], closed, false, true).parts[0].tracks).toHaveLength(1)
  })
})
