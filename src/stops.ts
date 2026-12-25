import { useEffect, useMemo, useState } from 'react'
import { nameOf, type Path } from './geo'

export interface Stop { name: string; song: number; at: number }

const MAX_LOOKUPS = 8
const LONG_TRIP_METRES = 40_000
const PATIENCE_MS = 5000
const known = new Map<string, string | null>()

/** Names the places where songs end, or only the given ones. Null while the first names are on their way. */
export function useStops(path: Path | null, cuts: number[], skip: string[], only?: number[]): Stop[] | null {
  const [stops, setStops] = useState<Stop[] | null>(null)
  const skipKey = skip.join('|')
  const wanted = useMemo(() => {
    if (only) return only
    const step = Math.max(1, cuts.length / MAX_LOOKUPS)
    const spread = Array.from({ length: Math.min(cuts.length, MAX_LOOKUPS) }, (_, i) => Math.floor(i * step + (step - 1) / 2))
    // The two for the sign come first, so it fills in quickly.
    const forSign = signStops(spread.map((i) => ({ name: '', song: i + 1, at: cuts[i] }))).map((s) => s.song - 1)
    return [...new Set([...forSign, ...spread])]
  }, [cuts, only])

  useEffect(() => {
    setStops(null)
    if (!path) return
    const abort = new AbortController()
    // Wait for the choices to settle, then ask one at a time: this is a free public service.
    const timer = setTimeout(async () => {
      const found: Stop[] = []
      const seen = new Set(skipKey.split('|'))
      const show = () => !abort.signal.aborted && setStops([...found].sort((a, b) => a.at - b.at))
      const slow = setTimeout(show, PATIENCE_MS)
      for (const [n, i] of wanted.entries()) {
        if (n === 2) show()
        const at = path.at(cuts[i])
        const long = path.metres > LONG_TRIP_METRES
        const key = `${at[0].toFixed(3)},${at[1].toFixed(3)},${long}`
        try {
          if (!known.has(key)) known.set(key, await nameOf(at, long, abort.signal))
        } catch {
          if (abort.signal.aborted) return
          break // offline or refused: the trip works without names
        }
        const name = known.get(key)
        if (name && !seen.has(name)) {
          seen.add(name)
          found.push({ name, song: i + 1, at: cuts[i] })
        }
      }
      clearTimeout(slow)
      show()
    }, 350)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [path, cuts, wanted, skipKey])

  return stops
}

/** The two that divide the trip most evenly, as on a mileage sign. */
export function signStops(stops: Stop[]): Stop[] {
  if (stops.length <= 2) return stops
  const nearest = (to: number, list: Stop[]) => list.reduce((a, b) => (Math.abs(b.at - to) < Math.abs(a.at - to) ? b : a))
  const first = nearest(1 / 3, stops)
  const rest = stops.filter((s) => s.at > first.at)
  return rest.length ? [first, nearest(2 / 3, rest)] : [first]
}
