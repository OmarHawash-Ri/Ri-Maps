import { type LngLat, metresBetween, type Place, type Route } from '../geo'

/** Cape Town to Singapore by road, through as many countries as a car could. Made by tools/grand-trip.mjs. */
export const GRAND = {
  from: { name: 'Cape Town', detail: 'South Africa', at: [18.4241, -33.9249], city: 'Cape Town', kind: 'city' } as Place,
  to: { name: 'Singapore', detail: 'Singapore', at: [103.8198, 1.3521], city: 'Singapore', kind: 'city' } as Place,
  countries: 56, metres: 43_679_000, ms: 542 * 3_600_000,
}

/** Reads a line written as text, four decimals to a degree. */
export function unpack(text: string): LngLat[] {
  const out: LngLat[] = []
  let [i, x, y] = [0, 0, 0]
  const next = () => {
    let [value, shift, byte] = [0, 0, 0]
    do {
      byte = text.charCodeAt(i++) - 63
      value |= (byte & 31) << shift
      shift += 5
    } while (byte >= 32)
    return value & 1 ? ~(value >> 1) : value >> 1
  }
  while (i < text.length) {
    x += next()
    y += next()
    out.push([x / 1e4, y / 1e4])
  }
  return out
}

export async function grandRoute(): Promise<Route> {
  const { metres, ms, stops, line } = (await import('./grand.json')).default
  return { metres, ms, stops, line: unpack(line) }
}

/** Whether somebody typed the two ends of it themselves. */
export const isGrand = (from: LngLat, to: LngLat) => metresBetween(from, GRAND.from.at) < 60_000 && metresBetween(to, GRAND.to.at) < 60_000
