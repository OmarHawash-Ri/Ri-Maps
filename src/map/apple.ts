import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { LngLat } from '../geo'
import { type Band, emitter, type EngineOptions, type MapEngine, type Padding, type Point } from './types'

/** Apple's map, drawn by the iPhone app underneath the page. See iphone/Sources/RiMaps/AppleMap.swift. */
export interface Camera { lng: number; lat: number; x: number; y: number; ex: number; ey: number }
interface NativeMap {
  show(): Promise<void>
  hide(): Promise<void>
  layout(options: { frame: number[]; covers: number[][] }): Promise<void>
  style(options: { dark: boolean; traffic: boolean }): Promise<void>
  route(options: { bands: Band[]; casing: string }): Promise<void>
  fit(options: { points: LngLat[]; padding: number[]; animate: boolean }): Promise<void>
  look(options: { at: LngLat; zoom: number }): Promise<void>
  follow(options: { at: LngLat; zoom: number; bearing: number; animate: boolean }): Promise<void>
  addListener(event: 'camera' | 'settle' | 'drag', fn: (camera: Camera) => void): Promise<PluginListenerHandle>
  addListener(event: 'hold', fn: (at: { lng: number; lat: number }) => void): Promise<PluginListenerHandle>
}

const Native = registerPlugin<NativeMap>('NativeMap')
export const appleAvailable = Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('NativeMap')

const worldX = (lng: number) => (lng + 180) / 360
const worldY = (lat: number) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2

/** Where a place lands on screen, from what the native map last said about its view. Holds while the map is flat. */
export function screenOf({ lng, lat, x, y, ex, ey }: Camera, at: LngLat): Point {
  let east = worldX(at[0]) - worldX(lng)
  east -= Math.round(east) // the short way round the world
  const south = worldY(at[1]) - worldY(lat)
  return { x: x + east * ex - south * ey, y: y + east * ey + south * ex }
}

/** Everything that lies on top of the map and should be touched instead of it. */
const COVERS = '.panel, .head, .turn, .recentre, .tabs, .memory-pin, .point-card, .tip, .map-tools > *, .song-box:not(.song-box--none), .mover-button'

/** A road across a country has tens of thousands of points, more than Apple's map can draw smoothly. */
export function lighten(bands: Band[], most = 1500): Band[] {
  const every = Math.ceil(bands.reduce((n, b) => n + b.coords.length, 0) / most)
  if (every <= 1) return bands
  return bands.map((b) => ({ colour: b.colour, coords: b.coords.filter((_, i) => i % every === 0 || i === b.coords.length - 1) }))
}

export async function createApple(box: HTMLElement, { theme, traffic }: EngineOptions): Promise<MapEngine> {
  const events = emitter()
  let camera: Camera | null = null
  let dark = theme.dark

  const layer = document.createElement('div')
  layer.className = 'apple-pins'
  box.append(layer)
  const pins = new Set<{ holder: HTMLElement; at: LngLat }>()
  const place = ({ holder, at }: { holder: HTMLElement; at: LngLat }) => {
    const p = camera ? screenOf(camera, at) : { x: -100, y: -100 }
    holder.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`
  }

  const listening = await Promise.all([
    Native.addListener('camera', (next) => {
      camera = next
      pins.forEach(place)
      events.emit('move')
    }),
    Native.addListener('settle', (next) => {
      camera = next
      pins.forEach(place)
      events.emit('settle')
    }),
    Native.addListener('drag', () => events.emit('drag')),
  ])

  const corners = (el: Element) => {
    const r = el.getBoundingClientRect()
    return [r.x, r.y, r.width, r.height].map(Math.round)
  }
  let sent = ''
  const layout = () => {
    // An open sheet covers everything. So does typing: the keyboard shifts the page, and the list of places must not let taps through.
    const everything = document.querySelector('dialog[open]') || document.activeElement?.matches('input, textarea')
    const covers = everything ? [[0, 0, innerWidth, innerHeight]] : [...document.querySelectorAll(COVERS)].map(corners)
    const next = { frame: corners(box), covers }
    const now = JSON.stringify(next)
    if (now === sent) return Promise.resolve()
    sent = now
    return Native.layout(next)
  }
  let queued = 0
  const soon = () => {
    queued ||= requestAnimationFrame(() => {
      queued = 0
      void layout()
    })
  }

  await Native.show()
  await Native.style({ dark, traffic })
  await layout()

  const changes = new MutationObserver(soon)
  changes.observe(document.body, { subtree: true, childList: true, attributes: true })
  const sizes = new ResizeObserver(soon)
  sizes.observe(box)
  sizes.observe(document.body)
  const moments = ['scroll', 'resize', 'transitionend', 'animationend', 'sheet', 'focusin', 'focusout']
  moments.forEach((m) => addEventListener(m, soon, true))
  // In case something moved without telling anyone.
  const check = setInterval(soon, 500)

  let drawing = 0
  return {
    project: (p) => (camera ? screenOf(camera, p) : null),
    size: () => ({ w: box.clientWidth, h: box.clientHeight }),
    placeAt: () => null, // the page never feels a finger on this map; `held` tells
    held(fn) {
      const listener = Native.addListener('hold', ({ lng, lat }) => fn([lng, lat]))
      return () => void listener.then((l) => l.remove())
    },
    on: events.on,
    setRoute(bands) {
      // The road is drawn whole, once it stops changing: Apple's map redraws a line from scratch.
      clearTimeout(drawing)
      drawing = window.setTimeout(() => void Native.route({ bands: lighten(bands), casing: dark ? '#0f1720' : '#ffffff' }), bands.length ? 60 : 0)
    },
    pin(element, at) {
      const holder = document.createElement('div')
      holder.append(element)
      layer.append(holder)
      const pin = { holder, at }
      pins.add(pin)
      place(pin)
      return {
        move(to) {
          pin.at = to
          place(pin)
        },
        at: () => pin.at,
        remove() {
          pins.delete(pin)
          holder.remove()
        },
      }
    },
    fit: (points, { top, right, bottom, left }: Padding, animate) => void layout().then(() => Native.fit({ points, padding: [top, right, bottom, left], animate })),
    follow: ({ center, zoom, bearing }, animate) => void Native.follow({ at: center, zoom, bearing, animate }),
    look: (at, zoom) => void Native.look({ at, zoom }),
    setTheme(next) {
      dark = next.dark
      void Native.style({ dark, traffic })
    },
    destroy() {
      clearInterval(check)
      clearTimeout(drawing)
      cancelAnimationFrame(queued)
      changes.disconnect()
      sizes.disconnect()
      moments.forEach((m) => removeEventListener(m, soon, true))
      listening.forEach((l) => void l.remove())
      layer.remove()
      void Native.hide()
    },
  }
}
