import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { along, atSea, metresBetween, seaMetres, type LngLat } from '../geo'
import { canSail, fetchSail } from './sail'

const still = new AbortController().signal
const PLACES: Record<string, LngLat> = {
  London: [-0.1276, 51.5072], 'New York City': [-73.98, 40.75], Berlin: [13.4, 52.52], Sydney: [151.2, -33.9], Tokyo: [139.7, 35.7], 'Los Angeles': [-118.2, 34.05],
  Rome: [12.49, 41.89], Barcelona: [2.17, 41.38], Paris: [2.35, 48.86], Reading: [-0.97, 51.45],
}
/** The route service, drawing a straight road between any two places. */
const road = async (url: string) => {
  const [a, b] = /driving\/([^?]+)/.exec(url)![1].split(';').map((p) => p.split(',').map(Number) as LngLat)
  const distance = metresBetween(a, b)
  const step = (type: string, d: number, coordinates: LngLat[]) => ({ distance: d, geometry: { coordinates }, maneuver: { type } })
  return new Response(JSON.stringify({
    code: 'Ok', waypoints: [{ distance: 0 }, { distance: 0 }],
    routes: [{ duration: distance / 25, distance, geometry: { coordinates: [a, b] }, legs: [{ steps: [step('depart', distance, [a, b]), step('arrive', 0, [b, b])] }] }],
  }))
}

describe('going by ship', () => {
  beforeEach(() => vi.stubGlobal('fetch', road))
  afterEach(() => vi.unstubAllGlobals())
  const go = (a: string, b: string) => fetchSail(PLACES[a], PLACES[b], still)

  it.each([['Barcelona', 'Rome', 'Civitavecchia'], ['London', 'New York City', 'New York'], ['Tokyo', 'Los Angeles', 'Los Angeles'], ['Berlin', 'Sydney', 'Sydney']])('%s to %s lands where people would', async (a, b, port) => {
    const way = (await go(a, b))!
    expect(way.ports![1]).toBe(port)
    expect(metresBetween(way.line[0], PLACES[a])).toBeLessThan(5000)
    expect(seaMetres(way)).toBeGreaterThan(way.metres * 0.7)
    for (let i = 1; i < way.line.length; i++) expect(Math.abs(way.line[i][0] - way.line[i - 1][0])).toBeLessThan(20) // never back round the world
  })
  it('boards in England from London', async () => expect(['Southampton', 'Dover']).toContain((await go('London', 'New York City'))!.ports![0]))
  it('says when to board and when to leave', async () => {
    const way = (await go('London', 'New York City'))!
    expect(way.turns!.map((t) => t.type)).toEqual(['depart', 'board', 'land', 'arrive'])
    const [, board, land] = way.turns!
    const whole = along(way.line).metres
    expect(atSea(way, board.m / whole + 0.001)).toBe(true)
    expect(atSea(way, land.m / whole + 0.001)).toBe(false)
    expect(atSea(way, 0)).toBe(false)
  })
  it('is offered only where a ship makes sense', () => {
    expect(canSail(PLACES.Barcelona, PLACES.Rome)).toBe(true)
    expect(canSail(PLACES.London, PLACES.Reading)).toBe(false)
    expect(canSail(PLACES.Paris, PLACES.Berlin)).toBe(true)
  })
})
