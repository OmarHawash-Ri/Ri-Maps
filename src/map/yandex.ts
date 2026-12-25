/// <reference types="@yandex/ymaps3-types" />
import type { LngLat as YLngLat, YMapFeature as Feature, YMapMarker as Marker, DrawingStyle } from '@yandex/ymaps3-types'
import type { LngLat } from '../geo'
import { boundsOf, centred, emitter, type EngineOptions, loadScript, type MapEngine, type Padding, type Point } from './types'

let loading: Promise<void> | null = null
let usedKey = ''

function load(key: string): Promise<void> {
  // The library keeps the first key it was given, so another key needs a fresh page. The trip is saved.
  if (loading && usedKey !== key) {
    location.reload()
    return new Promise(() => {})
  }
  usedKey = key
  loading ??= loadScript(`https://api-maps.yandex.ru/v3/?${new URLSearchParams({ apikey: key, lang: 'en_US' })}`, 'Yandex Maps')
    .then(() => ymaps3.ready)
    .catch((e) => {
      loading = null
      throw e
    })
  return loading
}

/** Screen position of a world position (-1 to 1, north up), for a map with no tilt or turn. */
export function screenFrom(world: Point, centre: Point, zoom: number, size: { w: number; h: number }, margin: Padding): Point {
  const scale = 2 ** (zoom + 7)
  const middle = { x: margin.left + (size.w - margin.left - margin.right) / 2, y: margin.top + (size.h - margin.top - margin.bottom) / 2 }
  return { x: middle.x + (world.x - centre.x) * scale, y: middle.y - (world.y - centre.y) * scale }
}

export async function createYandex(box: HTMLElement, { theme, key }: EngineOptions): Promise<MapEngine> {
  await load(key)
  const events = emitter()
  const holder = document.createElement('div')
  holder.className = 'holder'
  box.append(holder)

  const map = new ymaps3.YMap(holder, { location: { center: [10, 30], zoom: 2 }, theme: theme.dark ? 'dark' : 'light' })
  map.addChild(new ymaps3.YMapDefaultSchemeLayer({}))
  map.addChild(new ymaps3.YMapDefaultFeaturesLayer({}))

  let margin: Padding = { top: 0, right: 0, bottom: 0, left: 0 }
  let settle: ReturnType<typeof setTimeout> | undefined
  map.addChild(
    new ymaps3.YMapListener({
      onUpdate: () => {
        events.emit('move')
        clearTimeout(settle)
        settle = setTimeout(() => events.emit('settle'), 180)
      },
      onActionStart: (action) => {
        if (action.type === 'drag') events.emit('drag')
      },
    }),
  )

  let lines: Feature[] = []
  const stroke = (colour: string, width: number): DrawingStyle => ({ stroke: [{ color: colour, width }] })

  return {
    project(p) {
      const world = map.projection.toWorldCoordinates(p as YLngLat)
      const centre = map.projection.toWorldCoordinates(map.center as YLngLat)
      return screenFrom(world, centre, map.zoom, { w: box.clientWidth, h: box.clientHeight }, margin)
    },
    size: () => ({ w: box.clientWidth, h: box.clientHeight }),
    placeAt(p) {
      // The other way round of `project`: how far the point is from where the middle of the world view lands.
      const centre = map.projection.toWorldCoordinates(map.center as YLngLat)
      const size = { w: box.clientWidth, h: box.clientHeight }
      const [zero, one] = [screenFrom(centre, centre, map.zoom, size, margin), screenFrom({ x: centre.x + 1, y: centre.y + 1 }, centre, map.zoom, size, margin)]
      const at = map.projection.fromWorldCoordinates({ x: centre.x + (p.x - zero.x) / (one.x - zero.x), y: centre.y + (p.y - zero.y) / (one.y - zero.y) })
      return [at[0], at[1]]
    },
    on: events.on,
    setRoute(bands) {
      lines.forEach((l) => map.removeChild(l))
      const all = [
        ...(bands.length ? [{ coords: bands.flatMap((b) => b.coords), style: stroke(theme.dark ? '#ffffff' : '#0f1720', 14) }] : []),
        ...bands.map((b) => ({ coords: b.coords, style: stroke(b.colour, 9) })),
      ]
      lines = all.map((l) => {
        const feature = new ymaps3.YMapFeature({ geometry: { type: 'LineString', coordinates: l.coords as YLngLat[] }, style: l.style })
        map.addChild(feature)
        return feature
      })
    },
    pin(element, at) {
      let position = at
      const marker: Marker = new ymaps3.YMapMarker({ coordinates: at as YLngLat }, centred(element))
      map.addChild(marker)
      return {
        move(to: LngLat) {
          position = to
          marker.update({ coordinates: to as YLngLat })
        },
        at: () => position,
        remove: () => void map.removeChild(marker),
      }
    },
    fit(points, padding, animate) {
      const [sw, ne] = boundsOf(points)
      margin = padding
      map.update({ margin: [padding.top, padding.right, padding.bottom, padding.left] })
      const tiny = ne[0] - sw[0] < 0.004 && ne[1] - sw[1] < 0.004
      map.setLocation(
        tiny
          ? { center: [(sw[0] + ne[0]) / 2, (sw[1] + ne[1]) / 2], zoom: 16, duration: animate ? 700 : 0 }
          : { bounds: [sw as YLngLat, ne as YLngLat], duration: animate ? 700 : 0 },
      )
    },
    follow: (view, animate) => map.setLocation({ center: view.center as YLngLat, zoom: view.zoom, duration: animate ? 900 : 0 }),
    look: (at, zoom) => map.setLocation({ center: at as YLngLat, zoom }),
    setTheme(next) {
      theme = next
      map.update({ theme: next.dark ? 'dark' : 'light' })
    },
    destroy() {
      clearTimeout(settle)
      map.destroy()
      holder.remove()
    },
  }
}
