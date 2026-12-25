import { describe, expect, it, vi } from 'vitest'
import type { Track } from './engine'
import { along, mixPlaces, progressOn, readRoute, retraced, searchPlaces, thin, type LngLat } from './geo'
import { remember, when } from './memories'
import { carryOn, lineUp, planOf, retime, startOf } from './ride'
import { ahead, announce, roadAt, sayDistance, sayTurn, songCue, type Step, type Turn } from './turns'

const song = (id: string, s: number): Track => ({ id, title: id, artist: '', ms: s * 1000 })
const songs = [song('a', 200), song('b', 200), song('c', 200)]
const step = (type: string, modifier: string, name: string, coordinates: LngLat[], extra: Partial<Step['maneuver']> = {}): Step =>
  ({ name, distance: 100, geometry: { coordinates }, maneuver: { type, modifier, ...extra } })

describe('songs on the move', () => {
  it('keeps spare songs behind the trip, and never shows them', () => {
    const line = lineUp(songs, [...songs, song('d', 100)])
    expect(line).toHaveLength(15)
    expect(line[3].id).toBe('d')
    expect(planOf(line, 600_000).songs.map((s) => s.id)).toEqual(['a', 'b', 'c'])
  })
  it('a skip ends the song where you are and brings the next ones forward', () => {
    const line = retime(lineUp(songs, [song('d', 300)]), 1, 50_000)
    expect(startOf(line, 1)).toBe(50_000)
    expect(startOf(line, 2)).toBe(250_000)
    expect(planOf(line, 600_000).songs.map((s) => s.id)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('a skipped song gets its length back when it is played again', () => {
    const line = retime(retime(songs, 2, 210_000), 1, 220_000)
    expect(line.map((s) => s.ms)).toEqual([220_000, 200_000, 200_000])
  })
  it('two skips between looks still add up', () => {
    expect(startOf(retime(songs, 2, 30_000), 2)).toBe(30_000)
  })
  it('a new route carries on in the middle of the song', () => {
    const line = carryOn(songs, 1, 80_000)
    expect(line.map((s) => [s.id, s.ms])).toEqual([['b', 80_000], ['c', 200_000]])
    expect(planOf(line, 60_000).songs).toHaveLength(1)
  })
})

describe('turns', () => {
  const route = readRoute({ duration: 100, distance: 300, legs: [{ steps: [
    step('depart', 'left', 'First Road', [[0, 0], [0, 0.01]]),
    step('new name', 'straight', 'Second Road', [[0, 0.01], [0, 0.02]]),
    step('turn', 'left', 'Third Road', [[0, 0.02], [-0.01, 0.02]]),
    step('roundabout', 'right', 'Fourth Road', [[-0.01, 0.02], [-0.01, 0.021]], { exit: 2 }),
    step('arrive', 'right', '', [[-0.01, 0.021], [-0.01, 0.021]]),
  ] }] })
  const turns = route.turns!
  it('reads what matters from the route, at the right place along it', () => {
    expect(turns.map((t) => t.type)).toEqual(['depart', 'turn', 'roundabout', 'arrive'])
    expect(turns[1].m).toBeCloseTo(along([[0, 0], [0, 0.02]]).metres, 0)
    expect(turns[3].m).toBeCloseTo(along(route.line).metres, 3)
    expect(roadAt(turns, 2500)).toBe('Third Road')
  })
  it('says them plainly', () => {
    expect(turns.map(sayTurn).slice(1)).toEqual(['turn left onto Third Road', 'at the roundabout, take the second exit onto Fourth Road', 'you arrive, on the right'])
    expect([40, 310, 1020, 5200].map((m) => sayDistance(m, false))).toEqual(['40 metres', '300 metres', 'one kilometre', '5 kilometres'])
    expect(sayDistance(800, true)).toBe('half a mile')
  })
  it('announces each turn from far, near and as it comes, once each', () => {
    const said = new Set<string>()
    const heard = [0, 1200, 1250, 1950, 2000, 2190, 2200].flatMap((m) => announce(turns, m, 14, 'drive', false, said) ?? [])
    expect(heard).toEqual(['In one kilometre, turn left onto Third Road', 'In 200 metres, turn left onto Third Road', 'Turn left onto Third Road'])
    expect(ahead(turns, 2300)?.turn.type).toBe('roundabout')
  })
  it('does not go back to an earlier call when the position wobbles', () => {
    const said = new Set<string>()
    expect(announce(turns, 2190, 14, 'drive', false, said)).toMatch(/^Turn left/)
    expect(announce(turns, 2100, 14, 'drive', false, said)).toBeNull()
  })
  it('places a turn in the music', () => {
    const plan = planOf(songs, 600_000)
    expect(songCue(plan, 205 / 600)).toEqual({ text: 'as “b” starts', aloud: true })
    expect(songCue(plan, 195 / 600)).toEqual({ text: 'as “a” ends', aloud: true })
    expect(songCue(plan, 300 / 600)).toEqual({ text: '1:40 into “b”', aloud: false })
    const turn: Turn = { m: 1000, type: 'turn', side: 'left', road: 'X' }
    expect(announce([turn], 800, 10, 'drive', false, new Set(), () => songCue(plan, 205 / 600))).toBe('In 200 metres, turn left onto X, as b starts')
  })
})

describe('finding places', () => {
  const place = (name: string, detail: string, at: LngLat) => ({ name, detail, at })
  const paris = place('Paris', 'France', [2.35, 48.85])
  const local = [place('Paris', 'Potsdam', [13.1, 52.4]), place('Pariser Platz', 'Berlin', [13.38, 52.52]), place('Pariser Straße', 'Berlin', [13.32, 52.5])]
  it('puts the city that was typed before the streets named after it', () => {
    expect(mixPlaces('paris', local, [paris, place('Paris', 'Texas', [-95, 33])]).map((p) => p.detail)).toEqual(['France', 'Potsdam', 'Berlin', 'Texas', 'Berlin'])
  })
  it('keeps what is near first while a word is half typed', () => {
    expect(mixPlaces('par', local, [paris]).map((p) => p.detail)).toEqual(['Potsdam', 'Berlin', 'France', 'Berlin'])
  })
  it('finds cities elsewhere when the first service is down', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(new URL(url).host)
      if (url.includes('photon')) throw new TypeError('refused')
      return new Response(JSON.stringify({ results: [{ name: 'Paris', admin1: 'Île-de-France', country: 'France', longitude: 2.35, latitude: 48.85 }] }))
    })
    expect(await searchPlaces('Paris', [13.4, 52.5], new AbortController().signal)).toEqual([{ name: 'Paris', detail: 'Île-de-France, France', at: [2.35, 48.85], city: 'Paris', kind: 'city' }])
    expect(asked).toContain('geocoding-api.open-meteo.com')
    vi.unstubAllGlobals()
  })
  it('lists the city you are in once', () => {
    const berlin = place('Berlin', 'Germany', [13.395, 52.517])
    expect(mixPlaces('Berlin', [place('Berlin', 'Mitte, Germany', [13.4, 52.52]), local[1]], [berlin])).toEqual([berlin, local[1]])
  })
})

describe('where you are', () => {
  // Up a divided road, round, and back down 15 m to the side.
  const line: LngLat[] = [[0, 0], [0, 0.0135], [0.000135, 0.0135], [0.000135, 0]]
  it('stays on the right side of a road that doubles back', () => {
    const at: LngLat = [0.00008, 0.0018]
    expect(progressOn(line, at).fraction).toBeGreaterThan(0.9)
    expect(progressOn(line, at, 0.05).fraction).toBeCloseTo(0.066, 2)
  })
  it('finds you again after a tunnel', () => {
    expect(progressOn(line, [0, 0.012], 0.05).fraction).toBeCloseTo(0.44, 2)
  })
})

describe('the shape of a route', () => {
  it('thins a line without moving it', () => {
    const line: LngLat[] = Array.from({ length: 200 }, (_, i) => [i / 10_000, i < 100 ? 0 : (i - 100) / 10_000])
    expect(thin(line, 2)).toHaveLength(3)
  })
  it('knows a dead end from a loop', () => {
    expect(retraced([[0, 0], [0.02, 0], [0.02, 0.02]])).toBe(0)
    expect(retraced([[0, 0], [0.02, 0], [0.02, 0.02], [0.02, 0], [0.04, 0]])).toBeGreaterThan(0.3)
  })
})

describe('streets that remember', () => {
  it('counts the same song on the same street, newest first', () => {
    const heard = { title: 'a', artist: 'x', colour: '#000000', street: 'King’s Road', line: Array.from({ length: 90 }, (_, i) => [i, i] as LngLat) }
    const list = remember(remember(remember([], heard, 1), { ...heard, street: 'Elm' }, 2), heard, 3)
    expect(list.map((m) => [m.street, m.times])).toEqual([['King’s Road', 2], ['Elm', 1]])
    expect(list[0].line).toHaveLength(24)
    expect(list[0].line[23]).toEqual([89, 89])
  })
  it('says when in words', () => {
    const now = new Date(2026, 11, 25, 9).getTime()
    expect(when(now - 3600_000, now)).toBe('today')
    expect(when(new Date(2026, 11, 24, 23).getTime(), now)).toBe('yesterday')
    expect(when(new Date(2026, 11, 22).getTime(), now)).toBe('on Tuesday')
  })
})
