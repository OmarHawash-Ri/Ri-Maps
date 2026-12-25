import { useEffect, useRef, useState } from 'react'
import { AttributionControl, LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { cutRoute, type LngLat } from './geo'

setWorkerUrl(workerUrl)

const dark = matchMedia('(prefers-color-scheme: dark)').matches
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

interface Props {
  from: LngLat | null
  to: LngLat | null
  here: LngLat | null
  line: LngLat[] | null
  /** Where each song ends along the route, 0 to 1. */
  cuts: number[]
}

const pin = (className: string, text = '') => {
  const el = document.createElement('div')
  el.className = className
  el.textContent = text
  return el
}

export function TripMap({ from, to, here, line, cuts }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibre | null>(null)

  useEffect(() => {
    const m = new MapLibre({
      container: box.current!,
      style: `https://tiles.openfreemap.org/styles/${dark ? 'dark' : 'positron'}`,
      center: [10, 30],
      zoom: 1.4,
      attributionControl: false,
    })
    m.addControl(new AttributionControl({ compact: true }), 'top-right')
    m.on('load', () => {
      m.addSource('trip', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      const layout = { 'line-cap': 'butt', 'line-join': 'round' } as const
      m.addLayer({ id: 'trip-edge', type: 'line', source: 'trip', layout, paint: { 'line-color': '#ffffff', 'line-width': 11 } })
      m.addLayer({
        id: 'trip', type: 'line', source: 'trip', layout,
        paint: { 'line-width': 7, 'line-color': ['case', ['get', 'odd'], '#e8a400', '#0b5d3b'] },
      })
      setMap(m)
    })
    return () => {
      setMap(null)
      m.remove()
    }
  }, [])

  useEffect(() => {
    if (!map) return
    const pieces = line ? cutRoute(line, cuts) : []
    ;(map.getSource('trip') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: pieces.map((coordinates, i) => ({
        type: 'Feature', properties: { odd: i % 2 === 1 }, geometry: { type: 'LineString', coordinates },
      })),
    })
    // Label the start of each song, thinned out on long trips.
    const step = Math.ceil(pieces.length / 12)
    const markers = pieces.flatMap((p, i) =>
      i && i % step === 0 ? [new Marker({ element: pin('song-pin', String(i + 1)) }).setLngLat(p[0]).addTo(map)] : [],
    )
    return () => markers.forEach((m) => m.remove())
  }, [map, line, cuts])

  useEffect(() => {
    if (!map) return
    const markers = [
      from && new Marker({ element: pin('end-pin') }).setLngLat(from).addTo(map),
      to && new Marker({ element: pin('end-pin end-pin--to') }).setLngLat(to).addTo(map),
    ]
    return () => markers.forEach((m) => m?.remove())
  }, [map, from, to])

  useEffect(() => {
    if (!map || !here) return
    const marker = new Marker({ element: pin('here-pin') }).setLngLat(here).addTo(map)
    return () => void marker.remove()
  }, [map, here])

  useEffect(() => {
    if (!map) return
    const points = line ?? [from, to].filter((p): p is LngLat => !!p)
    if (!points.length) return
    const bounds = points.reduce((b, p) => b.extend(p), new LngLatBounds(points[0], points[0]))
    map.fitBounds(bounds, { padding: 48, maxZoom: 14, animate: !reducedMotion, duration: 700 })
  }, [map, line, from, to])

  return <div className="map" ref={box} role="region" aria-label="Trip map" />
}
