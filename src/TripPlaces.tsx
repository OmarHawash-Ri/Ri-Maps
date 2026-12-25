import { type Ref, useEffect, useRef } from 'react'
import { ArrowLeft, LocateFixed, Plus, X } from 'lucide-react'
import type { LngLat, Place } from './geo'
import { type Halt, MAX_HALTS, nextStay, stayName } from './halts'
import { PlaceField } from './PlaceField'

interface Props {
  box: Ref<HTMLElement>
  from: Place | null
  to: Place | null
  halts: Halt[]
  home: LngLat | null
  /** An empty box for one more stop is open. */
  adding: boolean
  onAdding: (on: boolean) => void
  onFrom: (place: Place | null) => void
  onTo: (place: Place) => void
  onHalts: (halts: Halt[]) => void
  onAdd: (place: Place) => void
  /** Offered when another order of the stops makes a shorter way. */
  onOrder: (() => void) | null
  onLocate: () => void
  onBack: () => void
}

/** Where the trip goes: the start, the stops, and the end, joined like a route. */
export function TripPlaces({ box, from, to, halts, home, adding, onAdding, onFrom, onTo, onHalts, onAdd, onOrder, onLocate, onBack }: Props) {
  const empty = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (adding) empty.current?.querySelector('input')?.focus()
  }, [adding])
  return (
    <header className="head" ref={box}>
      <button className="round" aria-label="Back, and clear this trip" onClick={onBack}><ArrowLeft size={24} aria-hidden /></button>
      <div className="head-card">
        <div className="leg">
          <i className="route-mark" aria-hidden="true" />
          <PlaceField label="From" placeholder="Where are you starting?" value={from} near={to?.at ?? home} onPick={onFrom} />
          <button className="route-locate" aria-label="Start from my location" onClick={onLocate}><LocateFixed size={17} aria-hidden /></button>
        </div>
        {halts.map((h, i) => (
          <div className="leg" key={`${h.at}${i}`}>
            <i className="halt-mark" aria-hidden="true">{i + 1}</i>
            <PlaceField label={`Stop ${i + 1}`} placeholder="Where to stop?" value={h} near={h.at} onPick={(p) => onHalts(p ? halts.map((x, j) => (j === i ? { ...p, stay: h.stay } : x)) : halts.filter((_, j) => j !== i))} />
            <button className="stay-chip" aria-label={`Time at ${h.name}: ${stayName(h.stay)}. Change it`} onClick={() => onHalts(halts.map((x, j) => (j === i ? { ...x, stay: nextStay(x.stay) } : x)))}>{stayName(h.stay)}</button>
            <button className="leg-button" aria-label={`Remove ${h.name}`} onClick={() => onHalts(halts.filter((_, j) => j !== i))}><X size={16} aria-hidden /></button>
          </div>
        ))}
        {adding && (
          <div className="leg" ref={empty} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onAdding(false) }}>
            <i className="halt-mark" aria-hidden="true">{halts.length + 1}</i>
            <PlaceField label="New stop" placeholder="Where to stop on the way?" value={null} near={from?.at ?? home} onPick={(p) => { if (p) onAdd(p); onAdding(false) }} />
            <button className="leg-button" aria-label="Don’t add a stop" onMouseDown={(e) => e.preventDefault()} onClick={() => onAdding(false)}><X size={16} aria-hidden /></button>
          </div>
        )}
        <div className="leg">
          <i className="route-mark route-mark--to" aria-hidden="true" />
          <PlaceField label="Destination" placeholder="Where to?" value={to} near={from?.at ?? home} onPick={(p) => p && onTo(p)} />
          {!adding && halts.length < MAX_HALTS && <button className="route-locate" aria-label="Add a stop on the way" onClick={() => onAdding(true)}><Plus size={18} aria-hidden /></button>}
        </div>
        {onOrder && <button className="order-chip" onClick={onOrder}>Put the stops in the shortest order</button>}
      </div>
    </header>
  )
}
