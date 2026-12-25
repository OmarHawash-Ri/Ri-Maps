import { useLayoutEffect, useRef } from 'react'
import { Flag, MapPin, Navigation, Share2, X } from 'lucide-react'
import { distance, metresBetween, roughMs, type LngLat, type Mode, type Place } from './geo'
import { estimateSongs } from './engine'
import { coordinates } from './point'
import { settle, usePull } from './pull'
import { many, songsWord } from './words'

interface Props {
  place: Place
  /** Still being named. */
  naming: boolean
  from: LngLat | null
  mode: Mode
  /** A trip is open, so the point can be a stop on it. Null when there is no room for one more. */
  onStop: (() => void) | null
  onGo: () => void
  onStart: () => void
  onShare: () => void
  onClose: () => void
}

/** What can be done with a point dropped on the map. */
export function PointCard({ place, naming, from, mode, onStop, onGo, onStart, onShare, onClose }: Props) {
  const card = useRef<HTMLElement>(null)
  usePull(card, { on: true, ways: { down: 'far' }, onPull: (way) => way === 'down' && onClose() })
  useLayoutEffect(() => {
    const el = card.current!
    settle(el, el.getBoundingClientRect().top + el.offsetHeight + 40)
  }, [])
  const away = from ? metresBetween(from, place.at) : 0
  const songs = estimateSongs(roughMs(mode, away))
  return (
    <section className="point-card" ref={card} aria-label="Point on the map">
      <header>
        <span className="point-mark" aria-hidden="true"><MapPin size={20} /></span>
        <p aria-live="polite">
          <b>{naming ? 'Finding its name' : place.name}</b>
          <span>{place.detail || coordinates(place.at)}</span>
          {away > 200 && <small>{distance(away)} away, about {many(songs)} {songsWord(songs)}</small>}
        </p>
        <button className="icon-button" aria-label="Remove this point" onClick={onClose}><X size={18} aria-hidden /></button>
      </header>
      <div className="point-actions">
        {onStop
          ? <button className="button primary" onClick={onStop}><Flag size={16} aria-hidden />Add stop</button>
          : <button className="button primary" onClick={onGo}><Navigation size={16} fill="currentColor" aria-hidden />Go here</button>}
        {onStop && <button className="button" onClick={onGo}>Go here</button>}
        <button className="button" onClick={onStart}>Start here</button>
        <button className="button square" aria-label="Share this point" onClick={onShare}><Share2 size={19} aria-hidden /></button>
      </div>
    </section>
  )
}
