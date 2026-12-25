import { Capacitor, registerPlugin } from '@capacitor/core'
import { AVERAGE_SONG_MS, type Plan } from './engine'
import { usesMiles, type Path } from './geo'
import type { Theme } from './settings'
import { sayTurn, type Side, type Turn } from './turns'

/** The iPhone app's own part: widgets, the live trip, CarPlay. See iphone/Sources. */
interface TripPlugin {
  plan(options: { card?: string }): Promise<{ shared?: boolean }>
  /** Again for a new route: the same live trip goes on. `why`: what stopped it from showing, `off` being the phone's own switch. */
  start(options: { card: string; line: number[][]; metres: number; miles: boolean; turns: LiveTurn[]; pretend: boolean }): Promise<{ live: boolean; why?: string }>
  playing(options: { index: number }): Promise<void>
  moved(options: { done: number }): Promise<void>
  end(): Promise<void>
}

const Trip = registerPlugin<TripPlugin>('Trip')
const available = Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('Trip')
// The trip itself never waits for a widget, and never fails because of one.
const quietly = (work: () => Promise<unknown>) => {
  if (available) void work().catch((e) => console.warn('Trip widget:', e))
}

export interface CardTrip {
  to: string
  meta: string
  count: number
  plan: Plan | null
  colours: string[]
  walking: boolean
  hyper: boolean
  who: string
  theme: Theme
}

export function cardOf({ to, meta, count, plan, colours, walking, hyper, who, theme }: CardTrip) {
  return {
    to, distance: meta, walking, hyper, who, theme, state: 'planned',
    // The last song may end after arriving, so the count follows the trip and not the music.
    songs: Array.from({ length: count }, (_, i) => ({
      title: plan?.songs[i].title ?? `Song ${i + 1}`,
      seconds: Math.round((plan?.songs[i].ms ?? AVERAGE_SONG_MS) / 1000),
      colour: colours[i],
    })),
  }
}

/** At most 400 points, which keeps a city street within a few metres and a long motorway within the 250 the count allows. */
export const lineOf = (path: Path, points = 400): number[][] =>
  Array.from({ length: points }, (_, i) => path.at(i / (points - 1)).map((n) => Number(n.toFixed(5))))

/** A turn as the Dynamic Island shows it. `at`: its share of the route, 0 to 1. `symbol`: Apple's name for the arrow. */
export interface LiveTurn { at: number; symbol: string; road: string }

const ARROWS: Record<Side, string> = {
  left: 'arrow.turn.up.left', 'sharp left': 'arrow.turn.up.left', 'slight left': 'arrow.up.left',
  right: 'arrow.turn.up.right', 'sharp right': 'arrow.turn.up.right', 'slight right': 'arrow.up.right', straight: 'arrow.up', uturn: 'arrow.uturn.down',
}

export const liveTurns = (turns: Turn[], metres: number): LiveTurn[] =>
  turns.filter((t) => t.type !== 'depart').map((t) => ({
    at: Number(Math.min(1, t.m / Math.max(1, metres)).toFixed(6)),
    symbol: t.type === 'arrive' ? 'mappin' : t.type === 'stop' ? 'flag.fill' : t.type === 'board' || t.type === 'land' ? 'ferry.fill' : t.type === 'roundabout' ? 'arrow.counterclockwise' : t.type === 'merge' ? 'arrow.merge' : (ARROWS[t.side] ?? 'arrow.up'),
    // A road without a name still needs a word for what to do.
    road: t.type === 'arrive' ? '' : (t.type === 'board' || t.type === 'land' ? '' : [t.type === 'roundabout' && t.exit ? `Exit ${t.exit}` : '', t.road].filter(Boolean).join(', ')) || sayTurn(t).replace(/^./, (c) => c.toUpperCase()),
  }))

export const tripCard = {
  plan: (trip: CardTrip | null) => quietly(() => Trip.plan(trip ? { card: JSON.stringify(cardOf(trip)) } : {})),
  /** `off`: Live Activities are switched off for the app, so the lock screen and Dynamic Island stay empty. */
  start: (trip: CardTrip, path: Path, turns: Turn[], pretend: boolean, off: () => void) =>
    quietly(async () => {
      const { live, why } = await Trip.start({ card: JSON.stringify(cardOf(trip)), line: lineOf(path), metres: path.metres, miles: usesMiles, turns: liveTurns(turns, path.metres), pretend })
      if (live) return
      if (why === 'off') off()
      else console.warn('Live trip:', why)
    }),
  playing: (index: number) => quietly(() => Trip.playing({ index })),
  /** On a what-if trip, where the pretend car is. */
  moved: (done: number) => quietly(() => Trip.moved({ done })),
  end: () => quietly(() => Trip.end()),
}
