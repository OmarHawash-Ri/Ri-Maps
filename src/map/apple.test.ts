import { describe, expect, it } from 'vitest'
import { screenOf, type Camera } from './apple'

// North up, the whole world 36 000 points wide, looking at London.
const camera: Camera = { lng: -0.12, lat: 51.5, x: 200, y: 300, ex: 36_000, ey: 0 }

describe('places on Apple’s map', () => {
  it('puts the centre in the middle', () => {
    expect(screenOf(camera, [-0.12, 51.5])).toEqual({ x: 200, y: 300 })
  })
  it('puts east to the right and north up', () => {
    const east = screenOf(camera, [0.88, 51.5])
    expect(east.x).toBeCloseTo(300)
    expect(east.y).toBeCloseTo(300)
    expect(screenOf(camera, [-0.12, 52]).y).toBeLessThan(300)
  })
  it('turns with the map', () => {
    // Heading east: east is now up the screen.
    const up = screenOf({ ...camera, ex: 0, ey: -36_000 }, [0.88, 51.5])
    expect(up.x).toBeCloseTo(200)
    expect(up.y).toBeCloseTo(200)
  })
})
