import { useEffect, useState } from 'react'
import { estimateSongs, planTrip, type Track } from './engine'
import { duration } from './engine'
import { fetchRoute, metresBetween, type LngLat, type Mode, type Place } from './geo'

/** Route times already asked for, so going back to the home screen asks nobody again. */
const known = new Map<string, number | null>()
const keyOf = (mode: Mode, from: LngLat, to: LngLat) => `${mode}|${from.map((n) => n.toFixed(3))}|${to.map((n) => n.toFixed(3))}`

export interface Away { songs: number; time: string }

/** How many songs away each place is, by real directions. One request at a time: the router is shared by everyone. */
export function useSongsAway(from: LngLat | null, mode: Mode, places: Place[], tracks: Track[]): (place: Place) => Away | null {
  const [, setAsked] = useState(0)
  const ids = from ? places.map((p) => keyOf(mode, from, p.at)).join() : ''

  useEffect(() => {
    if (!from) return
    const abort = new AbortController()
    void (async () => {
      for (const place of places) {
        const key = keyOf(mode, from, place.at)
        // Too close to be a trip, or too far to be worth asking about before it is chosen.
        const metres = metresBetween(from, place.at)
        if (known.has(key) || metres < 150 || metres > 800_000) continue
        try {
          known.set(key, (await fetchRoute(mode, from, place.at, abort.signal))?.ms ?? null)
          setAsked((n) => n + 1)
        } catch {
          return // offline or busy: the rows simply show no count
        }
      }
    })()
    return () => abort.abort()
  }, [ids])

  return (place) => {
    const ms = from && known.get(keyOf(mode, from, place.at))
    if (!ms) return null
    return { songs: (tracks.length && planTrip(tracks, ms, 'fit', 1).songs.length) || estimateSongs(ms), time: duration(ms) }
  }
}
