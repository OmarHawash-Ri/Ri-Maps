import { describe, expect, it } from 'vitest'
import { liveTurns } from './tripCard'
import type { Turn } from './turns'

const turn = (m: number, more: Partial<Turn>): Turn => ({ m, type: 'turn', side: 'left', road: '', ...more })

describe('turns for the Dynamic Island', () => {
  it('gives each its place, arrow and road', () => {
    expect(liveTurns([
      turn(0, { type: 'depart' }), turn(250, { road: 'Oakley Street' }), turn(500, { type: 'roundabout', side: 'right', exit: 2, road: 'A4' }),
      turn(700, { side: 'slight right' }), turn(1000, { type: 'arrive', side: 'straight', road: 'Home' }),
    ], 1000)).toEqual([
      { at: 0.25, symbol: 'arrow.turn.up.left', road: 'Oakley Street' },
      { at: 0.5, symbol: 'arrow.counterclockwise', road: 'Exit 2, A4' },
      { at: 0.7, symbol: 'arrow.up.right', road: 'Bear right' },
      { at: 1, symbol: 'mappin', road: '' },
    ])
  })
})
