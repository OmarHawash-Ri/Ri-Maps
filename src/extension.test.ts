import { expect, it } from 'vitest'
import '../extension/duration.js'

const { parseMinutes, songLabel } = (globalThis as unknown as {
  riMaps: { parseMinutes(t: string): number | null; songLabel(m: number, s: number): string }
}).riMaps

it('reads travel times', () => {
  const times = { '14 min': 14, '1 hr 5 min': 65, '2 h': 120, '1 h 20 min': 80, '14 мин': 14, '1 ч 5 мин.': 65, '1 sa. 10 dk.': 70 }
  for (const [text, minutes] of Object.entries(times)) expect(parseMinutes(text), text).toBe(minutes)
})
it('ignores everything else', () => {
  for (const text of ['', '14', '3.0 mi', '14 min walk', 'every 10 min', '14:30', '0 min', '500 m', '500 м', '500 m away', '25 May'])
    expect(parseMinutes(text), text).toBeNull()
})
it('labels songs', () => {
  expect([songLabel(14, 210), songLabel(1, 210)]).toEqual(['4 songs', '1 song'])
})
