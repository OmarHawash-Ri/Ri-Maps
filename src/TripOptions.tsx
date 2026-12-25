import type { ReactNode } from 'react'

/** One line of the options sheet: what it is on the left, the control on the right. */
export function Line({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="line" role="group" aria-label={label}>
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <div>{children}</div>
    </div>
  )
}
