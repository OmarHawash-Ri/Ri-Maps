export interface Point { x: number; y: number }
export interface Size { w: number; h: number }
export interface Rect extends Point, Size {}
export interface Placed extends Rect {
  /** The pointer line, from the road to the box. */
  line: Point[]
  /** Only the number fits here. */
  small: boolean
}

const GAP = 8
const REACH = [30, 46, 66, 92, 124, 164, 210]
const DIRECTIONS = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8)

const overlap = (a: Rect, b: Rect, gap = 0) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + gap) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + gap)

const inside = (p: Point, r: Rect, gap = 0) => p.x > r.x - gap && p.x < r.x + r.w + gap && p.y > r.y - gap && p.y < r.y + r.h + gap

function crosses(a: Point, b: Point, c: Point, d: Point): boolean {
  const side = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)
}

const hitsRect = (a: Point, b: Point, r: Rect) =>
  inside(a, r) || inside(b, r) ||
  crosses(a, b, { x: r.x, y: r.y }, { x: r.x + r.w, y: r.y + r.h }) || crosses(a, b, { x: r.x + r.w, y: r.y }, { x: r.x, y: r.y + r.h })

/** Leaves the road at an angle, then runs level into the side of the box, as on a technical drawing. */
export function pointer(from: Point, box: Rect): Point[] {
  const middle = { x: box.x + box.w / 2, y: box.y + box.h / 2 }
  if (from.x < box.x - 10 || from.x > box.x + box.w + 10) {
    const left = from.x < middle.x
    const edge = { x: left ? box.x : box.x + box.w, y: middle.y }
    const elbow = { x: edge.x + (left ? -10 : 10), y: middle.y }
    return [from, elbow, edge]
  }
  const x = Math.min(box.x + box.w - 12, Math.max(box.x + 12, from.x))
  return [from, { x, y: from.y < middle.y ? box.y : box.y + box.h }]
}

/**
 * Finds a free spot for a box near each point of the road: on the page, off the road, clear of everything else.
 * A box that doesn't fit shrinks to its number, and is left out (null) only if even that has nowhere to go. `before` keeps boxes where they were when that still works.
 */
export function placeBoxes(points: Point[], sizes: Size[], road: Point[], keepClear: Rect[], page: Rect, before: (Point | null)[] = [], small: Size = { w: 32, h: 32 }): (Placed | null)[] {
  const placed: (Placed | null)[] = points.map(() => null)

  const cost = (box: Rect, i: number): number => {
    const from = points[i]
    if (box.x < page.x || box.y < page.y || box.x + box.w > page.x + page.w || box.y + box.h > page.y + page.h) return Infinity
    if (keepClear.some((r) => overlap(box, r, GAP) > 0)) return Infinity
    let total = 0
    for (const p of road) if (inside(p, box, GAP)) total += 30
    const line = pointer(from, box)
    for (const [j, other] of placed.entries()) {
      if (j === i) continue
      if (inside(points[j], box, 10)) total += 400
      if (!other) continue
      if (overlap(box, other, GAP) > 0) return Infinity
      for (let k = 1; k < line.length; k++) {
        if (hitsRect(line[k - 1], line[k], other)) total += 500
        for (let m = 1; m < other.line.length; m++) {
          if (crosses(line[k - 1], line[k], other.line[m - 1], other.line[m])) total += 350
          if (hitsRect(other.line[m - 1], other.line[m], box)) total += 500
        }
      }
    }
    const reach = Math.hypot(line[line.length - 1].x - from.x, line[line.length - 1].y - from.y)
    const lean = Math.abs(box.x + box.w / 2 - from.x)
    return total + reach * 0.8 + lean * 0.35
  }

  const bestSpot = (i: number, { w, h }: Size, isSmall: boolean): Placed | null => {
    const from = points[i]
    const onPage = (x: number, y: number): Rect => ({
      x: Math.min(page.x + page.w - w, Math.max(page.x, x)), y: Math.min(page.y + page.h - h, Math.max(page.y, y)), w, h,
    })
    const spots = REACH.flatMap((reach) =>
      DIRECTIONS.map((angle) => onPage(from.x + Math.cos(angle) * (reach + w / 2) - w / 2, from.y + Math.sin(angle) * (reach + h / 2) - h / 2)),
    )
    const old = before[i]
    if (old) spots.push({ x: from.x + old.x, y: from.y + old.y, w, h })
    let best: Placed | null = null
    let lowest = 900 // dearer than this means drawn over something: better to shrink, or leave it out
    spots.forEach((spot, n) => {
      const price = cost(spot, i) - (old && n === spots.length - 1 ? 250 : 0)
      if (price >= lowest) return
      lowest = price
      best = { ...spot, line: pointer(from, spot), small: isSmall }
    })
    return best
  }

  // Go round three times: early boxes get a chance to move once the later ones are down.
  for (let round = 0; round < 3; round++) {
    points.forEach((from, i) => {
      placed[i] = null
      if (!inside(from, page)) return
      placed[i] = bestSpot(i, sizes[i], false) ?? bestSpot(i, small, true)
    })
  }
  return placed
}

/** Which songs get a box when there isn't room for all: the first, any after a break, then an even spread. */
export function pickSongs(songs: number, breaks: number[], room: number): number[] {
  if (songs <= room) return Array.from({ length: songs }, (_, i) => i)
  const chosen = new Set([0, ...breaks.map((b) => b + 1)].slice(0, room))
  const step = songs / room
  for (let i = 1; chosen.size < room && i < songs; i++) {
    const song = Math.min(songs - 1, Math.round(i * step))
    if (![...chosen].some((c) => Math.abs(c - song) < step * 0.5)) chosen.add(song)
    if (i * step > songs) break
  }
  return [...chosen].sort((a, b) => a - b)
}
