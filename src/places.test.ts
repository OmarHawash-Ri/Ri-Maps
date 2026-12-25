import { afterEach, describe, expect, it, vi } from 'vitest'
import { coverless, findCovers, unborrow, wear, type Covers } from './covers'
import { fetchThrough, mapLinks, readRoute, type LngLat, type Place } from './geo'
import { bestOrder, newHalt, nextStay, staysMs, stayName } from './halts'
import type { Music } from './MusicPicker'
import { pointLink, readPoint } from './point'
import { readPicture } from './tags'
import { announce, sayTurn } from './turns'

afterEach(() => vi.unstubAllGlobals())
const still = new AbortController().signal
const place = (name: string, at: LngLat): Place => ({ name, detail: '', at })

describe('a shared point', () => {
  it('comes back as it was sent', () => {
    const cafe = place('Café & Bar #1', [-0.12761, 51.50719])
    const link = pointLink(cafe, 'https://rimaps.app/app/')
    expect(link.startsWith('https://rimaps.app/app/#point=51.50719')).toBe(true)
    expect(readPoint(new URL(link).hash)).toMatchObject({ name: 'Café & Bar #1', at: [-0.12761, 51.50719] })
  })
  it('works without a name, and ignores nonsense', () => {
    expect(readPoint('#point=10,20')).toMatchObject({ name: 'Dropped point', at: [20, 10] })
    for (const bad of ['', '#playlist=x', '#point=99,20', '#point=10,200', '#point=a,b', '#point=10', '#point=1e5,2']) expect(readPoint(bad)).toBeNull()
    expect(readPoint(`#point=1,2&name=${'x'.repeat(500)}`)!.name.length).toBe(80)
  })
})

describe('stops', () => {
  it('finds the shortest order, and leaves a good one alone', () => {
    const [a, b, c] = [1, 2, 3].map((n) => ({ at: [n, 0] as LngLat }))
    expect(bestOrder([0, 0], [c, a, b], [4, 0])).toEqual([a, b, c])
    // There and back again, either way round is as short: it stays as it was given.
    expect(bestOrder([0, 0], [b, a], [0, 0]).map((h) => h.at)).toEqual([b, a].map((h) => h.at))
  })
  it('counts the time spent there', () => {
    const halts = [newHalt(place('A', [0, 0])), { ...newHalt(place('B', [0, 0])), stay: 60 }]
    expect(staysMs(halts)).toBe(70 * 60_000)
    expect([0, 10, 60].map(stayName)).toEqual(['No wait', '10 min', '1 h'])
    expect(nextStay(60)).toBe(0)
  })
  const step = (type: string, from: LngLat, to: LngLat, name = '') => ({ name, distance: 100, geometry: { coordinates: [from, to] }, maneuver: { type, modifier: 'right' } })
  const osrm = {
    code: 'Ok', waypoints: [{ distance: 1 }, { distance: 1 }, { distance: 1 }],
    routes: [{ duration: 60, distance: 222_640, legs: [
      { steps: [step('depart', [0, 0], [0.5, 0], 'A Road'), step('turn', [0.5, 0], [1, 0], 'B Road'), step('arrive', [1, 0], [1, 0])] },
      { steps: [step('depart', [1, 0], [1.5, 0], 'B Road'), step('turn', [1.5, 0], [2, 0], 'C Road'), step('arrive', [2, 0], [2, 0])] },
    ] }],
  }
  it('knows how far along a stop is, and announces it by name', async () => {
    expect(readRoute(osrm.routes[0] as never).halts![0]).toBeCloseTo(0.5, 3)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(osrm))))
    const way = (await fetchThrough('drive', [place('Home', [0, 0]), place('Café', [1, 0]), place('End', [2, 0])], still))!
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(way.turns!.map((t) => t.type)).toEqual(['depart', 'turn', 'stop', 'turn', 'arrive'])
    const stop = way.turns![2]
    expect(sayTurn(stop)).toBe('you reach Café')
    expect(announce(way.turns!, stop.m - 150, 10, 'drive', false, new Set())).toBe('In 150 metres, you reach Café')
  })
  it('goes leg by leg where the service can’t, and joins the legs', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ code: 'NoRoute' }), { status: 400 })))
    const noRoad = vi.fn(async (a: LngLat, b: LngLat) => ({ ms: 1000, metres: 10, line: [a, b], imagined: [[0, 1]] as [number, number][] }))
    const way = (await fetchThrough('drive', [place('A', [0, 0]), place('B', [1, 0]), place('C', [4, 0])], still, noRoad))!
    expect(noRoad).toHaveBeenCalledTimes(2)
    expect(way.halts![0]).toBeCloseTo(0.25, 3)
    expect(way.ms).toBe(2000)
    expect(await fetchThrough('walk', [place('A', [0, 0]), place('B', [1, 0]), place('C', [4, 0])], still)).toBeNull()
  })
  it('hands the stops to other maps, except the one that knows none', () => {
    const links = mapLinks('drive', [0, 50], [2, 50], [[1, 50], [1.5, 50]])
    const of = (name: string) => links.find((l) => l.name === name)?.url
    expect(new URL(of('Google Maps')!).searchParams.get('waypoints')).toBe('50.000000,1.000000|50.000000,1.500000')
    expect(new URL(of('Yandex Maps')!).searchParams.get('rtext')).toBe('50.000000,0.000000~50.000000,1.000000~50.000000,1.500000~50.000000,2.000000')
    expect(new URL(of('Apple Maps')!).searchParams.getAll('waypoint')).toHaveLength(2)
    expect(of('Waze')).toBeUndefined()
    expect(mapLinks('drive', null, [2, 50]).some((l) => l.name === 'Waze')).toBe(true)
  })
})

describe('covers', () => {
  const song = (id: string, more = {}) => ({ id, title: id, artist: '', ms: 1000, ...more })
  const list = (tracks: Music['tracks']): Music => ({ kind: 'spotify', name: 'Mine', image: 'https://x/playlist.jpg', tracks })
  const spot = (id: string, more = {}) => song(id, { uri: `spotify:track:${id}`, ...more })
  it('asks only for songs that wear the playlist’s cover or none', () => {
    const parts = [list([spot('a', { image: 'https://x/playlist.jpg' }), spot('b'), spot('c', { image: 'https://x/own.jpg' }), spot('d', { looked: true }), song('yt1', { image: 'https://x/playlist.jpg' })])]
    expect(coverless(parts).map((t) => t.id)).toEqual(['a', 'b'])
  })
  it('gives each song its own, remembers those without, and stops when refused', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const id = new URL(new URL(url).searchParams.get('url')!).pathname.split('/').pop()!
      asked.push(id)
      if (id === 'none') return new Response('', { status: 404 })
      return new Response(JSON.stringify({ thumbnail_url: id === 'odd' ? 'https://evil.example/x.jpg' : `https://image-cdn-ak.spotifycdn.com/image/${id}` }))
    }))
    let all: Covers = new Map()
    await findCovers([spot('one'), spot('none'), spot('odd'), spot('one')], still, (c) => { all = new Map([...all, ...c]) })
    expect(asked.sort()).toEqual(['none', 'odd', 'one'])
    expect(all.get('one')).toBe('https://image-cdn-ak.spotifycdn.com/image/one')
    expect([all.get('none'), all.get('odd')]).toEqual([null, null])
    const worn = wear([spot('one'), spot('none', { image: 'https://x/playlist.jpg' })], all)
    expect(worn[1].image).toBeUndefined()
    expect(coverless([list(worn)])).toEqual([])

    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 429 })))
    const none = vi.fn()
    await findCovers(Array.from({ length: 100 }, (_, i) => spot(`s${i}`)), still, none)
    expect(none).not.toHaveBeenCalled()
    expect(vi.mocked(fetch).mock.calls.length).toBeLessThanOrEqual(8)
    expect(unborrow([list([spot('a', { image: 'https://x/playlist.jpg' }), spot('c', { image: 'https://x/own.jpg' })])])[0].tracks.map((t) => t.image)).toEqual([undefined, 'https://x/own.jpg'])
  })
  it('finds the picture inside an MP3 and an M4A', () => {
    const text = (s: string) => [...s].map((c) => c.charCodeAt(0))
    const jpeg = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]
    const apic = [0, ...text('image/jpeg'), 0, 3, 0, ...jpeg]
    const mp3 = [...text('ID3'), 3, 0, 0, 0, 0, 0, 10 + apic.length, ...text('APIC'), 0, 0, 0, apic.length, 0, 0, ...apic, ...Array(40).fill(0)]
    expect([...readPicture(new Uint8Array(mp3).buffer)!]).toEqual(jpeg)
    const size = 16 + jpeg.length
    const m4a = [...Array(20).fill(7), 0, 0, 0, size + 8, ...text('covr'), 0, 0, 0, size, ...text('data'), 0, 0, 0, 13, 0, 0, 0, 0, ...jpeg, ...Array(40).fill(0)]
    expect([...readPicture(new Uint8Array(m4a).buffer)!]).toEqual(jpeg)
    expect(readPicture(new Uint8Array(300).buffer)).toBeNull()
  })
})
