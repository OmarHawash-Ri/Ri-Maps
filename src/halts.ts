/** Places to stop at on the way. `stay`: minutes there, 0 for one that is only driven through. */
import { metresBetween, type LngLat, type Place } from './geo'

export interface Halt extends Place { stay: number }

export const MAX_HALTS = 6
const STAYS = [0, 10, 30, 60]
export const stayName = (minutes: number) => (minutes === 0 ? 'No wait' : minutes < 60 ? `${minutes} min` : `${minutes / 60} h`)
export const nextStay = (minutes: number) => STAYS[(STAYS.indexOf(minutes) + 1) % STAYS.length]
export const newHalt = (place: Place): Halt => ({ ...place, stay: 10 })

export const staysMs = (halts: Halt[]) => halts.reduce((sum, h) => sum + h.stay, 0) * 60_000

/**
 * The order that makes the shortest way, by straight lines. Every order is tried: with six stops that is 720.
 */
export function bestOrder<T extends { at: LngLat }>(from: LngLat, halts: T[], to: LngLat): T[] {
  let best = { metres: Infinity, order: halts }
  const go = (at: LngLat, left: T[], order: T[], metres: number) => {
    if (metres >= best.metres) return
    if (!left.length) {
      const all = metres + metresBetween(at, to)
      // As given wins a tie, so nothing is moved for no reason.
      if (all < best.metres - 1) best = { metres: all, order }
      return
    }
    left.forEach((h, i) => go(h.at, left.filter((_, j) => j !== i), [...order, h], metres + metresBetween(at, h.at)))
  }
  go(from, halts, [], 0)
  return best.order
}
