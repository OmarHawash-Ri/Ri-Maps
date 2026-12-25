import { describe, expect, it } from 'vitest'
import { metresBetween, type LngLat } from '../geo'
import chart from './chart.json'
import { berth, flood, lane, readChart } from './lanes'
import { PORTS } from './ports'

const sea = readChart(chart.runs)
const port = (name: string) => PORTS.find((p) => p.name === name)!.at
const length = (line: LngLat[]) => line.slice(1).reduce((sum, p, i) => sum + metresBetween(line[i], p), 0)
const sail = (from: string, to: string) => lane(sea, flood(sea, berth(sea, port(to))!), berth(sea, port(from))!)
const miles = (from: string, to: string) => length(sail(from, to)) / 1852

describe('sea lanes', () => {
  it('reach every port from every other', () => {
    const from = flood(sea, berth(sea, port('Southampton'))!)
    const cutOff = PORTS.filter((p) => {
      const b = berth(sea, p.at)
      return b === null || !Number.isFinite(from.metres[b])
    })
    expect(cutOff.map((p) => p.name)).toEqual([])
  })
  // Sea miles as shipping tables give them. Half-degree squares are allowed to be a tenth out.
  it.each([
    ['Southampton', 'New York', 3150], ['Rotterdam', 'Singapore', 8300], ['Tokyo', 'Los Angeles', 4840], ['Cape Town', 'Singapore', 5600],
    ['New York', 'Los Angeles', 4930], ['Sydney', 'Auckland', 1275], ['Mumbai', 'Suez', 2960], ['Barcelona', 'Genoa', 350],
  ])('%s to %s is about as far as ships say', (a, b, want) => {
    const off = Math.round((miles(a, b) / want - 1) * 100)
    expect(Math.abs(off), `${off}% off`).toBeLessThan(11)
  })
  it('go through the canals', () => {
    // Along the line, not only at its corners.
    const near = (line: LngLat[], [x, y]: LngLat) => line.slice(1).some((p, i) => Array.from({ length: 200 }, (_, k) => k / 200).some((t) => metresBetween([line[i][0] + (p[0] - line[i][0]) * t, line[i][1] + (p[1] - line[i][1]) * t], [x, y]) < 90_000))
    expect(near(sail('Rotterdam', 'Singapore'), [32.4, 30.5])).toBe(true)
    expect(near(sail('New York', 'Los Angeles'), [-79.7, 9.1])).toBe(true)
  })
})
