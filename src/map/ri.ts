import { AttributionControl, LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { atlas, plainStyle } from '../atlas'
import type { MapTheme } from '../mapThemes'
import { type Band, boundsOf, emitter, type EngineOptions, type MapEngine } from './types'

// The one-file version carries the worker inside the page, and workers can't start from a data: address there.
setWorkerUrl(workerUrl.startsWith('data:') ? URL.createObjectURL(dataToBlob(workerUrl)) : workerUrl)

function dataToBlob(url: string): Blob {
  const [head, body] = url.split(/,(.*)/s)
  const text = head.endsWith(';base64') ? new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0))) : decodeURIComponent(body)
  return new Blob([text], { type: 'text/javascript' })
}

export function addTripLayers(map: MapLibre, theme: MapTheme) {
  if (map.getSource('openmaptiles')) {
    // Under the names, so a tall building never hides which street this is.
    const names = map.getStyle().layers.find((l) => l.type === 'symbol')?.id
    map.addLayer({
      id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 15,
      paint: {
        'fill-extrusion-color': theme.building,
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 0],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.9,
      },
    }, names)
  }
  map.addSource('trip', { type: 'geojson', tolerance: 0.1, data: { type: 'FeatureCollection', features: [] } })
  const layout = { 'line-cap': 'round', 'line-join': 'round' } as const
  map.addLayer({ id: 'trip-edge', type: 'line', source: 'trip', layout, paint: { 'line-color': theme.dark ? '#0b0f14' : '#ffffff', 'line-width': 12 } })
  map.addLayer({ id: 'trip', type: 'line', source: 'trip', layout: { ...layout, 'line-cap': 'butt' }, paint: { 'line-color': ['get', 'colour'], 'line-width': 7 } })
}

export function drawBands(map: MapLibre, bands: Band[]) {
  map.getSource<GeoJSONSource>('trip')?.setData({
    type: 'FeatureCollection',
    features: bands.map((b) => ({ type: 'Feature', properties: { colour: b.colour }, geometry: { type: 'LineString', coordinates: b.coords } })),
  })
}

export function createRi(box: HTMLElement, { theme }: EngineOptions): Promise<MapEngine> {
  const events = emitter()
  const map = new MapLibre({ container: box, style: plainStyle(theme), center: [10, 30], zoom: 1.4, maxPitch: 70, attributionControl: false })
  map.addControl(new AttributionControl({ compact: true }), 'top-left')
  // The credit starts as a wide pill over the map. Fold it into its button once there has been time to read it.
  setTimeout(() => box.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'), 4000)
  let current = theme
  let bands: Band[] = []
  const paint = () => map.setStyle(atlas(current), { diff: false })
  map.on('style.load', () => {
    addTripLayers(map, current)
    drawBands(map, bands)
  })
  map.on('error', () => {}) // missing tiles offline are expected; the route still draws
  map.on('move', () => events.emit('move'))
  map.on('moveend', () => events.emit('settle'))
  map.on('resize', () => events.emit('settle'))
  map.on('dragstart', () => events.emit('drag'))
  paint()

  const flat = () => ({ w: map.getContainer().clientWidth, h: map.getContainer().clientHeight })
  return Promise.resolve({
    project: (p) => map.project(p),
    size: flat,
    placeAt(p) {
      const { lng, lat } = map.unproject([p.x, p.y]).wrap()
      return [lng, lat]
    },
    on: events.on,
    setRoute(next) {
      bands = next
      drawBands(map, bands)
    },
    pin(element, at) {
      const marker = new Marker({ element }).setLngLat(at).addTo(map)
      return {
        move: (to) => void marker.setLngLat(to),
        at: () => [marker.getLngLat().lng, marker.getLngLat().lat],
        remove: () => void marker.remove(),
      }
    },
    fit(points, padding, animate) {
      const [sw, ne] = boundsOf(points)
      map.fitBounds(new LngLatBounds(sw, ne), { padding, maxZoom: 15.5, pitch: 0, bearing: 0, animate, duration: 700 })
    },
    follow: (view, animate) => void map.easeTo({ ...view, duration: 1000, easing: (t) => t, animate }),
    look: (at, zoom) => void map.jumpTo({ center: at, zoom, pitch: 0, bearing: 0 }),
    setTheme(next) {
      if (next === current) return
      current = next
      paint()
    },
    flight: {
      view: () => ({ center: [map.getCenter().lng, map.getCenter().lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }),
      jump: (view) => void map.jumpTo(view),
    },
    destroy: () => map.remove(),
  })
}
