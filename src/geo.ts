export type LngLat = [number, number]
export type Mode = 'walk' | 'drive'
export interface Place { name: string; detail: string; at: LngLat }
export interface Route { ms: number; metres: number; line: LngLat[] }

const ROUTER = { walk: 'routed-foot', drive: 'routed-car' } as const

export async function searchPlaces(query: string, near: LngLat | null, signal: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ q: query, limit: '6' })
  if (near) {
    // About 1 km precision is enough to rank nearby results.
    params.set('lon', near[0].toFixed(2))
    params.set('lat', near[1].toFixed(2))
  }
  const res = await fetch(`https://photon.komoot.io/api/?${params}`, { signal })
  if (!res.ok) throw new Error('Place search is not responding. Try again in a moment.')
  const data = await res.json()
  const places: Place[] = data.features.map((f: { properties: Record<string, string>; geometry: { coordinates: LngLat } }) => {
    const p = f.properties
    const street = [p.housenumber, p.street].filter(Boolean).join(' ')
    const name = p.name || street || p.city || 'Unnamed place'
    const detail = [...new Set([street, p.city, p.state, p.country])].filter((x) => x && x !== name).join(', ')
    return { name, detail, at: f.geometry.coordinates }
  })
  // The map often holds one place several times over (square, statue, bus stop).
  return places.filter((p, i) => places.findIndex((q) => q.name === p.name && q.detail === p.detail) === i)
}

export async function fetchRoute(mode: Mode, from: LngLat, to: LngLat, signal: AbortSignal): Promise<Route | null> {
  const points = [from, to].map((p) => p.map((n) => n.toFixed(6)).join(',')).join(';')
  const res = await fetch(
    `https://routing.openstreetmap.de/${ROUTER[mode]}/route/v1/driving/${points}?overview=full&geometries=geojson`,
    { signal },
  )
  const data = await res.json().catch(() => null)
  if (data?.code === 'NoRoute' || data?.code === 'NoSegment') return null
  if (!res.ok || data?.code !== 'Ok') throw new Error('Directions are not responding. Try again in a moment.')
  const r = data.routes[0]
  return { ms: r.duration * 1000, metres: r.distance, line: r.geometry.coordinates }
}

export function metresBetween(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180
  const h =
    Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2
  return 12_742_000 * Math.asin(Math.sqrt(h))
}

function cumulative(line: LngLat[]): number[] {
  const out = [0]
  for (let i = 1; i < line.length; i++) out.push(out[i - 1] + metresBetween(line[i - 1], line[i]))
  return out
}

/** How far along the route a position is (0 to 1), and how far off it. */
export function progressOn(line: LngLat[], at: LngLat): { fraction: number; offMetres: number } {
  const dist = cumulative(line)
  const total = dist[dist.length - 1] || 1
  const kx = Math.cos((at[1] * Math.PI) / 180)
  let best = { fraction: 0, offMetres: Infinity }
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const dx = (b[0] - a[0]) * kx
    const dy = b[1] - a[1]
    const lenSq = dx * dx + dy * dy
    const t = lenSq ? Math.min(1, Math.max(0, ((at[0] - a[0]) * kx * dx + (at[1] - a[1]) * dy) / lenSq)) : 0
    const off = metresBetween(at, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    if (off < best.offMetres) {
      best = { fraction: (dist[i - 1] + (dist[i] - dist[i - 1]) * t) / total, offMetres: off }
    }
  }
  return best
}

/** Cut a route at the given fractions (ascending, 0 to 1). Returns one line per stretch. */
export function cutRoute(line: LngLat[], cuts: number[]): LngLat[][] {
  const dist = cumulative(line)
  const total = dist[dist.length - 1]
  const pieces: LngLat[][] = []
  let piece: LngLat[] = [line[0]]
  let i = 1
  for (const cut of cuts.filter((c) => c < 0.9999)) {
    const target = cut * total
    while (i < line.length && dist[i] < target) piece.push(line[i++])
    if (i >= line.length) break
    const span = dist[i] - dist[i - 1]
    const t = span ? (target - dist[i - 1]) / span : 0
    const [a, b] = [line[i - 1], line[i]]
    const p: LngLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    pieces.push([...piece, p])
    piece = [p]
  }
  pieces.push([...piece, ...line.slice(i)])
  return pieces.filter((p) => p.length > 1)
}

const usesMiles = /-(US|GB|LR|MM)$/.test(globalThis.navigator?.language ?? '')
export function distance(metres: number): string {
  const n = usesMiles ? metres / 1609.34 : metres / 1000
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} ${usesMiles ? 'mi' : 'km'}`
}
