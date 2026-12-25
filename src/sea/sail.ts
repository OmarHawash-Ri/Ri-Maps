import { fetchWays, greatCircle, joinRoutes, metresBetween, type LngLat, type Route } from '../geo'
import { berth, flood, lane, readChart, type Chart } from './lanes'
import { PORTS, type Port } from './ports'

/** 20 knots, as a passenger ship goes. */
const SHIP = 10.3
/** What driving counts for when harbours are compared, in metres a second. Slow on purpose: people board near home unless a longer drive saves a lot of sea. */
const CAR = 4
/** Nobody drives further than this to reach a ship. */
const REACH = 1_500_000
/** Closer than this to the harbour, there is nothing to drive. */
const AT_PORT = 4_000

let chart: Chart | null = null
const load = async () => (chart ??= readChart((await import('./chart.json')).default.runs))

const nearest = (at: LngLat, many: number): (Port & { away: number })[] =>
  PORTS.map((p) => ({ ...p, away: metresBetween(p.at, at) })).filter((p) => p.away < REACH).sort((a, b) => a.away - b.away).slice(0, many)

const sum = (line: LngLat[]) => line.slice(1).reduce((n, p, i) => n + metresBetween(line[i], p), 0)

/** From one harbour to the other, along the shortest open water. */
function voyage(line: LngLat[], from: Port, to: Port): Route {
  const corners = [from.at, ...line, to.at]
  const whole = corners.slice(1).reduce<LngLat[]>((out, p, i) => [...out, ...greatCircle(corners[i], p, Math.max(1, Math.ceil(metresBetween(corners[i], p) / 80_000))).slice(1)], [from.at])
  // Across the date line the count goes on, so the line doesn't run back round the world.
  for (let i = 1; i < whole.length; i++) whole[i] = [whole[i][0] + Math.round((whole[i - 1][0] - whole[i][0]) / 360) * 360, whole[i][1]]
  const metres = sum(whole)
  return {
    ms: (metres / SHIP) * 1000, metres, line: whole, sea: [[0, 1]], ports: [from.name, to.name],
    turns: [{ m: 0, type: 'board', side: 'straight', road: from.name }, { m: metres, type: 'land', side: 'straight', road: to.name }],
  }
}

/** Drive to a harbour, sail round the land, and drive on. Null when no harbour is in reach, or the sea is no help. */
export async function fetchSail(from: LngLat, to: LngLat, signal: AbortSignal): Promise<Route | null> {
  const sea = await load()
  const starts = nearest(from, 7)
  const found: { a: Port; b: Port; line: () => LngLat[]; cost: number }[] = []
  for (const b of nearest(to, 3)) {
    const goal = berth(sea, b.at)
    if (goal === null) continue
    const all = flood(sea, goal)
    for (const a of starts) {
      const start = berth(sea, a.at)
      if (a.name === b.name || start === null || !Number.isFinite(all.metres[start])) continue
      found.push({ a, b, line: () => lane(sea, all, start), cost: a.away / CAR + all.metres[start] / SHIP + b.away / CAR })
    }
  }
  found.sort((x, y) => x.cost - y.cost)

  const drive = async (x: LngLat, y: LngLat) => (metresBetween(x, y) < AT_PORT ? null : ((await fetchWays('drive', x, y, signal))[0] ?? undefined))
  for (const { a, b, line } of found.slice(0, 4)) {
    // Undefined: no road goes there, as when the nearest harbour is on another island.
    const there = await drive(from, a.at)
    const on = there === undefined ? undefined : await drive(b.at, to)
    if (there === undefined || on === undefined) continue
    return joinRoutes([...(there ? [there] : []), voyage(line(), a, b), ...(on ? [on] : [])])
  }
  return null
}

/** Whether it is worth offering a ship at all: far enough apart, with a harbour near each end that isn't the same one. */
export function canSail(from: LngLat, to: LngLat): boolean {
  if (metresBetween(from, to) < 120_000) return false
  const [a, b] = [nearest(from, 1)[0], nearest(to, 1)[0]]
  return !!a && !!b && a.name !== b.name && a.away < 250_000 && b.away < 250_000
}
