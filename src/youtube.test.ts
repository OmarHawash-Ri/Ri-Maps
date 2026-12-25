import { describe, expect, it } from 'vitest'
import { channelOf, isoMs, listIdOf, tripUrl } from './youtube'

describe('YouTube playlists', () => {
  it('reads song lengths', () => {
    expect(isoMs('PT3M25S')).toBe(205_000)
    expect(isoMs('PT1H2S')).toBe(3_602_000)
    expect(isoMs('P0D')).toBe(0)
  })
  it('knows a channel from a playlist', () => {
    expect(channelOf('https://www.youtube.com/@some.name?si=x')).toEqual({ forHandle: 'some.name' })
    expect(channelOf('@somebody')).toEqual({ forHandle: 'somebody' })
    expect(channelOf('https://www.youtube.com/playlist?list=PL0123456789')).toBeNull()
  })
  it('makes a link that plays the trip’s songs', () => {
    expect(listIdOf('https://www.youtube.com/playlist?list=PL0123456789')).toBe('PL0123456789')
    expect(tripUrl([{ id: 'a' }, { id: 'b' }])).toBe('https://www.youtube.com/watch_videos?video_ids=a,b')
  })
})
