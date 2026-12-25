import type { Point } from './types'

const HOLD_MS = 460
const SLACK = 9

/** Tells when a finger is held still on the map, or the right mouse button is pressed. Pinching and dragging don't count. */
export function onHold(box: HTMLElement, held: (at: Point) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let from: { x: number; y: number } | null = null
  const fingers = new Set<number>()
  const onMap = (e: Event) => !(e.target as Element).closest('button, a, summary, .maplibregl-ctrl')
  const tell = (x: number, y: number) => {
    const r = box.getBoundingClientRect()
    held({ x: x - r.x, y: y - r.y })
  }
  const stop = () => {
    clearTimeout(timer)
    from = null
  }
  const down = (e: PointerEvent) => {
    fingers.add(e.pointerId)
    stop()
    if (fingers.size > 1 || e.button || !onMap(e)) return
    from = { x: e.clientX, y: e.clientY }
    timer = setTimeout(() => {
      const at = from
      stop()
      if (at) tell(at.x, at.y)
    }, HOLD_MS)
  }
  const move = (e: PointerEvent) => {
    if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > SLACK) stop()
  }
  const up = (e: PointerEvent) => {
    fingers.delete(e.pointerId)
    stop()
  }
  const menu = (e: MouseEvent) => {
    if (!onMap(e)) return
    e.preventDefault()
    // Android sends this for a held finger too, which is already seen to above.
    const { pointerType } = e as PointerEvent
    if (pointerType && pointerType !== 'mouse') return
    stop()
    tell(e.clientX, e.clientY)
  }
  box.addEventListener('pointerdown', down, true)
  box.addEventListener('contextmenu', menu, true)
  addEventListener('pointermove', move, true)
  addEventListener('pointerup', up, true)
  addEventListener('pointercancel', up, true)
  return () => {
    stop()
    box.removeEventListener('pointerdown', down, true)
    box.removeEventListener('contextmenu', menu, true)
    removeEventListener('pointermove', move, true)
    removeEventListener('pointerup', up, true)
    removeEventListener('pointercancel', up, true)
  }
}
