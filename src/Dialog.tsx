import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { X } from 'lucide-react'
import { enter, leave, left, usePull } from './pull'

interface Props { open: boolean; title: string; onClose: () => void; children: ReactNode }

/** A sheet from the bottom on phones, a centred window on larger screens. */
export function Dialog({ open, title, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const thrown = useRef(0)
  // What was on it stays while it slides away.
  const [shown, setShown] = useState(open)
  const last = useRef({ title, children })
  if (open) last.current = { title, children }
  if (open && !shown) setShown(true)

  // Pulled down by its top, it closes. Below that the finger scrolls.
  usePull(dialog, {
    on: open && innerWidth < 860, hold: '.sheet > header', ways: { down: 'far' },
    onPull: (way, speed) => {
      if (way !== 'down') return
      thrown.current = speed
      flushSync(onClose)
    },
  })
  useLayoutEffect(() => {
    const el = dialog.current!
    const slides = innerWidth < 860
    if (open) {
      if (!el.open) {
        el.showModal()
        // The sheet itself, or the first button would be ringed as if it had been chosen.
        el.focus({ preventScroll: true })
      }
      if (slides) enter(el)
      return
    }
    if (!el.open) return
    const done = () => {
      el.close()
      left(el)
      setShown(false)
    }
    if (!slides) return done()
    let back = false
    leave(el, thrown.current, () => back || done())
    thrown.current = 0
    return () => void (back = true)
  }, [open])

  return (
    <dialog
      ref={dialog} tabIndex={-1} aria-label={last.current.title} onClick={(e) => e.target === dialog.current && onClose()}
      onCancel={(e) => { if (e.target !== dialog.current) return; e.preventDefault(); onClose() }} onClose={(e) => e.target === dialog.current && open && onClose()}
    >
      {(open || shown) && (
        <div className="sheet">
          <header>
            <h2>{last.current.title}</h2>
            <button className="icon-button" aria-label="Close" onClick={onClose}><X size={20} aria-hidden /></button>
          </header>
          {last.current.children}
        </div>
      )}
    </dialog>
  )
}
