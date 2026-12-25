import type { LngLat } from './geo'

/** A song and the street it played on. Kept on this device only. */
export interface Memory { title: string; artist: string; image?: string; colour: string; street: string; line: LngLat[]; times: number; last: number }

const MOST = 250
const POINTS = 24

const lighter = (line: LngLat[]): LngLat[] => {
  const step = Math.max(1, (line.length - 1) / (POINTS - 1))
  const count = Math.min(POINTS, line.length)
  return Array.from({ length: count }, (_, i) => line[Math.min(line.length - 1, Math.round(i * step))].map((n) => Number(n.toFixed(5))) as LngLat)
}

/** The same song on the same street counts up. Newest first. */
export function remember(list: Memory[], heard: Omit<Memory, 'times' | 'last'>, now = Date.now()): Memory[] {
  const same = list.find((m) => m.title === heard.title && m.artist === heard.artist && m.street === heard.street && heard.street !== '')
  return [{ ...heard, line: lighter(heard.line), times: (same?.times ?? 0) + 1, last: now }, ...list.filter((m) => m !== same)].slice(0, MOST)
}

export function when(last: number, now = Date.now()): string {
  const day = (t: number) => new Date(t).setHours(0, 0, 0, 0)
  const days = Math.round((day(now) - day(last)) / 86_400_000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `on ${new Date(last).toLocaleDateString('en-GB', { weekday: 'long' })}`
  return `on ${new Date(last).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`
}
