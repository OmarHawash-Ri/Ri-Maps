import { ListMusic, Music2, SquarePlay } from 'lucide-react'
import type { Mode, Place } from './geo'
import { useJourney } from './journey'
import { Traveller } from './Traveller'
import { songsWord } from './words'

interface Props {
  to: Place
  arrived: boolean
  /** Songs for the whole trip, 0 until there is a route. */
  songs: number
  /** Where each song ends, 0 to 1 along the route. */
  cuts: number[]
  meta: string
  /** The songs aren't known, so the number is a guess. */
  estimate: boolean
  /** The time of arrival, when leaving now. */
  arrive: number | null
  note: string
  traveller: string
}

/** How many songs away the place is. */
export function Trip({ to, arrived, songs, cuts, meta, estimate, arrive, note, traveller }: Props) {
  const songsBefore = (at: number) => cuts.filter((c) => c <= at).length
  // While the route is being drawn the number climbs with it. In flight it counts down.
  const number = useJourney(({ kind, at }) => (kind === 'draw' ? Math.min(songs, songsBefore(at) + 1) : kind === 'fly' ? songs - songsBefore(at) : songs))

  if (arrived) {
    return (
      <header className="trip trip--arrived">
        <span className="arrived-mark" aria-hidden="true"><Traveller who={traveller} /></span>
        <h1>You’ve arrived</h1>
        <p>{to.name}</p>
      </header>
    )
  }
  return (
    <header className="trip">
      <h1 className="sr">{to.name}</h1>
      {!songs && <div className="measuring" aria-hidden="true" />}
      <p className="trip-count">
        <strong>{songs ? number : '…'} {songsWord(songs ? number : 2)}</strong>
        <span>{meta}</span>
        {arrive !== null && <time>{new Date(arrive).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>}
      </p>
      {estimate && <p className="trip-note">Counted at 3½ minutes a song</p>}
      {note && <p className="trip-note">{note}</p>}
    </header>
  )
}

/** A playlist's or song's cover, or a plain tile when there isn't one. */
export function Cover({ image, kind }: { image?: string; kind?: 'spotify' | 'files' | 'youtube' | 'link' }) {
  const Icon = kind === 'youtube' ? SquarePlay : kind === 'spotify' ? Music2 : ListMusic
  return <span className="tile">{image ? <img src={image} alt="" /> : <Icon size={22} aria-hidden />}</span>
}

interface ModesProps {
  mode: Mode
  counts: Record<Mode, number | null>
  onMode: (mode: Mode) => void
}

export function Modes({ mode, counts, onMode }: ModesProps) {
  return (
    <fieldset className="modes">
      <legend className="sr">How are you going?</legend>
      {(['walk', 'drive'] as const).map((m) => (
        <label key={m}>
          <input type="radio" name="mode" checked={mode === m} disabled={counts[m] === null} onChange={() => onMode(m)} />
          <span>{m === 'walk' ? 'Walk' : 'Drive'}</span>
          <b>{counts[m] === null ? 'No route' : `${counts[m]} ${songsWord(counts[m])}`}</b>
        </label>
      ))}
    </fieldset>
  )
}
