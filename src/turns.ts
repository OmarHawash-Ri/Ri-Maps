import type { LngLat, Mode } from './geo'
import type { Plan } from './engine'

export type Side = 'left' | 'right' | 'slight left' | 'slight right' | 'sharp left' | 'sharp right' | 'straight' | 'uturn'
export interface Lane { sides: Side[]; use: boolean }
export interface Turn {
  /** Metres from the start of the route. */
  m: number
  type: 'depart' | 'turn' | 'keep' | 'exit' | 'ramp' | 'merge' | 'roundabout' | 'arrive' | 'stop' | 'board' | 'land'
  side: Side
  /** The road it leads onto. */
  road: string
  /** Which way out of a roundabout, counted from 1. */
  exit?: number
  lanes?: Lane[]
}

/** One step as the route service (OSRM) gives it. */
export interface Step {
  name?: string
  ref?: string
  destinations?: string
  distance: number
  geometry: { coordinates: LngLat[] }
  maneuver: { type: string; modifier?: string; exit?: number }
  intersections?: { lanes?: { valid: boolean; indications: string[] }[] }[]
}

const TYPES: Record<string, Turn['type']> = {
  depart: 'depart', arrive: 'arrive', fork: 'keep', merge: 'merge', 'on ramp': 'ramp', 'off ramp': 'exit', roundabout: 'roundabout', rotary: 'roundabout',
}

/** The step as something to tell a driver, or null when there is nothing to do. */
export function readTurn(step: Step, m: number): Turn | null {
  const { type, modifier, exit } = step.maneuver
  const side = (modifier ?? 'straight') as Side
  const kind = TYPES[type] ?? 'turn'
  if (/^exit r/.test(type) || type === 'new name' || type === 'notification') return null
  if (kind === 'turn' && side === 'straight') return null
  const lanes = step.intersections?.[0]?.lanes?.map((l) => ({ sides: l.indications.map((s) => (s === 'none' ? 'straight' : s) as Side), use: l.valid }))
  return {
    m, type: kind, side,
    road: step.name || step.ref || step.destinations?.split(/[:,]/).pop()?.trim() || '',
    ...(kind === 'roundabout' && exit ? { exit } : {}),
    ...(lanes && lanes.length > 1 && lanes.some((l) => !l.use) && lanes.some((l) => l.use && l.sides.some((s) => s.split(' ').pop() === side.split(' ').pop())) ? { lanes } : {}),
  }
}

const NTH = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth']

export function sayTurn({ type, side, road, exit }: Turn): string {
  const onto = road ? ` onto ${road}` : ''
  if (type === 'board') return `board the ship at ${road}`
  if (type === 'land') return `leave the ship at ${road}`
  if (type === 'stop') return `you reach ${road}`
  if (type === 'arrive') return side === 'left' || side === 'right' ? `you arrive, on the ${side}` : 'you arrive'
  if (type === 'roundabout') return exit ? `at the roundabout, take the ${NTH[exit] ?? `${exit}th`} exit${onto}` : `go round the roundabout${onto}`
  if (side === 'uturn') return `make a U-turn${onto}`
  const way = side === 'straight' ? 'straight on' : side.includes('left') ? 'left' : 'right'
  if (type === 'keep') return way === 'straight on' ? `go straight on${onto}` : `keep ${way}${onto}`
  if (type === 'exit') return `take the exit${way === 'straight on' ? '' : ` on the ${way}`}${onto}`
  if (type === 'ramp') return `take the slip road${onto}`
  if (type === 'merge') return `merge${onto}`
  return `${side.startsWith('slight') ? `bear ${way}` : `turn ${side}`}${onto}`
}

/** Metres as a person would say them. */
export function sayDistance(metres: number, miles: boolean): string {
  if (miles) {
    const mi = metres / 1609.34
    if (mi < 0.2) return `${Math.max(50, Math.round((metres * 1.094) / 50) * 50)} yards`
    if (mi < 0.38) return 'a quarter of a mile'
    if (mi < 0.75) return 'half a mile'
    const n = Math.round(mi)
    return n <= 1 ? 'one mile' : `${n} miles`
  }
  if (metres < 950) return `${metres < 100 ? Math.max(10, Math.round(metres / 10) * 10) : Math.round(metres / 50) * 50} metres`
  const km = Math.round(metres / 500) / 2
  return km === 1 ? 'one kilometre' : `${km} kilometres`
}

/** The next thing to do, and the one straight after it when they come close together. */
export function ahead(turns: Turn[], metres: number): { index: number; turn: Turn; then: Turn | null } | null {
  const index = turns.findIndex((t) => t.type !== 'depart' && t.m > metres)
  if (index < 0) return null
  const after = turns[index + 1]
  return { index, turn: turns[index], then: after && after.m - turns[index].m < 250 ? after : null }
}

/** The name of the road at a point of the route. */
export const roadAt = (turns: Turn[], metres: number): string => turns.filter((t) => t.m <= metres && t.road && t.type !== 'stop').pop()?.road ?? ''

export interface Cue { text: string; /** Good to say aloud: the turn falls where one song hands over to the next. */ aloud: boolean }

/** Where a turn falls in the music. `at` is its share of the route. */
export function songCue(plan: Plan | null, at: number): Cue | null {
  if (!plan?.songs.length) return null
  const ms = at * plan.tripMs
  let start = 0
  for (const [i, song] of plan.songs.entries()) {
    const end = start + song.ms
    if (ms < end) {
      if (i > 0 && ms - start < 12_000) return { text: `as “${song.title}” starts`, aloud: true }
      if (end - ms < 12_000) return { text: `as “${song.title}” ends`, aloud: true }
      const s = Math.round((ms - start) / 1000)
      return { text: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} into “${song.title}”`, aloud: false }
    }
    start = end
  }
  return null
}

/**
 * What to say now, if anything. Each turn is announced from far off, again when it is near, and once more as it comes.
 * `said` remembers what has been said, and is updated here.
 */
export function announce(turns: Turn[], metres: number, speed: number, mode: Mode, miles: boolean, said: Set<string>, cueOf?: (t: Turn) => Cue | null): string | null {
  const next = ahead(turns, metres)
  if (!next) return null
  const { index, turn, then } = next
  const left = turn.m - metres
  const since = turn.m - (turns[index - 1]?.m ?? 0)
  const now = mode === 'walk' ? 15 : Math.max(35, speed * 4)
  const near = mode === 'walk' ? 60 : Math.max(200, speed * 16)
  const stage = left <= now ? 'now' : left <= near ? 'near' : mode === 'drive' && left <= 1100 && since > 1800 ? 'far' : null
  if (!stage) return null
  const order = ['far', 'near', 'now']
  if (order.slice(order.indexOf(stage)).some((s) => said.has(`${index}:${s}`))) return null
  said.add(`${index}:${stage}`)
  const what = sayTurn(turn)
  const cue = cueOf?.(turn)
  const music = cue?.aloud && turn.type !== 'arrive' && turn.type !== 'stop' ? `, ${cue.text.replace(/[“”]/g, '')}` : ''
  if (stage === 'now') {
    const after = then && then.type !== 'arrive' ? `, then ${sayTurn(then)}` : ''
    return `${what[0].toUpperCase()}${what.slice(1)}${after}`
  }
  return `In ${sayDistance(left, miles)}, ${what}${music}`
}
