import { describe, expect, it } from 'vitest'
import { meant, rubber, spring } from './pull'

describe('letting go of a sheet', () => {
  it('starts where the finger left it and ends at home', () => {
    const path = spring(200)
    expect(path[0]).toBe(200)
    expect(path.at(-1)).toBe(0)
    expect(path.length / 60).toBeLessThan(0.7)
  })
  it('comes home without swinging back and forth', () => {
    const path = spring(-300)
    expect(path.every((y, i) => !i || y >= path[i - 1])).toBe(true)
  })
  it('passes home at most once, however hard it is thrown', () => {
    const path = spring(60, -9)
    const sides = path.filter((y) => Math.abs(y) > 0.5).map(Math.sign)
    expect(sides.filter((s, i) => i && s !== sides[i - 1]).length).toBeLessThanOrEqual(1)
    expect(Math.min(...path)).toBeGreaterThan(-60)
  })
  it('tells a pull from a slip', () => {
    expect(meant(90, 0)).toBe('down')
    expect(meant(-90, 0)).toBe('up')
    expect(meant(30, 0)).toBeNull()
  })
  it('counts a quick flick', () => {
    expect(meant(25, 0.8)).toBe('down')
    expect(meant(-25, -0.8)).toBe('up')
  })
  it('stays when it was pulled one way and flicked back', () => {
    expect(meant(120, -1.5)).toBeNull()
  })
  it('gives less the further it is pulled', () => {
    expect(rubber(20, 90)).toBeLessThan(20)
    expect(rubber(40, 90) - rubber(20, 90)).toBeLessThan(rubber(20, 90))
    expect(rubber(5000, 90)).toBeLessThan(90)
  })
})
