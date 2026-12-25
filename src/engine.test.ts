import { describe, expect, it, vi } from 'vitest'
import { pickSongs, placeBoxes, type Point, type Rect } from './placeBoxes'
import { suggestVibe } from './kinds'
import { dayPart, firstEmoji } from './settings'
import { genreName, readTags } from './tags'
import { arrivalNote, breaksAfter, mixTracks, estimateSongs, planTrip, songAt, songsLeft, type Track } from './engine'
import { contrast, inkOn, roadColours } from './colour'
import { MAP_THEMES } from './mapThemes'
import { signStops } from './stops'
import { cardOf, lineOf } from './tripCard'
import { screenFrom } from './map/yandex'
import { bandsOf } from './TripMap'
import { along, cutRoute, fetchGoogleRoute, mapLinks, metresBetween, progressOn, type LngLat } from './geo'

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
    expect(arrivalNote(plan)).toBe('You arrive 1:40 into “Song 2”')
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

describe('mapLinks', () => {
  it('puts latitude first and matches the travel mode', () => {
    const [google, yandex] = mapLinks('walk', [-0.128, 51.508], [-0.0754, 51.5055]).map((l) => new URL(l.url).searchParams)
    expect([google.get('origin'), google.get('destination'), google.get('travelmode')]).toEqual(['51.508000,-0.128000', '51.505500,-0.075400', 'walking'])
    expect([yandex.get('rtext'), yandex.get('rtt')]).toEqual(['51.508000,-0.128000~51.505500,-0.075400', 'pd'])
  })
  it('leaves the start open when travelling from the current position', () => {
    const [google, yandex] = mapLinks('drive', null, [1, 2]).map((l) => new URL(l.url).searchParams)
    expect(google.has('origin')).toBe(false)
    expect(yandex.get('rtext')).toBe('~2.000000,1.000000')
  })
})

describe('road trips', () => {
  it('plans a break about every two hours, but not just before arriving', () => {
    const plan = planTrip(library, 5 * 60 * MIN, 'fit')
    const breaks = breaksAfter(plan)
    expect(breaks).toHaveLength(2)
    const at = breaks.map((b) => plan.songs.slice(0, b + 1).reduce((n, s) => n + s.ms, 0) / MIN)
    expect(Math.abs(at[0] - 120)).toBeLessThan(5)
    expect(Math.abs(at[1] - 240)).toBeLessThan(8)
    expect(breaksAfter(planTrip(library, 125 * MIN, 'fit'))).toEqual([])
  })
  it('mixes playlists without doubles', () => {
    expect(mixTracks(make(1, 2), make(1, 2, 3)).map((t) => t.id)).toEqual(['0', '1', '2'])
  })
})

describe('choices', () => {
  it('suggests songs from the trip, then the place, then the hour', () => {
    expect([suggestVibe(true, 'hype', 'morning'), suggestVibe(false, 'hype', 'morning'), suggestVibe(false, undefined, 'morning')]).toEqual(['roadtrip', 'hype', 'morning'])
    expect([4, 5, 10, 11, 20, 21].map(dayPart)).toEqual(['night', 'morning', 'morning', 'day', 'day', 'night'])
  })
  it('takes one whole emoji from any text', () => {
    expect(['my 👩‍🚀 yes', '🇪🇬🚗', 'cat', '12'].map(firstEmoji)).toEqual(['👩‍🚀', '🇪🇬', '', ''])
  })
})

describe('tags', () => {
  const frame = (id: string, body: number[]) => [...id].map((c) => c.charCodeAt(0)).concat([0, 0, 0, body.length, 0, 0], body)
  const latin = (t: string) => [0, ...[...t].map((c) => c.charCodeAt(0))]
  const tag = (...frames: number[][]) => {
    const body = frames.flat()
    return new Uint8Array([73, 68, 51, 3, 0, 0, 0, 0, body.length >> 7, body.length & 127, ...body]).buffer
  }
  it('reads title, artist and genre', () => {
    const utf16 = [1, 0xff, 0xfe, 0x4d, 0, 0xe9, 0]
    expect(readTags(tag(frame('TIT2', utf16), frame('TPE1', latin('Band')), frame('TCON', latin('(17)'))))).toEqual({ title: 'Mé', artist: 'Band', genre: 'Rock' })
  })
  it('survives files without or with broken tags', () => {
    expect(readTags(new ArrayBuffer(4))).toEqual({})
    expect(readTags(new Uint8Array(200).fill(1).buffer)).toEqual({})
    expect(readTags(tag(frame('TIT2', latin('Hello'))).slice(0, 18))).toEqual({})
  })
  it('understands genre styles', () => {
    expect(['Rock', '17', '(4)Eurodisco', '', '999'].map(genreName)).toEqual(['Rock', 'Rock', 'Eurodisco', undefined, undefined])
  })
})

describe('the road', () => {
  const line: LngLat[] = [[0, 0], [0.01, 0], [0.01, 0.01], [0.03, 0.01]]
  it('finds points and stretches by share of the length', () => {
    const path = along(line)
    expect(path.at(0)).toEqual([0, 0])
    expect(path.at(1)).toEqual([0.03, 0.01])
    expect(path.at(0.25)[0]).toBeCloseTo(0.01, 4)
    expect(path.slice(0, 1)).toEqual([[0, 0], ...line.slice(1, -1), [0.03, 0.01]])
    const parts = [path.slice(0, 0.3), path.slice(0.3, 0.6), path.slice(0.6, 1)].map((p) => along(p).metres)
    expect(parts.reduce((a, b) => a + b)).toBeCloseTo(path.metres, 1)
    expect(parts[0]).toBeCloseTo(path.metres * 0.3, 1)
  })
  it('faces the way it goes', () => {
    expect(along([[0, 0], [0, 0.1]]).bearing(0.5)).toBeCloseTo(0, 1)
    expect(along([[0, 0], [0.1, 0]]).bearing(0.99)).toBeCloseTo(90, 1)
  })
  it('gives neighbouring songs different colours, and calms down on long trips', () => {
    for (const songs of [2, 7, 24]) {
      const colours = roadColours(songs)
      expect(colours).toHaveLength(songs)
      colours.slice(1).forEach((c, i) => expect(c).not.toBe(colours[i]))
    }
    const long = roadColours(136)
    expect(long.slice(1).filter((c, i) => c !== long[i])).toHaveLength(23)
    const driving = roadColours(136, 50)
    expect(new Set(driving.slice(46, 55)).size).toBe(5)
    expect(driving[20]).toBe(long[20])
    // After a new route the song playing is first in line, and keeps its colour.
    expect(roadColours(5, 0, 3)[0]).toBe(roadColours(8)[3])
    for (const c of driving) expect(contrast(c, inkOn(c)), c).toBeGreaterThanOrEqual(4.5)
  })
  it('picks two places that divide the trip evenly', () => {
    const stop = (at: number) => ({ name: String(at), song: Math.round(at * 10), at })
    expect(signStops([0.1, 0.3, 0.5, 0.7, 0.9].map(stop)).map((s) => s.at)).toEqual([0.3, 0.7])
    expect(signStops([0.8, 0.85, 0.9].map(stop)).map((s) => s.at)).toEqual([0.8, 0.85])
    expect(signStops([])).toEqual([])
  })
  it('keeps map labels readable in every colour set', () => {
    for (const t of MAP_THEMES) expect(contrast(t.bg, t.text), t.name).toBeGreaterThanOrEqual(4)
  })
})

describe('song boxes', () => {
  const page = { x: 0, y: 0, w: 390, h: 560 }
  const size = { w: 132, h: 40 }
  const apart = (a: Rect, b: Rect) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y
  const check = (road: Point[], count: number, keepClear: Rect[] = []) => {
    const points = Array.from({ length: count }, (_, i) => road[Math.floor((i / count) * road.length)])
    const boxes = placeBoxes(points, points.map(() => size), road, keepClear, page).filter((b) => b !== null)
    for (const [i, box] of boxes.entries()) {
      expect(box.x >= 0 && box.y >= 0 && box.x + box.w <= 390 && box.y + box.h <= 560).toBe(true)
      for (const other of [...boxes.slice(i + 1), ...keepClear]) expect(apart(box, other)).toBe(true)
    }
    return boxes.length
  }
  const line = (a: Point, b: Point) => Array.from({ length: 80 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 79, y: a.y + ((b.y - a.y) * i) / 79 }))

  it('fits boxes round flat, tall and diagonal roads without overlaps', () => {
    expect(check(line({ x: 50, y: 280 }, { x: 340, y: 290 }), 4)).toBe(4)
    expect(check(line({ x: 195, y: 530 }, { x: 190, y: 110 }), 6)).toBe(6)
    expect(check(line({ x: 40, y: 500 }, { x: 350, y: 120 }), 6, [{ x: 0, y: 0, w: 70, h: 70 }])).toBe(6)
  })
  it('leaves a box out when there is no room', () => {
    expect(check(line({ x: 180, y: 280 }, { x: 200, y: 285 }), 40)).toBeLessThan(40)
  })
  it('keeps a box where it was when that still works', () => {
    const road = line({ x: 50, y: 280 }, { x: 340, y: 290 })
    const [first] = placeBoxes([road[40]], [size], road, [], page)
    const [again] = placeBoxes([road[40]], [size], road, [], page, [{ x: 20, y: -120 }])
    expect(first).not.toBeNull()
    expect([again!.x - road[40].x, again!.y - road[40].y].map(Math.round)).toEqual([20, -120])
  })
  it('chooses the first song, songs after breaks, then an even spread', () => {
    expect(pickSongs(4, [], 6)).toEqual([0, 1, 2, 3])
    const chosen = pickSongs(139, [34, 69, 104], 8)
    expect(chosen).toHaveLength(8)
    expect(chosen).toEqual(expect.arrayContaining([0, 35, 70, 105]))
  })
})

describe('the iPhone card', () => {
  const about = { to: 'Here', meta: '5 min', walking: false, hyper: false, who: 'cat', theme: 'auto' as const }
  it('has one coloured song for each on the card, with or without music', () => {
    const plan = planTrip(library, 23 * MIN, 'fit')
    const count = plan.songs.length
    const card = cardOf({ ...about, count, plan, colours: roadColours(count) })
    expect(card.songs).toHaveLength(count)
    expect(card.songs[0]).toEqual({ title: plan.songs[0].title, seconds: Math.round(plan.songs[0].ms / 1000), colour: '#d6336c' })
    expect(cardOf({ ...about, count: 3, plan: null, colours: roadColours(3) }).songs.map((s) => s.title)).toEqual(['Song 1', 'Song 2', 'Song 3'])
  })
  it('sends a short line that still starts and ends in the right place', () => {
    const line = lineOf(along([[0, 0], [0.5, 0.2], [1, 1]]))
    expect(line).toHaveLength(400)
    expect([line[0], line[399]]).toEqual([[0, 0], [1, 1]])
  })
})

describe('other maps', () => {
  it('splits the road into one stretch per colour, up to where it is drawn', () => {
    const path = along([[0, 0], [0.03, 0]])
    const all = bandsOf(path, [0.25, 0.5, 0.75], ['a', 'a', 'b', 'c'])
    expect(all.map((b) => b.colour)).toEqual(['a', 'b', 'c'])
    expect(all[2].coords.at(-1)).toEqual([0.03, 0])
    expect(bandsOf(path, [0.25, 0.5, 0.75], ['a', 'a', 'b', 'c'], 0.6).map((b) => b.colour)).toEqual(['a', 'b'])
  })
  it('turns Yandex world positions into screen points, north up, inside the margins', () => {
    const none = { top: 0, right: 0, bottom: 0, left: 0 }
    expect(screenFrom({ x: 0, y: 0 }, { x: 0, y: 0 }, 1, { w: 400, h: 800 }, none)).toEqual({ x: 200, y: 400 })
    // At zoom 1 the world is 512 pixels wide, so one unit of its -1 to 1 range is 256.
    expect(screenFrom({ x: 0.5, y: 0.25 }, { x: 0, y: 0 }, 1, { w: 400, h: 800 }, none)).toEqual({ x: 328, y: 336 })
    expect(screenFrom({ x: 0, y: 0 }, { x: 0, y: 0 }, 5, { w: 400, h: 800 }, { top: 100, right: 0, bottom: 300, left: 0 })).toEqual({ x: 200, y: 300 })
  })
  it('asks Google for driving with traffic and walking without, and reads the answer', async () => {
    const sent: { headers: Record<string, string>; body: Record<string, unknown> }[] = []
    vi.stubGlobal('fetch', async (_: string, init: { headers: Record<string, string>; body: string }) => {
      sent.push({ headers: init.headers, body: JSON.parse(init.body) })
      return new Response(JSON.stringify({ routes: [{ duration: '754s', distanceMeters: 4200, polyline: { geoJsonLinestring: { coordinates: [[1, 2], [3, 4]] } } }] }))
    })
    const signal = new AbortController().signal
    expect(await fetchGoogleRoute('drive', [1, 2], [3, 4], 'k', signal)).toEqual({ ms: 754_000, metres: 4200, line: [[1, 2], [3, 4]] })
    await fetchGoogleRoute('walk', [1, 2], [3, 4], 'k', signal)
    expect(sent[0].headers['X-Goog-Api-Key']).toBe('k')
    expect(sent.map((s) => [s.body.travelMode, s.body.routingPreference])).toEqual([['DRIVE', 'TRAFFIC_AWARE'], ['WALK', undefined]])
    expect(sent[0].body.origin).toEqual({ location: { latLng: { latitude: 2, longitude: 1 } } })
    vi.stubGlobal('fetch', async () => new Response('no', { status: 403 }))
    await expect(fetchGoogleRoute('drive', [1, 2], [3, 4], 'k', signal)).rejects.toThrow('Google directions')
    vi.unstubAllGlobals()
  })
})
