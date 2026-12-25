import { type RefObject, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'

export type Pull = 'up' | 'down'
interface Options {
  /** Off where the sheet doesn't move, as on wide screens. */
  on: boolean
  /** Where a finger may take hold. The whole sheet, if left out. */
  hold?: RefObject<HTMLElement | null>
  /** Which ways lead somewhere. The other way gives a little, then springs back. */
  ways: Pull[]
  /** Let go after a real pull. */
  onPull: (way: Pull) => void
}

const START = 8
const FAR = 56
const FLICK = 0.45 // pixels a millisecond
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

/** Slides an element from where it was on screen to where it is now. */
export function settle(el: HTMLElement, from: number) {
  const by = from - el.getBoundingClientRect().top
  if (Math.abs(by) < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  el.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 340, easing: EASE })
}

/** Lets a finger pull a sheet up or down. Taps on what is inside it still work. */
export function usePull(sheet: RefObject<HTMLElement | null>, options: Options) {
  const latest = useRef(options)
  latest.current = options
  useEffect(() => {
    const el = sheet.current
    const grip = options.hold ? options.hold.current : el
    if (!options.on || !el || !grip) return
    let start: { id: number; x: number; y: number } | null = null
    let pulling = false
    let last = { y: 0, t: 0, speed: 0 }

    const down = (e: PointerEvent) => {
      if (!e.isPrimary || e.button || (e.target as Element).closest('input, select, textarea')) return
      start = { id: e.pointerId, x: e.clientX, y: e.clientY }
      last = { y: e.clientY, t: e.timeStamp, speed: 0 }
      pulling = false
    }
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return
      const [dx, dy] = [e.clientX - start.x, e.clientY - start.y]
      if (!pulling) {
        if (Math.hypot(dx, dy) < START) return
        if (Math.abs(dx) > Math.abs(dy)) return void (start = null)
        pulling = true
        grip.setPointerCapture(start.id)
      }
      last = { y: e.clientY, t: e.timeStamp, speed: (e.clientY - last.y) / Math.max(1, e.timeStamp - last.t) }
      const { ways } = latest.current
      el.style.transform = `translateY(${dy > 0 ? (ways.includes('down') ? dy : dy * 0.18) : Math.max(-46, dy * (ways.includes('up') ? 0.42 : 0.18))}px)`
    }
    const up = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return
      const dy = e.clientY - start.y
      const speed = e.timeStamp - last.t > 80 ? 0 : last.speed
      start = null
      if (!pulling) return
      pulling = false
      // Lifting the finger over a button after a pull isn't a tap on it.
      const swallow = (c: Event) => {
        c.stopPropagation()
        c.preventDefault()
      }
      addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => removeEventListener('click', swallow, true), 60)

      const from = el.getBoundingClientRect().top
      const way: Pull = dy > 0 ? 'down' : 'up'
      const meant = e.type !== 'pointercancel' && (Math.abs(dy) > FAR || Math.abs(speed) > FLICK) && Math.sign(speed || dy) === Math.sign(dy)
      // The page changes first, then the sheet glides from under the finger to its new place.
      if (meant && latest.current.ways.includes(way)) flushSync(() => latest.current.onPull(way))
      el.style.transform = ''
      settle(el, from)
    }
    grip.addEventListener('pointerdown', down)
    // On the window: a quick mouse is off the sheet before the first move is told.
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
    return () => {
      grip.removeEventListener('pointerdown', down)
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', up)
      el.style.transform = ''
    }
  }, [options.on])
}
