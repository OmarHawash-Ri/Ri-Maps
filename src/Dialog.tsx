import { type ReactNode, useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { usePull } from './pull'

interface Props { open: boolean; title: string; onClose: () => void; children: ReactNode }

/** A sheet from the bottom on phones, a centred window on larger screens. */
export function Dialog({ open, title, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const head = useRef<HTMLElement>(null)
  // Pulled down by its top, it closes. Below that the finger scrolls.
  usePull(dialog, { on: open && innerWidth < 860, hold: head, ways: ['down'], onPull: onClose })
  useEffect(() => {
    if (open) dialog.current!.showModal()
    else dialog.current!.close()
  }, [open])
  return (
    <dialog ref={dialog} aria-label={title} onClose={onClose} onClick={(e) => e.target === dialog.current && onClose()}>
      {open && (
        <div className="sheet">
          <header ref={head}>
            <h2>{title}</h2>
            <button className="icon-button" aria-label="Close" onClick={onClose}><X size={20} aria-hidden /></button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  )
}
