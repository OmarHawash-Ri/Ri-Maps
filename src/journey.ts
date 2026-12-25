import { useSyncExternalStore } from 'react'
import gsap from 'gsap'

/**
 * One clock for the two moving moments, so the sign and the road always agree:
 * "draw" lays the route song by song, "fly" travels along it.
 */
export interface Journey { kind: 'draw' | 'fly' | null; at: number }

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

let state: Journey = { kind: null, at: 1 }
let tween: gsap.core.Tween | null = null
const listeners = new Set<() => void>()

function set(next: Journey) {
  state = next
  listeners.forEach((fn) => fn())
}

export const journey = {
  get: () => state,
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => void listeners.delete(fn)
  },
  run(kind: 'draw' | 'fly', seconds: number) {
    tween?.kill()
    if (calm()) return set({ kind: null, at: 1 })
    const clock = { at: 0 }
    set({ kind, at: 0 })
    tween = gsap.to(clock, {
      at: 1,
      duration: seconds,
      ease: kind === 'draw' ? 'power2.inOut' : 'none',
      onUpdate: () => set({ kind, at: clock.at }),
      onComplete: () => set({ kind: null, at: 1 }),
    })
  },
  stop() {
    tween?.kill()
    set({ kind: null, at: 1 })
  },
}

/** Re-renders only when the selected value changes, not on every frame. */
export const useJourney = <T extends string | number | boolean | null>(select: (j: Journey) => T): T =>
  useSyncExternalStore(journey.subscribe, () => select(state))
