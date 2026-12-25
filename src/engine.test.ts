import { describe, expect, it } from 'vitest'
import { arrivalNote, estimateSongs, planTrip, songAt, songsLeft, type Track } from './engine'
import { cutRoute, metresBetween, progressOn, type LngLat } from './geo'

const make = (...secs: number[]): Track[] =>
  secs.map((s, i) => ({ id: String(i), title: `Song ${i}`, artist: 'A', ms: s * 1000 }))
const library = make(...Array.from({ length: 80 }, (_, i) => 150 + ((i * 37) % 170)))
const MIN = 60_000

describe('planTrip', () => {
  it('fits the trip to within a few seconds, for many trips and shuffles', () => {
    for (const minutes of [8, 12, 23, 47, 95, 180])
      for (let seed = 1; seed <= 10; seed++) {
        const plan = planTrip(library, minutes * MIN, 'fit', seed)
        expect(Math.abs(plan.totalMs - minutes * MIN)).toBeLessThanOrEqual(5000)
        expect(new Set(plan.songs.map((s) => s.id)).size).toBe(plan.songs.length)
        expect(plan.songs.reduce((n, s) => n + s.ms, 0)).toBe(plan.totalMs)
      }
  })
  it('finds the exact combination when one exists', () => {
    expect(planTrip(make(200, 170, 130, 90), 300_000, 'fit').totalMs).toBe(300_000)
  })
  it('keeps playlist order and covers the trip', () => {
    const plan = planTrip(make(200, 200, 200, 200), 500_000, 'order')
    expect(plan.songs.map((s) => s.id)).toEqual(['0', '1', '2'])
    expect(arrivalNote(plan)).toBe('You arrive 1:40 into “Song 2”.')
  })
  it('repeats a short playlist in both modes', () => {
    for (const mode of ['fit', 'order'] as const) {
      const plan = planTrip(make(200, 180), 30 * MIN, mode)
      expect(plan.repeats).toBe(true)
      expect(Math.abs(plan.totalMs - 30 * MIN)).toBeLessThanOrEqual(200_000)
    }
  })
  it('gives one song for a trip shorter than any song', () => {
    expect(planTrip(make(300, 200), 20_000, 'fit').songs).toHaveLength(1)
  })
  it('handles empty music and zero-length tracks', () => {
    expect(planTrip([], MIN, 'fit').songs).toEqual([])
    expect(planTrip(make(0, 0), MIN, 'order').songs).toEqual([])
  })
  it('stays fast for a long drive with a big playlist', () => {
    const big = make(...Array.from({ length: 500 }, (_, i) => 120 + ((i * 53) % 300)))
    const start = performance.now()
    planTrip(big, 10 * 60 * MIN, 'fit')
    expect(performance.now() - start).toBeLessThan(500)
  })
})

describe('countdown', () => {
  const plan = planTrip(make(200, 200, 200), 600_000, 'order')
  it('counts songs down as the trip goes', () => {
    expect([600, 401, 400, 200, 1, 0].map((s) => songsLeft(plan, 600_000, s * 1000))).toEqual([3, 3, 2, 1, 1, 0])
    expect(songAt(plan, 999_999)).toBe(2)
  })
  it('estimates without music', () => {
    expect(estimateSongs(35 * MIN)).toBe(10)
    expect(songsLeft(null, 35 * MIN, 7 * MIN)).toBe(2)
  })
})

describe('route', () => {
  const line: LngLat[] = [[0, 0], [0.01, 0], [0.01, 0.01]]
  it('locates a position along the route', () => {
    expect(progressOn(line, [0.01, 0]).fraction).toBeCloseTo(0.5, 3)
    expect(progressOn(line, [0.005, 0.001]).fraction).toBeCloseTo(0.25, 2)
    expect(progressOn(line, [0.005, 0.001]).offMetres).toBeCloseTo(111, 0)
  })
  it('cuts into stretches that keep the whole length', () => {
    const pieces = cutRoute(line, [0.25, 0.5, 0.75])
    expect(pieces).toHaveLength(4)
    const len = (l: LngLat[]) => l.slice(1).reduce((n, p, i) => n + metresBetween(l[i], p), 0)
    expect(pieces.reduce((n, p) => n + len(p), 0)).toBeCloseTo(len(line), 1)
    pieces.forEach((p) => expect(len(p)).toBeCloseTo(len(line) / 4, 0))
  })
  it('ignores cuts past the end', () => {
    expect(cutRoute(line, [0.5, 1])).toHaveLength(2)
  })
})
