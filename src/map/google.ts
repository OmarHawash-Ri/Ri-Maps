/// <reference types="google.maps" />
import type { LngLat } from '../geo'
import type { MapTheme } from '../mapThemes'
import { type Band, boundsOf, centred, emitter, type EngineOptions, loadScript, type MapEngine } from './types'

let loading: Promise<void> | null = null
let usedKey = ''
let refused = false

/** Loads Google's library once. A wrong key is reported through gm_authFailure, after loading. */
function load(key: string, onBadKey: () => void): Promise<void> {
  // Google's library keeps the first key it was given, so another try needs a fresh page. The trip is saved.
  if (loading && (usedKey !== key || refused)) {
    location.reload()
    return new Promise(() => {})
  }
  usedKey = key
  Object.assign(window, { gm_authFailure: () => { refused = true; onBadKey() } })
  loading ??= new Promise<void>((resolve, reject) => {
    Object.assign(window, { riGoogleReady: resolve })
    loadScript(`https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, v: 'weekly', loading: 'async', callback: 'riGoogleReady' })}`, 'Google Maps').catch(reject)
  }).catch((e) => {
    loading = null
    throw e
  })
  return loading
}

const toGoogle = ([lng, lat]: LngLat) => ({ lat, lng })

export async function createGoogle(box: HTMLElement, { theme, key, traffic }: EngineOptions, onFault: (message: string) => void): Promise<MapEngine> {
  await load(key, () => onFault('Google didn’t accept the key. Check that Maps JavaScript API is enabled and billing is set up'))
  const events = emitter()
  const holder = document.createElement('div')
  holder.className = 'holder'
  box.append(holder)

  const map = new google.maps.Map(holder, {
    center: { lat: 30, lng: 10 }, zoom: 2,
    colorScheme: theme.dark ? google.maps.ColorScheme.DARK : google.maps.ColorScheme.LIGHT,
    disableDefaultUI: true, gestureHandling: 'greedy', clickableIcons: false,
  })
  if (traffic) new google.maps.TrafficLayer().setMap(map)

  /** An empty overlay, only there to turn positions into screen points. */
  class Projector extends google.maps.OverlayView {
    onAdd() {}
    draw() {
      events.emit('move')
    }
    onRemove() {}
  }
  const projector = new Projector()
  projector.setMap(map)

  class HtmlPin extends google.maps.OverlayView {
    private holder: HTMLDivElement
    constructor(element: HTMLElement, private position: LngLat) {
      super()
      this.holder = centred(element)
      this.holder.style.position = 'absolute'
      this.setMap(map)
    }
    onAdd() {
      this.getPanes()!.overlayMouseTarget.appendChild(this.holder)
    }
    draw() {
      const p = this.getProjection().fromLatLngToDivPixel(new google.maps.LatLng(toGoogle(this.position)))
      if (p) this.holder.style.translate = `${p.x}px ${p.y}px`
    }
    onRemove() {
      this.holder.remove()
    }
    move(to: LngLat) {
      this.position = to
      if (this.getProjection()) this.draw()
    }
    at() {
      return this.position
    }
    remove() {
      this.setMap(null)
    }
  }

  let lines: google.maps.Polyline[] = []
  const edge = () => (theme.dark ? '#ffffff' : '#0f1720')
  map.addListener('bounds_changed', () => events.emit('move'))
  map.addListener('idle', () => events.emit('settle'))
  map.addListener('dragstart', () => events.emit('drag'))
  // Projection is ready after the first idle.
  await new Promise<void>((resolve) => google.maps.event.addListenerOnce(map, 'idle', () => resolve()))

  return {
    project(p) {
      const at = projector.getProjection()?.fromLatLngToContainerPixel(new google.maps.LatLng(toGoogle(p)))
      return at ? { x: at.x, y: at.y } : null
    },
    size: () => ({ w: box.clientWidth, h: box.clientHeight }),
    placeAt(p) {
      const at = projector.getProjection()?.fromContainerPixelToLatLng(new google.maps.Point(p.x, p.y))
      return at ? [at.lng(), at.lat()] : null
    },
    on: events.on,
    setRoute(bands: Band[]) {
      const wanted = [
        ...(bands.length ? [{ path: bands.flatMap((b) => b.coords), colour: edge(), weight: 14, z: 1 }] : []),
        ...bands.map((b) => ({ path: b.coords, colour: b.colour, weight: 9, z: 2 })),
      ]
      wanted.forEach((w, i) => {
        lines[i] ??= new google.maps.Polyline({ map, clickable: false })
        lines[i].setOptions({ path: w.path.map(toGoogle), strokeColor: w.colour, strokeWeight: w.weight, zIndex: w.z, map })
      })
      lines.splice(wanted.length).forEach((l) => l.setMap(null))
    },
    pin: (element, at) => new HtmlPin(element, at),
    fit(points, padding) {
      const [sw, ne] = boundsOf(points)
      map.fitBounds(new google.maps.LatLngBounds(toGoogle(sw), toGoogle(ne)), padding)
      google.maps.event.addListenerOnce(map, 'idle', () => {
        if ((map.getZoom() ?? 0) > 16) map.setZoom(16)
      })
    },
    follow: (view) => map.moveCamera({ center: toGoogle(view.center), zoom: view.zoom }),
    look(at, zoom) {
      map.moveCamera({ center: toGoogle(at), zoom })
    },
    setTheme(_next: MapTheme) {}, // Google's light or dark is fixed when the map is made; TripMap makes a new one
    destroy() {
      lines.forEach((l) => l.setMap(null))
      lines = []
      projector.setMap(null)
      google.maps.event.clearInstanceListeners(map)
      holder.remove()
    },
  }
}
