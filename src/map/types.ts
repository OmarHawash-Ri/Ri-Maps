import type { LngLat } from '../geo'
import type { MapTheme } from '../mapThemes'

export type Provider = 'ri' | 'apple' | 'google' | 'yandex'
export interface Point { x: number; y: number }
export interface Padding { top: number; right: number; bottom: number; left: number }
/** A stretch of the road in one colour. */
export interface Band { coords: LngLat[]; colour: string }
export interface Pin { move(at: LngLat): void; at(): LngLat; remove(): void }
export interface Camera3d { center: LngLat; zoom: number; pitch: number; bearing: number }

/** What the trip needs from a map, whoever draws it. */
export interface MapEngine {
  /** Where a place is on screen, in pixels from the map's top left. Null until the map is ready. */
  project(p: LngLat): Point | null
  size(): { w: number; h: number }
  /** The place under a point of the map. Null until the map is ready. */
  placeAt(p: Point): LngLat | null
  /** For a map that is touched without the page knowing: where a finger was held. */
  held?(fn: (at: LngLat) => void): () => void
  /** move: while the view changes. settle: when it stops. drag: the traveller moved it by hand. */
  on(event: 'move' | 'settle' | 'drag', fn: () => void): () => void
  setRoute(bands: Band[]): void
  pin(element: HTMLElement, at: LngLat): Pin
  fit(points: LngLat[], padding: Padding, animate: boolean): void
  follow(view: Camera3d, animate: boolean): void
  look(at: LngLat, zoom: number): void
  setTheme(theme: MapTheme): void
  /** Only Ri's own map can fly along the route. */
  flight?: { view(): Camera3d; jump(view: Camera3d): void }
  destroy(): void
}

export interface EngineOptions { theme: MapTheme; key: string; traffic: boolean }

export function emitter() {
  const lists = { move: new Set<() => void>(), settle: new Set<() => void>(), drag: new Set<() => void>() }
  return {
    on(event: keyof typeof lists, fn: () => void) {
      lists[event].add(fn)
      return () => void lists[event].delete(fn)
    },
    emit: (event: keyof typeof lists) => lists[event].forEach((fn) => fn()),
  }
}

export function boundsOf(points: LngLat[]): [LngLat, LngLat] {
  const lng = points.map((p) => p[0])
  const lat = points.map((p) => p[1])
  return [[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]]
}

/** A wrapper that centres an element on its place, since each map anchors its own differently. */
export function centred(element: HTMLElement): HTMLDivElement {
  const box = document.createElement('div')
  box.className = 'centred'
  box.append(element)
  return box
}

export function loadScript(src: string, what: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      script.remove()
      reject(new Error(`${what} did not load. Check the key and your connection`))
    }
    const timer = setTimeout(fail, 15_000)
    script.src = src
    script.async = true
    script.onload = () => {
      clearTimeout(timer)
      resolve()
    }
    script.onerror = () => {
      clearTimeout(timer)
      fail()
    }
    document.head.append(script)
  })
}
