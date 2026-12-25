import { Capacitor, registerPlugin } from '@capacitor/core'
import { AVERAGE_SONG_MS, type Plan } from './engine'
import type { Path } from './geo'
import type { Theme } from './settings'

/** The iPhone app's own part: widgets, the live trip, CarPlay. See iphone/Sources. */
interface TripPlugin {
  plan(options: { card?: string }): Promise<{ shared?: boolean }>
  start(options: { card: string; line: number[][] }): Promise<{ live: boolean }>
  playing(options: { index: number }): Promise<void>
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

export const tripCard = {
  plan: (trip: CardTrip | null) => quietly(() => Trip.plan(trip ? { card: JSON.stringify(cardOf(trip)) } : {})),
  start: (trip: CardTrip, path: Path) => quietly(() => Trip.start({ card: JSON.stringify(cardOf(trip)), line: lineOf(path) })),
  playing: (index: number) => quietly(() => Trip.playing({ index })),
  end: () => quietly(() => Trip.end()),
}
