import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'
import { blend } from './colour'
import bright from './map/bright.json'
import type { MapTheme } from './mapThemes'

export const plainStyle = (theme: MapTheme): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': theme.bg } }],
})

/**
 * The map is OpenFreeMap's "Bright" style (see map/bright.LICENSE.md): street and area names, road numbers, stations
 * and places, drawn by map designers. Ri paints it in its own quiet colours, one name per place, with less on it.
 */
export function atlas(theme: MapTheme, labels = true): StyleSpecification {
  const style = structuredClone(bright) as unknown as StyleSpecification
  style.layers = style.layers.filter((l) => !CLUTTER.test(l.id) && (labels || l.type !== 'symbol'))
  style.layers.forEach((layer) => {
    repaint(layer, theme)
    inOneLanguage(layer)
  })
  style.sky = { 'sky-color': blend(theme.bg, theme.water, 0.8), 'horizon-color': theme.bg, 'fog-color': theme.bg, 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.4 }
  return style
}

/** Small shops, footpath names, one-way arrows and track hatching: detail nobody reads while moving. */
const CLUTTER = /^(poi_r7|poi_r20|highway-name-path|road_oneway|road_oneway_opposite)$|hatching/

// The map can't join up right-to-left letters without an extra plugin, so those phones get the Latin name.
const spoken = typeof navigator === 'undefined' ? 'en' : navigator.language.split('-')[0]
const language = /^(ar|fa|he|ur)$/.test(spoken) ? 'en' : spoken

function inOneLanguage(layer: LayerSpecification) {
  if (layer.type !== 'symbol' || !JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name:latin')) return
  layer.layout!['text-field'] = ['coalesce', ['get', `name:${language}`], ['get', 'name:latin'], ['get', 'name']]
}

const paintOf = (layer: LayerSpecification) => ((layer as { paint?: Record<string, unknown> }).paint ??= {})

function repaint(layer: LayerSpecification, t: MapTheme) {
  const { id, type } = layer
  const paint = paintOf(layer)
  const road = /motorway/.test(id) ? 0 : /trunk|primary/.test(id) ? 1 : /secondary|tertiary/.test(id) ? 2 : 3
  if (type === 'background') paint['background-color'] = t.bg
  else if (type === 'fill') {
    delete paint['fill-pattern']
    paint['fill-color'] = /^water/.test(id) ? t.water : /park|wood|grass/.test(id) ? t.parks : /building/.test(id) ? t.building : t.land
    if ('fill-outline-color' in paint) paint['fill-outline-color'] = t.edge
  } else if (type === 'line') {
    if (/waterway/.test(id)) paint['line-color'] = t.water
    else if (/boundary|rail|ferry|cablecar|aeroway|pier/.test(id)) paint['line-color'] = blend(t.bg, t.text, 0.22)
    else if (/casing/.test(id)) paint['line-color'] = t.casings[road]
    else paint['line-color'] = /path/.test(id) ? t.edge : t.roads[road]
  } else if (type === 'symbol' && !/shield/.test(id)) {
    paint['text-color'] = /water/.test(id) ? blend(t.water, t.dark ? '#ffffff' : '#00324f', 0.6) : t.text
    paint['text-halo-color'] = t.bg
  }
}
