import { BUILT_IN } from './keys'
import { appleAvailable } from './map/apple'
import { useState } from 'react'
import { Check } from 'lucide-react'
import { Dialog } from './Dialog'
import type { Provider } from './map/types'
import { MAP_THEMES, type MapTheme } from './mapThemes'
import { firstEmoji, type Theme } from './settings'
import { Traveller, TRAVELLERS } from './Traveller'

const THEMES: [Theme, string][] = [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']]

/** A small piece of map in the theme's own colours. */
function Swatch({ theme }: { theme: MapTheme }) {
  return (
    <svg viewBox="0 0 72 48" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="72" height="48" fill={theme.bg} />
      <path d="M0 34c14-6 22 6 36 1s22-8 36-3v16H0z" fill={theme.water} />
      <rect x="44" y="4" width="22" height="14" rx="2" fill={theme.parks} />
      <path d="M0 10h72M14 0v48M38 0v48" stroke={theme.roads[4]} strokeWidth="3" />
      <path d="M0 22 28 17 52 27 72 23" fill="none" stroke={theme.roads[0]} strokeWidth="5" />
    </svg>
  )
}

interface SwatchesProps { value: string; onPick: (id: string) => void; auto?: boolean }

export function MapStyles({ value, onPick, auto }: SwatchesProps) {
  const [day, night] = MAP_THEMES
  return (
    <div className="swatches" role="group" aria-label="Map colours">
      {auto && (
        <button aria-pressed={value === 'auto'} onClick={() => onPick('auto')}>
          <span className="swatch-pair"><Swatch theme={day} /><Swatch theme={night} /></span>Automatic
        </button>
      )}
      {MAP_THEMES.map((t) => (
        <button key={t.id} aria-pressed={value === t.id} onClick={() => onPick(t.id)}><Swatch theme={t} />{t.name}</button>
      ))}
    </div>
  )
}

export interface MapChoice {
  provider: Provider
  onProvider: (provider: Provider) => void
  traffic: boolean
  onTraffic: (on: boolean) => void
  fault: string
}

const PROVIDERS: { id: Provider; name: string; about: string }[] = [
  { id: 'apple', name: 'Apple Maps', about: 'Clear and simple, built into your iPhone' },
  { id: 'ri', name: 'Ri map', about: 'Works for posters and preview flights' },
  { id: 'google', name: 'Google Maps', about: 'Adds live traffic to drive times' },
  { id: 'yandex', name: 'Yandex Maps', about: 'May not open inside the iPhone app' },
]


interface Props {
  open: boolean
  onClose: () => void
  theme: Theme
  onTheme: (theme: Theme) => void
  mapStyle: string
  onMapStyle: (id: string) => void
  map: MapChoice
  traveller: string
  onTraveller: (who: string) => void
}

/** Apple Maps is on the iPhone. Google and Yandex appear only in a copy of the app built with their keys. */
const offered = PROVIDERS.filter((p) => p.id === 'ri' || (p.id === 'apple' ? appleAvailable : BUILT_IN[p.id]))
const keyed = offered.some((p) => p.id === 'google' || p.id === 'yandex')

export function Settings({ open, onClose, theme, onTheme, mapStyle, onMapStyle, map, traveller, onTraveller }: Props) {
  const [custom, setCustom] = useState(traveller in TRAVELLERS ? '' : traveller)
  return (
    <Dialog open={open} title="Make it yours" onClose={onClose}>
      {offered.length > 1 && (
      <section className="group">
        <h3>Map</h3>
        <div className="providers" role="radiogroup" aria-label="Which map">
          {offered.map((p) => (
            <button key={p.id} role="radio" aria-checked={map.provider === p.id} onClick={() => map.onProvider(p.id)}>
              <span><b>{p.name}</b><small>{p.about}</small></span>
              <Check size={22} aria-hidden />
            </button>
          ))}
        </div>
        {map.fault && <p className="error" role="alert">{map.fault}. Showing the Ri map</p>}
        {(map.provider === 'google' || map.provider === 'apple') && (
          <label className="line">
            <span><b>Show traffic</b><small>Live traffic colours on the roads</small></span>
            <input type="checkbox" role="switch" checked={map.traffic} onChange={(e) => map.onTraffic(e.target.checked)} />
          </label>
        )}
      </section>
      )}

      {map.provider === 'ri' && (
        <section className="group">
          <h3>Map colours</h3>
          <MapStyles value={mapStyle} onPick={onMapStyle} auto />
        </section>
      )}

      <section className="group">
        <h3>Light or dark</h3>
        <div className="segments" role="group" aria-label="Light or dark">
          {THEMES.map(([id, label]) => <button key={id} aria-pressed={theme === id} onClick={() => onTheme(id)}>{label}</button>)}
        </div>
      </section>

      <section className="group">
        <h3>Who’s travelling</h3>
        <div className="travellers" role="group" aria-label="Who’s travelling">
          {Object.entries(TRAVELLERS).map(([id, { label }]) => (
            <button key={id} aria-pressed={traveller === id} onClick={() => { setCustom(''); onTraveller(id) }}><Traveller who={id} />{label}</button>
          ))}
        </div>
        <label className="field">
          Or any emoji
          <input
            value={custom} placeholder="Type or paste one" autoComplete="off"
            onChange={(e) => {
              setCustom(e.target.value)
              const emoji = firstEmoji(e.target.value)
              if (emoji) onTraveller(emoji)
            }}
          />
        </label>
      </section>

      <section className="group">
        <h3>Privacy</h3>
        <p className="hint">
          Ri Maps has no server and no accounts of its own. Your music, saved places and trips stay on this device. To draw the map, find places and measure a trip, what you search and where the trip starts and ends go to the map services below.
          Spotify and YouTube are only contacted when you use them. Disconnect Spotify in Your music and what was synced is deleted.
        </p>
      </section>

      <p className="hint">
        Place search by <a href="https://photon.komoot.io">Photon</a>. Directions by <a href="https://routing.openstreetmap.de/about.html">FOSSGIS</a>. Ri map by <a href="https://openfreemap.org">OpenFreeMap</a> with{' '}
        <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> data; map design from <a href="https://github.com/openmaptiles/osm-bright-gl-style">OSM Bright</a> (CC BY 4.0), recoloured; extra colours from <a href="https://github.com/originalankur/maptoposter">maptoposter</a>.
        {keyed && <> Terms: <a href="https://cloud.google.com/maps-platform/terms">Google Maps</a>, <a href="https://yandex.ru/legal/maps_api/en/">Yandex Maps</a>.</>}
      </p>
    </Dialog>
  )
}
