import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import gsap from 'gsap'
import type { LngLat, Path } from './geo'
import { onHold } from './map/hold'
import { calm, journey, useJourney } from './journey'
import { createEngine } from './map'
import type { Band, MapEngine, Padding, Pin, Provider } from './map/types'
import type { Memory } from './memories'
import type { MapTheme } from './mapThemes'
import type { Rect } from './placeBoxes'
import { SongBoxes, type SongBox } from './SongBoxes'
import { CarFromAbove, ShipFromAbove, Traveller } from './Traveller'

export type Camera = 'overview' | 'follow' | 'free'

interface Props {
  provider: Provider
  providerKey: string
  traffic: boolean
  path: Path | null
  /** Parts of it that no road covers. */
  imagined?: [number, number][]
  /** Parts of it on a ship. */
  sea?: [number, number][]
  from: LngLat | null
  /** The start is where the traveller is standing, shown as their own dot. */
  mine: boolean
  to: LngLat | null
  here: LngLat | null
  /** How far along the route the traveller is, 0 to 1. */
  done: number
  /** Metres a second, which sets how much road to show. */
  speed: number
  /** The streets remembered, in place of a trip. */
  memories: { list: Memory[]; chosen: number; onChoose: (index: number) => void } | null
  /** Where to look before there is a trip. */
  home: LngLat | null
  /** The sheet is pulled down to uncover more of the map, which stays as it is. */
  still: boolean
  /** Where each song ends along the route, 0 to 1, and its colour. */
  cuts: number[]
  colours: string[]
  /** Which of those song ends are breaks. */
  breaks: number[]
  theme: MapTheme
  /** The trip screen: a box at each song change, kept clear of what covers the map. */
  trip: { boxes: SongBox[]; /** How far along the stops are. */ halts: number[]; cover: Rect[]; onOpen: () => void } | null
  traveller: string
  walking: boolean
  camera: Camera
  onCamera: (camera: Camera) => void
  onTraveller: () => void
  /** Places to stop at on the way, in order. */
  halts: LngLat[]
  /** A point dropped on the map. */
  point: LngLat | null
  /** The point came from a link, so the map goes to it. */
  goToPoint: boolean
  /** A finger was held on the map. Null while no point can be dropped. */
  onHold: ((at: LngLat) => void) | null
  /** A map from Google or Yandex couldn't be shown. */
  onFault: (message: string) => void
}

const element = (className: string, text = '') => {
  const el = document.createElement('div')
  el.className = className
  el.textContent = text
  return el
}

/** The road as coloured stretches up to a share of its length. */
export function bandsOf(path: Path, cuts: number[], colours: string[], upTo = 1, behind = 0, imagined: [number, number][] = []): Band[] {
  // On long trips neighbouring songs share a shade. Drawing those as one stretch keeps the line whole.
  const spans: { colour: string; start: number; end: number }[] = []
  for (const [i, end] of [...cuts.filter((c) => c < 0.9999), 1].entries()) {
    const colour = colours[i] ?? colours[colours.length - 1]
    const last = spans[spans.length - 1]
    if (last?.colour === colour) last.end = end
    else spans.push({ colour, start: last?.end ?? 0, end })
  }
  const road = dashed(spans, imagined).filter((s) => s.start < upTo && s.end > behind && s.end - s.start > 1e-6)
    .map((s) => ({ colour: s.colour, coords: path.slice(Math.max(s.start, behind), Math.min(s.end, upTo)) }))
  return behind > 0 ? [{ colour: BEHIND, coords: path.slice(0, behind) }, ...road] : road
}

const BEHIND = '#9aa1ad'

interface Span { colour: string; start: number; end: number }
/** Where there is no road in real life, the line is broken into dashes. */
function dashed(spans: Span[], imagined: [number, number][]): Span[] {
  return imagined.reduce((all, [from, to]) => {
    const dash = (to - from) / Math.max(3, Math.round((to - from) * 60))
    return all.flatMap((s) => {
      if (s.end <= from || s.start >= to) return [s]
      const out: Span[] = []
      if (s.start < from) out.push({ ...s, end: from })
      for (let at = from; at < to - 1e-9; at += dash) {
        const [start, end] = [Math.max(s.start, at), Math.min(s.end, at + dash * 0.58)]
        if (end > start) out.push({ ...s, start, end })
      }
      if (s.end > to) out.push({ ...s, start: to })
      return out
    })
  }, spans)
}

const turn = (from: number, to: number, amount: number) => from + ((((to - from) % 360) + 540) % 360 - 180) * amount
const mixNumber = (a: number, b: number, t: number) => a + (b - a) * t

/** What covers the map's edges, as insets in the map's own pixels. */
function insets(map: DOMRect, cover: Rect[]): { padding: Padding; keepClear: Rect[] } {
  const padding = { top: 0, right: 0, bottom: 0, left: 0 }
  const keepClear: Rect[] = []
  for (const c of cover) {
    const local = { x: c.x - map.left, y: c.y - map.top, w: c.w, h: c.h }
    if (local.x + local.w <= 0 || local.y + local.h <= 0 || local.x >= map.width || local.y >= map.height) continue
    keepClear.push(local)
    if (local.y < 100 && local.h < 120) padding.top = Math.max(padding.top, local.y + local.h)
    else if (local.w > map.width * 0.7) padding.bottom = Math.max(padding.bottom, map.height - local.y)
    else padding.left = Math.max(padding.left, local.x + local.w)
  }
  return { padding, keepClear }
}

export function TripMap(props: Props) {
  const { provider, providerKey, traffic, path, imagined, sea, from, mine, to, here, done, home, still, halts, point, goToPoint, cuts, colours, breaks, theme, trip, traveller, walking, camera, onTraveller, speed, memories } = props
  const driving = !trip && here !== null
  // A stop has its own mark, which a dot on top of it would hide.
  const changes = useMemo(() => (trip?.halts.length ? cuts.filter((c) => !trip.halts.some((h) => Math.abs(h - c) < 0.03)) : cuts), [cuts, trip?.halts])
  const onWater = (at: number) => !!sea?.some(([a, b]) => at >= a && at < b)
  const flownOver = useJourney((j) => j.kind === 'fly' && onWater(j.at))
  const sailing = driving ? onWater(done) : flownOver
  // Where there is no road the line is dashed: ships' lanes, and roads that are only imagined.
  const broken = useMemo(() => [...(imagined ?? []), ...(sea ?? [])], [imagined, sea])
  const box = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapEngine | null>(null)
  const [moverEl] = useState(() => element('mover'))
  const mover = useRef<Pin | null>(null)
  const latest = useRef(props)
  latest.current = props
  const [keepClear, setKeepClear] = useState<Rect[]>([])
  // Google's light or dark is fixed once the map exists, so it gets a new map.
  const fixedDark = provider === 'google' && theme.dark

  useEffect(() => {
    let over = false
    let engine: MapEngine | null = null
    createEngine(provider, box.current!, { theme: latest.current.theme, key: providerKey, traffic }, (m) => latest.current.onFault(m)).then(
      (made) => {
        if (over) return made.destroy()
        engine = made
        made.on('drag', () => {
          if (journey.get().kind === 'fly') journey.stop()
          latest.current.onCamera('free')
        })
        setMap(made)
      },
      (e) => !over && latest.current.onFault((e as Error).message),
    )
    return () => {
      over = true
      mover.current?.remove()
      mover.current = null
      setMap(null)
      engine?.destroy()
    }
  }, [provider, providerKey, traffic, fixedDark])

  useEffect(() => map?.setTheme(theme), [map, theme])

  useEffect(() => {
    if (!map) return
    const tell = (at: LngLat | null) => at && latest.current.onHold?.(at)
    return map.held ? map.held(tell) : onHold(box.current!, (p) => tell(map.placeAt(p)))
  }, [map])

  // The road already travelled turns grey, in steps, so the map isn't redrawn every second.
  const step = path ? Math.max(40, path.metres / 300) / path.metres : 1
  const behind = path && driving ? Math.floor(done / step) * step : 0

  // The road, and whoever is travelling it. Both follow the shared clock.
  useEffect(() => {
    if (!map) return
    if (!path || memories) {
      map.setRoute(memories ? memories.list.map((m) => ({ colour: m.colour, coords: m.line })).reverse() : [])
      mover.current?.remove()
      mover.current = null
      return
    }
    mover.current ??= map.pin(moverEl, latest.current.here ?? path.at(0))
    if (!latest.current.here) mover.current.move(path.at(0))

    let drawn = -1
    let start: ReturnType<NonNullable<MapEngine['flight']>['view']> | null = null
    let heading = path.bearing(0)
    const cruise = Math.min(15.5, Math.max(8, 15.5 - Math.log2(Math.max(1, path.metres / 4000)) * 0.95))

    const update = () => {
      const { kind, at } = journey.get()
      const upTo = kind === 'draw' ? at : 1
      if (upTo !== drawn) {
        drawn = upTo
        map.setRoute(bandsOf(path, cuts, colours, Math.max(upTo, 0.0001), behind, broken))
      }
      if (!latest.current.here) mover.current?.move(path.at(kind ? at : 0))
      if (kind !== 'fly' || !map.flight) {
        start = null
        return
      }
      if (!start) {
        start = map.flight.view()
        heading = path.bearing(0)
      }
      heading = turn(heading, path.bearing(at), 0.06)
      const t = Math.min(1, at / 0.07)
      const dive = t * t * (3 - 2 * t)
      const target = path.at(at)
      map.flight.jump({
        center: [mixNumber(start.center[0], target[0], dive), mixNumber(start.center[1], target[1], dive)],
        zoom: mixNumber(start.zoom, cruise, dive),
        pitch: mixNumber(start.pitch, 60, dive),
        bearing: turn(start.bearing, heading, dive),
      })
    }
    update()
    let last = journey.get().kind
    return journey.subscribe(() => {
      update()
      const { kind } = journey.get()
      if (last === 'fly' && kind !== 'fly') latest.current.onCamera('overview')
      last = kind
    })
  }, [map, path, cuts, colours, behind, broken, memories?.list])

  useEffect(() => {
    if (!map) return
    const pins = [from && map.pin(element(mine && !to ? 'me' : 'end-pin'), from), to && map.pin(element('end-pin end-pin--to'), to)]
    return () => pins.forEach((p) => p?.remove())
  }, [map, from, to, mine])

  const haltsKey = halts.join('|')
  useEffect(() => {
    if (!map) return
    const pins = halts.map((at, i) => map.pin(element('halt-pin', String(i + 1)), at))
    return () => pins.forEach((p) => p.remove())
  }, [map, haltsKey])

  useEffect(() => {
    if (!map || !point) return
    const drop = element('drop-pin')
    drop.append(element('drop-shadow'), element('drop-head'))
    const pin = map.pin(drop, point)
    return () => pin.remove()
  }, [map, point])

  // Covers on the streets remembered
  useEffect(() => {
    if (!map || !memories) return
    const pins = memories.list.slice(0, 24).map((m, i) => {
      const pin = document.createElement('button')
      pin.className = 'memory-pin'
      pin.style.setProperty('--colour', m.colour)
      pin.setAttribute('aria-label', `${m.title}, ${m.street || 'on the way'}`)
      if (i === memories.chosen) pin.dataset.chosen = ''
      if (m.image) pin.append(Object.assign(new Image(), { src: m.image, alt: '' }))
      pin.onclick = () => memories.onChoose(i)
      return map.pin(pin, m.line[m.line.length >> 1])
    })
    return () => pins.forEach((p) => p.remove())
  }, [map, memories?.list, memories?.chosen])

  // On the road the car points where it is going, however the map is turned.
  const facing = useRef(0)
  useEffect(() => {
    if (!map || !path || !driving) return void moverEl.style.removeProperty('--turn')
    const aim = () => {
      const from = Math.min(done, 1 - 20 / path.metres)
      const [a, b] = [map.project(path.at(from)), map.project(path.at(from + 20 / path.metres))]
      if (!a || !b || (a.x === b.x && a.y === b.y)) return
      const to = (Math.atan2(b.x - a.x, a.y - b.y) * 180) / Math.PI
      facing.current += ((((to - facing.current) % 360) + 540) % 360) - 180
      moverEl.style.setProperty('--turn', `${facing.current}deg`)
    }
    aim()
    return map.on('move', aim)
  }, [map, path, done, driving])

  // Rest stops on the way
  useEffect(() => {
    if (!map || !path) return
    // On a trip of weeks there would be more signs than road.
    const pins = (breaks.length > 40 ? [] : breaks).map((b) => map.pin(element('rest-pin', 'P'), path.at(cuts[b])))
    return () => pins.forEach((p) => p.remove())
  }, [map, path, cuts, breaks])

  // Glide to each new position instead of jumping.
  useEffect(() => {
    const pin = mover.current
    if (!map || !pin || !here) return
    const [lng, lat] = pin.at()
    const point = { lng, lat }
    const tween = gsap.to(point, { lng: here[0], lat: here[1], duration: calm() ? 0 : 0.9, ease: 'none', onUpdate: () => pin.move([point.lng, point.lat]) })
    return () => void tween.kill()
  }, [map, here])

  // The map changes height between screens, so the view is set again once it has.
  const [frame, setFrame] = useState('')
  useEffect(() => map?.on('settle', () => {
    // While the sheet moves, the map only reaches on underneath it.
    if (!box.current?.closest('[data-moving]')) setFrame(`${map.size().w}x${map.size().h}`)
  }), [map])
  // Looking at one place, the map isn't moved again just because the sheet uncovered more of it.
  const looked = useRef({ at: '', size: '' })

  useEffect(() => {
    const before = looked.current
    looked.current = { at: '', size: '' }
    if (!map || camera === 'free' || journey.get().kind === 'fly') return
    const animate = !calm()
    const look = (place: LngLat, zoom: number) => {
      const now = { at: `${place} ${zoom}`, size: `${map.size().w}x${map.size().h}` }
      const same = before.at === now.at && (still || before.size === now.size)
      looked.current = same ? before : now
      if (!same) map.look(place, zoom)
    }
    const { padding, keepClear: clear } = insets(box.current!.getBoundingClientRect(), trip?.cover ?? [])
    // The map credit sits just above the sheet, so no box goes there either.
    const { w: full, h: down } = map.size()
    setKeepClear(trip ? [...clear, { x: 0, y: down - padding.bottom - 36, w: Math.min(full, 300), h: 36 }] : clear)
    if (point && goToPoint) return look(point, 15)
    if (memories) {
      const near = memories.list[memories.chosen]?.line
      if (near) map.fit(near, { top: 90, right: 60, bottom: 70, left: 60 }, animate)
      return
    }
    if (camera === 'follow' && here && path) {
      // A trip across the world is drawn in broad strokes, so it is watched from higher up.
      const zoom = sailing ? 7.5 : path.metres > 3_000_000 ? 9.5 : walking ? 17.3 : speed > 24 ? 14.8 : speed > 13 ? 15.6 : 16.5
      const bearing = path.bearing(done, walking ? 40 : Math.max(60, speed * 5))
      // The car sits low on the map, with the road ahead above it.
      const perPixel = (Math.cos((here[1] * Math.PI) / 180) * 40_075_016) / (512 * 2 ** zoom)
      const ahead = map.size().h * 0.2 * perPixel
      const way = (bearing * Math.PI) / 180
      const center: LngLat = [here[0] + (Math.sin(way) * ahead) / (111_320 * Math.cos((here[1] * Math.PI) / 180)), here[1] + (Math.cos(way) * ahead) / 110_540]
      map.follow({ center, zoom, pitch: 45, bearing }, animate)
      return
    }
    const points = path ? path.slice(0, 1) : [from, to].filter((p): p is LngLat => !!p)
    if (!points.length) {
      if (home) look(home, 12)
      return
    }
    if (points.length === 1 && !path) {
      look(points[0], 15)
      return
    }
    const { w, h } = map.size()
    const room = { w: Math.max(100, w - padding.left - padding.right), h: Math.max(100, h - padding.top - padding.bottom) }
    // Leave space round the road for the boxes: beside a tall route, above and below a wide one.
    let [across, along] = [40, 40]
    if (trip && path) {
      const lng = points.map((p) => p[0])
      const lat = points.map((p) => p[1])
      const tall = Math.max(...lat) - Math.min(...lat) > (Math.max(...lng) - Math.min(...lng)) * Math.cos((lat[0] * Math.PI) / 180)
      ;[across, along] = [room.w * (tall ? 0.3 : 0.1), room.h * (tall ? 0.08 : 0.22)]
    }
    // While travelling the card overlaps the bottom of the map, so the road stays clear of it.
    const under = trip ? 0 : 32
    map.fit(points, { top: padding.top + along, bottom: padding.bottom + along + under, left: padding.left + across, right: padding.right + across }, animate)
  }, [map, camera, path, from, to, here, done, sailing, walking, home, still, goToPoint && point, trip?.cover, frame, memories?.list, memories?.chosen])

  return (
    <div className="map-wrap">
      <div className="map" ref={box} role="region" aria-label="Trip map" />
      {createPortal(
        <button className="mover-button" onClick={onTraveller} aria-label="Change who is travelling">{sailing ? (driving ? <ShipFromAbove /> : <Traveller who="sailboat" />) : driving && traveller === 'car' ? <CarFromAbove /> : <Traveller who={traveller} />}</button>,
        moverEl,
      )}
      {map && path && trip && <SongBoxes map={map} path={path} boxes={trip.boxes} changes={changes} keepClear={keepClear} onOpen={trip.onOpen} />}
    </div>
  )
}
