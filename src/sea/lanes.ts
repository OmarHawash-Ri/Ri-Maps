/** Finds a ship's way round the land, on a chart of half-degree squares. See tools/sea-chart.mjs. */
import { greatCircle, metresBetween, type LngLat } from '../geo'

const W = 720
const H = 360
const STEP = 55_600 // metres in half a degree

export interface Chart { sea: Uint8Array }

export function readChart(runs: string): Chart {
  const sea = new Uint8Array(W * H)
  let [at, value, i] = [0, 0, 0]
  while (i < runs.length) {
    let [n, shift, byte] = [0, 0, 0]
    do {
      byte = runs.charCodeAt(i++) - 63
      n |= (byte & 31) << shift
      shift += 5
    } while (byte >= 32)
    if (value) sea.fill(1, at, at + n)
    at += n
    value ^= 1
  }
  return { sea }
}

const cellOf = ([lng, lat]: LngLat) => Math.min(H - 1, Math.max(0, Math.floor((90 - lat) * 2))) * W + (((Math.floor((lng + 180) * 2) % W) + W) % W)
const centre = (cell: number): LngLat => [-180 + ((cell % W) + 0.5) / 2, 90 - (Math.floor(cell / W) + 0.5) / 2]

/** The nearest square of open sea, for a port that lies up a river or behind a cape. */
export function berth({ sea }: Chart, at: LngLat): number | null {
  const from = cellOf(at)
  let best: number | null = null
  let least = 260_000
  const [x, y] = [from % W, Math.floor(from / W)]
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -8; dx <= 8; dx++) {
      if (y + dy < 0 || y + dy >= H) continue
      const cell = (y + dy) * W + ((x + dx + W) % W)
      const metres = sea[cell] ? metresBetween(at, centre(cell)) : Infinity
      if (metres < least) [best, least] = [cell, metres]
    }
  }
  return best
}

export interface Flood { metres: Float32Array; next: Int32Array }

/** The way to one square from everywhere at once (Dijkstra), so that many ports can be compared for the price of one. */
export function flood({ sea }: Chart, goal: number): Flood {
  const metres = new Float32Array(W * H).fill(Infinity)
  const next = new Int32Array(W * H).fill(-1)
  // A queue in bands of 20 km: distances here are never so close that the order within a band matters.
  const BAND = 20_000
  const bands: number[][] = []
  const push = (cell: number, m: number) => (bands[Math.floor(m / BAND)] ??= []).push(cell)
  metres[goal] = 0
  push(goal, 0)
  for (let b = 0; b < bands.length; b++) {
    const band = bands[b]
    if (!band) continue
    for (let i = 0; i < band.length; i++) {
      const cell = band[i]
      const here = metres[cell]
      if (Math.floor(here / BAND) !== b) continue // reached by a shorter way since
      const y = Math.floor(cell / W)
      const x = cell - y * W
      const wide = STEP * Math.cos(((90 - (y + 0.5) / 2) * Math.PI) / 180)
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= H) continue
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue
          const to = ny * W + ((x + dx + W) % W)
          if (!sea[to]) continue
          const m = here + (dx && dy ? Math.hypot(wide, STEP) : dx ? wide : STEP)
          if (m < metres[to] - 1) {
            metres[to] = m
            next[to] = cell
            push(to, m)
          }
        }
      }
    }
  }
  return { metres, next }
}

/** Open water all the way along the shortest line between two places. */
function clear({ sea }: Chart, a: LngLat, b: LngLat): boolean {
  const steps = Math.max(1, Math.ceil(metresBetween(a, b) / 14_000))
  return greatCircle(a, b, steps).every((p) => sea[cellOf(p)])
}

/** The lane from a square to the flood's goal, pulled tight so it crosses open sea in one sweep. */
export function lane(chart: Chart, { next }: Flood, start: number): LngLat[] {
  const cells: LngLat[] = []
  for (let c = start; c >= 0; c = next[c]) cells.push(centre(c))
  const out: LngLat[] = [cells[0]]
  let i = 0
  while (i < cells.length - 1) {
    // Tries far ahead first, and closer each time.
    let j = cells.length - 1
    while (j > i + 1 && !clear(chart, cells[i], cells[j])) j = i + Math.max(1, Math.floor((j - i) * 0.82))
    out.push(cells[j])
    i = j
  }
  return out
}
