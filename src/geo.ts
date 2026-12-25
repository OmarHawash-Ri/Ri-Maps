import { appleSearches, askApple } from './applePlaces'
import { readTurn, type Step, type Turn } from './turns'

export type LngLat = [number, number]
export type Mode = 'walk' | 'drive'
export interface Place { name: string; detail: string; at: LngLat; city?: string; kind?: string }
export interface Route {
  ms: number; metres: number; line: LngLat[]
  /** What to do on the way. Missing when the service only gave a line. */
  turns?: Turn[]
  /** The road it mostly follows. */
  via?: string
}

const ROUTER = { walk: 'routed-foot', drive: 'routed-car' } as const

async function askPlaces(params: Record<string, string>, signal: AbortSignal, layers: string[] = []): Promise<Place[]> {
  const query = new URLSearchParams(params)
  layers.forEach((l) => query.append('layer', l))
  if (/^en\b/.test(globalThis.navigator?.language ?? '')) query.set('lang', 'en')
  const res = await fetch(`https://photon.komoot.io/api/?${query}`, { signal })
  if (!res.ok) throw new Error('Place search is not responding. Try again in a moment.')
  return readPlaces(await res.json())
}

/** Cities only, from a second free service, for when the first one doesn't answer. */
async function askCities(query: string, signal: AbortSignal): Promise<Place[]> {
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: query, count: '6', language: 'en' })}`, { signal })
  if (!res.ok) throw new Error('Place search is not responding. Try again in a moment.')
  type City = { name: string; admin1?: string; country?: string; longitude: number; latitude: number }
  return ((await res.json()).results as City[] | undefined ?? []).map((c) => ({
    name: c.name, detail: [...new Set([c.admin1, c.country])].filter((x) => x && x !== c.name).join(', '), at: [c.longitude, c.latitude], city: c.name, kind: 'city',
  }))
}

export async function searchPlaces(query: string, near: LngLat | null, signal: AbortSignal): Promise<Place[]> {
  if (appleSearches) {
    try {
      const [local, far] = await Promise.all([askApple(query, near ?? undefined), near ? askApple(query).catch(() => []) : []])
      if (local.length || far.length) return mixPlaces(query, local, far)
    } catch {
      // Busy or offline: the free services below may still answer.
    }
  }
  try {
    if (!near) return await askPlaces({ q: query, limit: '6' }, signal)
    const [local, far] = await Promise.all([
      // About 1 km precision is enough to rank nearby results.
      askPlaces({ q: query, limit: '6', lon: near[0].toFixed(2), lat: near[1].toFixed(2) }, signal),
      // Near Berlin, “Paris” finds only streets named after it. So cities and countries are asked for on their own.
      askPlaces({ q: query, limit: '2' }, signal, ['city', 'state', 'country']).catch(() => []),
    ])
    return mixPlaces(query, local, far)
  } catch (e) {
    if (signal.aborted) throw e
    return askCities(query, signal)
  }
}

/** A city that is exactly what was typed comes first. One that only begins that way waits behind the nearest places. */
export function mixPlaces(query: string, local: Place[], far: Place[]): Place[] {
  const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const typed = plain(query.trim())
  const exact = far.filter((p) => plain(p.name) === typed).slice(0, 1)
  const begins = far.filter((p) => !exact.includes(p) && plain(p.name).startsWith(typed)).slice(0, 1)
  const all = [...exact, ...local.slice(0, 2), ...begins, ...local.slice(2)]
  return all.filter((p, i) => all.findIndex((q) => q.name === p.name && metresBetween(q.at, p.at) < 3000 && (q === p || q.detail === p.detail || exact.includes(q))) === i).slice(0, 7)
}

/** Closest places of one kind, such as "amenity:cafe". */
export async function nearbyPlaces(tag: string, km: number, near: LngLat, signal: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ lon: near[0].toFixed(4), lat: near[1].toFixed(4), radius: String(km), limit: '20', osm_tag: tag })
  const res = await fetch(`https://photon.komoot.io/reverse?${params}`, { signal })
  if (!res.ok) throw new Error('Place search is not responding. Try again in a moment.')
  return readPlaces(await res.json())
    .filter((p) => p.name !== 'Unnamed place')
    .sort((a, b) => metresBetween(near, a.at) - metresBetween(near, b.at))
    .slice(0, 6)
}

/** Rough time from straight-line distance, for comparing places before asking for directions. */
export const roughMs = (mode: Mode, metres: number) => ((metres * 1.3) / (mode === 'walk' ? 1.35 : 8)) * 1000

function readPlaces(data: { features: unknown[] }): Place[] {
  const places: Place[] = (data.features as { properties: Record<string, string>; geometry: { coordinates: LngLat } }[]).map((f) => {
    const p = f.properties
    const street = [p.housenumber, p.street].filter(Boolean).join(' ')
    const name = p.name || street || p.city || 'Unnamed place'
    const detail = [...new Set([street, p.city, p.state, p.country])].filter((x) => x && x !== name).join(', ')
    return { name, detail, at: f.geometry.coordinates, city: p.city ?? (p.type === 'city' ? p.name : undefined), kind: p.osm_value }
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

interface OsrmRoute { duration: number; distance: number; legs: { steps: Step[] }[] }

/** Drops points that lie within `metres` of the line without them (Douglas-Peucker). */
export function thin(line: LngLat[], metres: number): LngLat[] {
  if (line.length < 3) return line
  const kx = 111_320 * Math.cos((line[0][1] * Math.PI) / 180)
  const flat = line.map(([x, y]) => [x * kx, y * 110_540])
  const keep = new Uint8Array(line.length)
  keep[0] = keep[line.length - 1] = 1
  const todo = [[0, line.length - 1]]
  while (todo.length) {
    const [a, b] = todo.pop()!
    const [ax, ay] = flat[a]
    const [dx, dy] = [flat[b][0] - ax, flat[b][1] - ay]
    const lenSq = dx * dx + dy * dy
    let [worst, at] = [metres, -1]
    for (let i = a + 1; i < b; i++) {
      const [px, py] = [flat[i][0] - ax, flat[i][1] - ay]
      const t = lenSq ? Math.min(1, Math.max(0, (px * dx + py * dy) / lenSq)) : 0
      const off = Math.hypot(px - dx * t, py - dy * t)
      if (off > worst) [worst, at] = [off, i]
    }
    if (at > 0) {
      keep[at] = 1
      todo.push([a, at], [at, b])
    }
  }
  return line.filter((_, i) => keep[i])
}

/** Joins the steps into one line, and notes how far along it each turn is. */
export function readRoute(r: OsrmRoute): Route {
  const line: LngLat[] = []
  const turns: Turn[] = []
  const roads = new Map<string, number>()
  let m = 0
  const steps = r.legs.flatMap((leg, i) => leg.steps.filter((s) => !(s.maneuver.type === 'arrive' && i < r.legs.length - 1) && !(s.maneuver.type === 'depart' && i > 0 && s.distance === 0)))
  // A city street is kept within a couple of metres. A country-long road doesn't need that, and would fill the phone.
  const loose = r.distance > 100_000 ? 5 : 2
  for (const step of steps) {
    const turn = readTurn(step, m)
    // A point on the way is not a new start.
    if (turn && !(turn.type === 'depart' && turns.length)) turns.push(turn)
    if (step.name) roads.set(step.name, (roads.get(step.name) ?? 0) + step.distance)
    for (const p of thin(step.geometry.coordinates, loose)) {
      const last = line[line.length - 1]
      if (last && last[0] === p[0] && last[1] === p[1]) continue
      if (last) m += metresBetween(last, p)
      line.push(p)
    }
  }
  const via = [...roads].sort((a, b) => b[1] - a[1])[0]?.[0]
  return { ms: r.duration * 1000, metres: r.distance, line, turns, ...(via ? { via } : {}) }
}

async function askRoutes(mode: Mode, points: LngLat[], extra: string, signal: AbortSignal): Promise<Route[]> {
  const path = points.map((p) => p.map((n) => n.toFixed(6)).join(',')).join(';')
  const res = await fetch(`https://routing.openstreetmap.de/${ROUTER[mode]}/route/v1/driving/${path}?overview=false&steps=true&geometries=geojson${extra}`, { signal })
  const data = await res.json().catch(() => null)
  if (data?.code === 'NoRoute' || data?.code === 'NoSegment') return []
  if (!res.ok || data?.code !== 'Ok') throw new Error('Directions are not responding. Try again in a moment.')
  return (data.routes as OsrmRoute[]).map(readRoute).filter((r) => r.line.length > 1)
}

/** The ways there, fastest first, with their turns. */
export const fetchWays = async (mode: Mode, from: LngLat, to: LngLat, signal: AbortSignal): Promise<Route[]> =>
  (await askRoutes(mode, [from, to], '&alternatives=true', signal)).sort((a, b) => a.ms - b.ms)

/** How much of a line runs back over itself, 0 to 1. A detour that does is a dead end, not a nice drive. */
export function retraced(line: LngLat[]): number {
  const path = along(line)
  const n = Math.min(240, Math.max(20, Math.round(path.metres / 60)))
  const dots = Array.from({ length: n }, (_, i) => path.at(i / (n - 1)))
  const gap = path.metres / (n - 1)
  const back = dots.filter((p, i) => dots.some((q, j) => Math.abs(i - j) * gap > Math.max(200, gap * 3) && metresBetween(p, q) < Math.min(25, gap / 2)))
  return back.length / n
}

/** A longer way round, for the sake of the music. Asks for a route through a point off to each side. Null if neither makes a decent drive. */
export async function fetchLongWay(mode: Mode, from: LngLat, to: LngLat, fastest: Route, signal: AbortSignal): Promise<Route | null> {
  const kx = Math.cos((from[1] * Math.PI) / 180)
  const [dx, dy] = [(to[0] - from[0]) * kx, to[1] - from[1]]
  const found: Route[] = []
  for (const side of [0.28, -0.28]) {
    const via: LngLat = [(from[0] + to[0]) / 2 - (dy * side) / kx, (from[1] + to[1]) / 2 + dx * side]
    const [way] = await askRoutes(mode, [from, via, to], '&continue_straight=true', signal)
    if (way && way.ms > fastest.ms + 90_000 && way.ms < fastest.ms * 2 + 240_000 && retraced(way.line) < 0.12) found.push(way)
  }
  return found.sort((a, b) => a.ms - b.ms)[0] ?? null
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

/**
 * How far along the route a position is (0 to 1), and how far off it. `near` is where it was a moment ago: a road
 * that doubles back passes the same place twice, so the stretch around there is tried before the rest.
 */
export function progressOn(line: LngLat[], at: LngLat, near?: number): { fraction: number; offMetres: number } {
  const dist = cumulative(line)
  const total = dist[dist.length - 1] || 1
  const kx = Math.cos((at[1] * Math.PI) / 180)
  const search = (from: number, to: number) => {
    let best = { fraction: 0, offMetres: Infinity }
    for (let i = 1; i < line.length; i++) {
      if (dist[i] < from || dist[i - 1] > to) continue
      const [a, b] = [line[i - 1], line[i]]
      const dx = (b[0] - a[0]) * kx
      const dy = b[1] - a[1]
      const lenSq = dx * dx + dy * dy
      const span = dist[i] - dist[i - 1] || 1
      // Only the part of the segment inside the window counts: a motorway segment can be longer than the window.
      const [low, high] = [Math.max(0, (from - dist[i - 1]) / span), Math.min(1, (to - dist[i - 1]) / span)]
      const t = lenSq ? Math.min(high, Math.max(low, ((at[0] - a[0]) * kx * dx + (at[1] - a[1]) * dy) / lenSq)) : 0
      const off = metresBetween(at, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      if (off < best.offMetres) best = { fraction: (dist[i - 1] + (dist[i] - dist[i - 1]) * t) / total, offMetres: off }
    }
    return best
  }
  if (near !== undefined) {
    const close = search(near * total - 80, near * total + 250)
    if (close.offMetres <= 40) return close
  }
  return search(0, total)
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

export const usesMiles =
  /-(US|GB|LR|MM)$/.test(globalThis.navigator?.language ?? '') &&
  /^(America\/|US\/|Pacific\/Honolulu|Europe\/London|Africa\/Monrovia|Asia\/(Yangon|Rangoon))/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)
export function distance(metres: number): string {
  const n = usesMiles ? metres / 1609.34 : metres / 1000
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} ${usesMiles ? 'mi' : 'km'}`
}

/** Links that open a route in another map, in its app when installed. No `from` means "where I am now". */
export function mapLinks(mode: Mode, from: LngLat | null, to: LngLat): { name: string; url: string }[] {
  const point = (p: LngLat) => `${p[1].toFixed(6)},${p[0].toFixed(6)}`
  const google = new URLSearchParams({ api: '1', destination: point(to), travelmode: mode === 'walk' ? 'walking' : 'driving' })
  if (from) google.set('origin', point(from))
  const yandex = new URLSearchParams({ rtext: `${from ? point(from) : ''}~${point(to)}`, rtt: mode === 'walk' ? 'pd' : 'auto' })
  const apple = new URLSearchParams({ daddr: point(to), dirflg: mode === 'walk' ? 'w' : 'd' })
  if (from) apple.set('saddr', point(from))
  const waze = new URLSearchParams({ ll: point(to), navigate: 'yes' }) // always starts from where you are
  return [
    { name: 'Google Maps', url: `https://www.google.com/maps/dir/?${google}` },
    { name: 'Yandex Maps', url: `https://yandex.com/maps/?${yandex}` },
    ...(mode === 'drive' ? [{ name: 'Waze', url: `https://waze.com/ul?${waze}` }] : []),
    { name: 'Apple Maps', url: `https://maps.apple.com/?${apple}` },
  ]
}

/** Fast lookups along one route: the point, or the stretch, at fractions of its length. */
export function along(line: LngLat[]) {
  const dist = cumulative(line)
  const total = dist[dist.length - 1]
  const indexAt = (metres: number) => {
    let [lo, hi] = [1, line.length - 1]
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (dist[mid] < metres) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  const at = (fraction: number): LngLat => {
    const metres = Math.min(1, Math.max(0, fraction)) * total
    const i = indexAt(metres)
    const span = dist[i] - dist[i - 1]
    const t = span ? (metres - dist[i - 1]) / span : 0
    const [a, b] = [line[i - 1], line[i]]
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  }
  return {
    metres: total,
    at,
    slice(start: number, end: number): LngLat[] {
      const [a, b] = [indexAt(start * total), indexAt(end * total)]
      return [at(start), ...line.slice(a, b), at(end)]
    },
    /** Which way the road faces, judged over the next `metres` of it. */
    bearing(fraction: number, metres = 250 + total * 0.004): number {
      const ahead = Math.min(0.5, metres / total)
      const [a, b] = [at(Math.min(fraction, 1 - ahead)), at(Math.min(fraction, 1 - ahead) + ahead)]
      return (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI
    },
  }
}
export type Path = ReturnType<typeof along>

/** The nearest neighbourhood, or on long trips the nearest town. */
export async function nameOf(at: LngLat, longTrip: boolean, signal: AbortSignal): Promise<string | null> {
  const ask = async (query: string) => {
    const params = `lon=${at[0].toFixed(3)}&lat=${at[1].toFixed(3)}&limit=1&${query}`
    const res = await fetch(`https://photon.komoot.io/reverse?${params}`, { signal })
    if (!res.ok) throw new Error('Place names are not responding')
    return ((await res.json()).features[0]?.properties.name as string | undefined) ?? null
  }
  return (longTrip && (await ask('layer=city&radius=12'))) || ask('layer=locality&layer=district&radius=5')
}

/** Google's route for the same trip, with today's traffic when driving. Needs the Routes API on the traveller's key. */
export async function fetchGoogleRoute(mode: Mode, from: LngLat, to: LngLat, key: string, signal: AbortSignal): Promise<Route | null> {
  const point = ([lng, lat]: LngLat) => ({ location: { latLng: { latitude: lat, longitude: lng } } })
  const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.geoJsonLinestring',
    },
    body: JSON.stringify({
      origin: point(from),
      destination: point(to),
      travelMode: mode === 'walk' ? 'WALK' : 'DRIVE',
      ...(mode === 'drive' ? { routingPreference: 'TRAFFIC_AWARE' } : {}),
      polylineEncoding: 'GEO_JSON_LINESTRING',
    }),
  })
  if (!res.ok) throw new Error('Google directions aren’t available for this key')
  const route = (await res.json()).routes?.[0]
  const line: LngLat[] | undefined = route?.polyline?.geoJsonLinestring?.coordinates
  if (!route || !line || line.length < 2) return null
  return { ms: parseFloat(route.duration) * 1000, metres: route.distanceMeters ?? 0, line }
}
