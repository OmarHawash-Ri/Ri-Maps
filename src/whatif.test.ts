import { afterEach, describe, expect, it, vi } from 'vitest'
import { duration, estimateSongs } from './engine'
import { along, fetchWays, fetchWhatIf, imagine, imaginedMetres, joinRoutes, metresBetween, reaches, type LngLat } from './geo'
import { GRAND, grandRoute, isGrand } from './trips/grand'
import { bandsOf } from './TripMap'

const cape: LngLat = [18.42, -33.92]
const singapore: LngLat = [103.82, 1.35]
const london: LngLat = [-0.13, 51.51]
const newYork: LngLat = [-74.01, 40.71]
const still = new AbortController().signal

describe('roads that are not there', () => {
  it('goes the short way over the sea', () => {
    const way = imagine(london, newYork)
    expect(way.metres / 1000).toBeCloseTo(5570, -2)
    expect(way.line[0]).toEqual(london)
    expect(way.line.at(-1)).toEqual(newYork)
    expect(Math.max(...way.line.map((p) => p[1]))).toBeGreaterThan(51.6) // it bends north, as planes do
    expect(imaginedMetres(way)).toBe(way.metres)
  })
  it('crosses the date line without running back round the world', () => {
    const { line } = imagine([139.7, 35.7], [-118.2, 34.1])
    for (let i = 1; i < line.length; i++) expect(Math.abs(line[i][0] - line[i - 1][0])).toBeLessThan(5)
    expect(line.at(-1)![0]).toBeCloseTo(241.8)
  })
  it('joins real and imagined parts', () => {
    const real = { ms: 1000, metres: metresBetween([0, 0], [1, 0]), line: [[0, 0], [1, 0]] as LngLat[] }
    const way = joinRoutes([real, imagine([1, 0], [2, 0]), { ...real, line: [[2, 0], [3, 0]] }])
    expect(way.imagined![0][0]).toBeCloseTo(1 / 3)
    expect(way.imagined![0][1]).toBeCloseTo(2 / 3)
    expect(along(way.line).at(1)[0]).toBeCloseTo(3)
  })
  it('draws them as dashes, and real road whole', () => {
    const path = along([[0, 0], [1, 0], [2, 0]])
    expect(bandsOf(path, [], ['#111111'])).toHaveLength(1)
    const bands = bandsOf(path, [], ['#111111'], 1, 0, [[0.5, 1]])
    expect(bands.length).toBeGreaterThan(20)
    expect(bands[0].coords.at(-1)![0]).toBeCloseTo(1)
  })
})

describe('the route service', () => {
  afterEach(() => vi.unstubAllGlobals())
  const answer = (snaps: number[]) => ({ code: 'Ok', waypoints: snaps.map((distance) => ({ distance })), routes: [{ duration: 100, distance: 5_000_000, geometry: { coordinates: [[0, 0], [10, 10]] }, legs: [] }] })

  it('is not believed when it moves a place to another continent', async () => {
    expect(reaches([{ distance: 1 }, { distance: 5_534_803 }], london, newYork)).toBe(false)
    expect(reaches([{ distance: 165 }, { distance: 62_000 }], [36.3, 33.5], [97.7, 64.7])).toBe(true) // deep in Siberia
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(answer([1, 5_534_803]))))
    expect(await fetchWays('drive', london, newYork, still)).toEqual([])
  })
  it('is asked piece by piece between continents', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url)
      return new Response(JSON.stringify(answer([0, 0])))
    })
    const way = await fetchWhatIf(cape, singapore, still)
    expect(asked).toHaveLength(3)
    expect(way.metres).toBe(15_000_000)
    expect(way.imagined).toBeUndefined()
  })
  it('is not needed over an ocean', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('asked') })
    expect((await fetchWhatIf(london, newYork, still)).imagined).toEqual([[0, 1]])
  })
})

describe('Cape Town to Singapore', () => {
  it('is a whole road through 56 countries', async () => {
    const way = await grandRoute()
    expect(new Set(way.stops!.map((s) => s.country)).size).toBe(GRAND.countries)
    expect(way.metres).toBeCloseTo(GRAND.metres, -4)
    expect(metresBetween(way.line[0], GRAND.from.at)).toBeLessThan(2000)
    expect(metresBetween(way.line.at(-1)!, GRAND.to.at)).toBeLessThan(2000)
    // Each named place really is where the list says.
    const path = along(way.line)
    expect(metresBetween(path.at(way.stops!.find((s) => s.name === 'Cairo')!.at), [31.2357, 30.0444])).toBeLessThan(3000)
    expect(isGrand(cape, singapore)).toBe(true)
    expect(isGrand(cape, london)).toBe(false)
  })
  it('is counted in days', () => {
    expect(duration(GRAND.ms)).toBe('23 days')
    expect(duration(121 * 3_600_000)).toBe('5 days 1 h')
    expect(duration(47 * 3_600_000)).toBe('47 h 0 min')
    expect(estimateSongs(GRAND.ms)).toBe(9291)
  })
})
