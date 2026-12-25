import { type RefObject, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'

export type Pull = 'up' | 'down'
interface Options {
  /** Off where the sheet doesn't move, as on wide screens. */
  on: boolean
  /** The part a finger may take hold of. The whole sheet, if left out. */
  hold?: string
  /** The ways that lead somewhere. 'far' goes all the way with the finger, 'near' only a little, as a hint. */
  ways: Partial<Record<Pull, 'far' | 'near'>>
  /** As a pull begins: the moment to lay out what it is about to show. */
  onGrab?: (way: Pull) => void
  /** Let go, with the way it was meant to go, or null when it wasn't. Speed is in pixels a millisecond. */
  onPull: (way: Pull | null, speed: number) => void
}

const START = 8
const FAR = 56
const COAST = 120 // milliseconds a flick is taken to carry on for
const STIFF = 16
const FRAME = 1000 / 60
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const topOf = (el: Element) => el.getBoundingClientRect().top
const shift = (y: number) => `translateY(${y}px)`

/** Where a spring is at each frame, let go `by` pixels from home at `speed`. It slows into place and never swings back and forth. */
export function spring(by: number, speed = 0): number[] {
  const push = Math.max(-2, Math.min(2, speed)) * 1000 + STIFF * by
  const path = [by]
  for (let t = FRAME / 1000; t < 1.2; t += FRAME / 1000) {
    const fade = Math.exp(-STIFF * t)
    const at = (by + push * t) * fade
    if (Math.abs(at) < 0.5 && Math.abs(push * fade - STIFF * at) < 20) break
    path.push(at)
  }
  return [...path, 0]
}

/** What a pull of `dy` pixels meant, counting how far a flick would have carried it. */
export function meant(dy: number, speed: number): Pull | null {
  const lands = dy + speed * COAST
  if (Math.abs(lands) < FAR || Math.sign(lands) !== Math.sign(dy)) return null
  return dy > 0 ? 'down' : 'up'
}

/** Gives less the further it is pulled, and never more than `room`. */
export const rubber = (by: number, room: number) => room * (1 - 1 / ((by * 0.55) / room + 1))

/** Sheets on the move, so a finger can catch one halfway. */
const gliding = new Map<Element, Animation>()

function glide(el: HTMLElement, animation: Animation, then?: () => void) {
  gliding.set(el, animation)
  animation.onfinish = () => {
    if (gliding.get(el) !== animation) return
    gliding.delete(el)
    then?.()
    rest(el)
  }
}
function halt(el: HTMLElement) {
  const animation = gliding.get(el)
  gliding.delete(el)
  animation?.cancel()
}

// While the page's own sheet moves, <main> says so, and the map reaches on underneath it. Dialogs don't touch the map.
const pageOf = (el: Element) => (el.closest('dialog') ? null : el.closest('main'))
const tell = () => dispatchEvent(new Event('sheet'))
function rest(el: HTMLElement) {
  const page = pageOf(el)
  if (!page?.hasAttribute('data-moving') || 'held' in el.dataset || gliding.has(el)) return
  page.removeAttribute('data-moving')
  tell()
}

/** Slides a sheet from where it was on screen to where it is now. */
export function settle(el: HTMLElement, from: number, speed = 0) {
  halt(el)
  el.style.transform = ''
  const by = from - topOf(el)
  if ((Math.abs(by) < 1 && Math.abs(speed) < 0.1) || still()) return rest(el)
  const path = spring(by, speed)
  glide(el, el.animate(path.map((y) => ({ transform: shift(y) })), { duration: (path.length - 1) * FRAME }))
}

/** Changes a sheet, then moves everything from where it was: the sheet, what stays on it, and what is new. */
export function morph(el: HTMLElement, change: () => void, speed = 0) {
  const held = 'held' in el.dataset
  const shown = () => [...el.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.offsetHeight > 1)
  const from = topOf(el)
  const was = new Map(shown().map((c) => [c, topOf(c) - from]))
  pageOf(el)?.setAttribute('data-moving', '')
  flushSync(change)
  // Under a finger, the finger moves the sheet.
  if (!held) settle(el, from, speed)
  if (still()) return
  const top = topOf(el)
  shown().forEach((c, i) => {
    const before = was.get(c)
    if (before === undefined) {
      if (!held) c.animate([{ opacity: 0, transform: shift(12) }, { transform: 'none' }], { duration: 300, delay: i * 26, easing: EASE, fill: 'backwards' })
      return
    }
    const by = before - (topOf(c) - top)
    if (Math.abs(by) < 1) return
    const path = spring(by)
    c.animate(path.map((y) => ({ transform: shift(y) })), { duration: (path.length - 1) * FRAME })
  })
}

/** Brings a dialog up from the bottom, or back up if it was on its way out. */
export function enter(el: HTMLElement) {
  delete el.dataset.leaving
  if (gliding.has(el)) settle(el, topOf(el))
  else settle(el, topOf(el) + el.offsetHeight)
}

/** Slides a dialog out at the bottom, no slower than it was thrown. */
export function leave(el: HTMLElement, speed: number, then: () => void) {
  const from = new DOMMatrix(getComputedStyle(el).transform).m42
  halt(el)
  el.style.transform = ''
  el.dataset.leaving = ''
  if (still()) return then()
  const left = el.offsetHeight - from
  const duration = Math.max(130, Math.min(250, left / Math.max(1.4, speed)))
  glide(el, el.animate([{ transform: shift(from) }, { transform: shift(el.offsetHeight) }], { duration, easing: speed > 0.4 ? 'ease-out' : 'cubic-bezier(0.4, 0, 0.9, 0.6)', fill: 'forwards' }), then)
}

/** Clears what `leave` left behind, once the dialog is closed. */
export function left(el: HTMLElement) {
  delete el.dataset.leaving
  el.getAnimations().forEach((a) => a.cancel())
}

/** Lets a finger pull a sheet up or down. Taps on what is inside it still work. */
export function usePull(sheet: RefObject<HTMLElement | null>, options: Options) {
  const latest = useRef(options)
  latest.current = options
  useEffect(() => {
    const el = sheet.current
    if (!options.on || !el) return
    let start: { id: number; x: number; y: number } | null = null
    let way: Pull | null = null
    let base = 0 // where the sheet was when the finger took it, measured from where it rests now
    let reach = 1
    let trail: { y: number; t: number }[] = []

    const down = (e: PointerEvent) => {
      const at = e.target as Element
      const { hold } = latest.current
      if (!e.isPrimary || e.button || at.closest('input, select, textarea') || (hold && !at.closest(hold))) return
      start = { id: e.pointerId, x: e.clientX, y: e.clientY }
      trail = [{ y: e.clientY, t: e.timeStamp }]
      way = null
    }
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return
      if (!way) {
        const [dx, dy] = [e.clientX - start.x, e.clientY - start.y]
        if (Math.hypot(dx, dy) < START) return
        if (Math.abs(dx) > Math.abs(dy)) return void (start = null)
        way = dy > 0 ? 'down' : 'up'
        start.y += Math.sign(dy) * START
        el.setPointerCapture(start.id)
        // Caught halfway, it stays where it is on screen.
        const from = topOf(el)
        halt(el)
        el.dataset.held = ''
        pageOf(el)?.setAttribute('data-moving', '')
        el.style.transform = shift(from - topOf(el))
        latest.current.onGrab?.(way)
        el.style.transform = ''
        base = from - topOf(el)
        reach = base > 1 ? base : el.offsetHeight * 0.5
      }
      trail = [...trail.filter((p) => e.timeStamp - p.t < 80), { y: e.clientY, t: e.timeStamp }]
      const { ways } = latest.current
      let y = base + e.clientY - start.y
      const [top, bottom] = [Math.min(0, base), Math.max(0, base)]
      if (y < top && ways.up !== 'far') y = ways.up ? top - rubber(top - y, 90) : top
      if (y > bottom && ways.down !== 'far') y = bottom + rubber(y - bottom, 40)
      el.style.transform = shift(y)
      el.style.setProperty('--pull', String(Math.max(0, Math.min(1, y / reach))))
    }
    const up = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return
      const dy = e.clientY - start.y
      const pulled = way
      start = way = null
      if (!pulled) return
      const [first] = trail.filter((p) => e.timeStamp - p.t < 80)
      const speed = first && e.timeStamp > first.t ? (e.clientY - first.y) / Math.max(FRAME, e.timeStamp - first.t) : 0
      // Lifting the finger over a button after a pull isn't a tap on it.
      const swallow = (c: Event) => {
        c.stopPropagation()
        c.preventDefault()
      }
      addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => removeEventListener('click', swallow, true), 60)

      const from = topOf(el)
      delete el.dataset.held
      // The page changes first, then the sheet glides from under the finger to its new place.
      latest.current.onPull(e.type === 'pointercancel' ? null : meant(dy, speed), speed)
      el.style.removeProperty('--pull')
      if (!gliding.has(el)) settle(el, from, speed)
      if (pageOf(el)) tell()
    }
    el.addEventListener('pointerdown', down)
    // On the window: a quick mouse is off the sheet before the first move is told.
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', up)
      if (!way) return
      delete el.dataset.held
      el.style.transform = ''
      el.style.removeProperty('--pull')
      rest(el)
    }
  }, [options.on])
}
