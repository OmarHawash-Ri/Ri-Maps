import { Ship } from 'lucide-react'
import { type Track } from './engine'
import { duration, type Plan } from './engine'
import { imaginedMetres, type Route } from './geo'
import { songColour } from './colour'
import { many, songsWord } from './words'

export interface Way { route: Route; plan: Plan | null; songs: number; ms: number }

const Strip = ({ songs }: { songs: Track[] }) => (
  <span className="strip" aria-hidden="true">
    {songs.slice(0, 5).map((s, i) => <i key={i} style={{ background: songColour(i) }}>{s.image && <img src={s.image} alt="" />}</i>)}
    {songs.length > 5 && <small>+{many(songs.length - 5)}</small>}
  </span>
)

interface Props { ways: Way[]; pick: number; onPick: (i: number) => void; onLonger: (() => void) | null; /** Offered when there is a harbour near each end. */ onSail: (() => void) | null; looking: boolean }

/** How many countries a ready-made trip goes through. */
export const countriesOn = (r: Route) => new Set(r.stops?.map((s) => s.country)).size

/** The ways there, each with the songs it takes. */
export function Ways({ ways, pick, onPick, onLonger, onSail, looking }: Props) {
  return (
    <div className="ways" role="radiogroup" aria-label="Route">
      {ways.map((w, i) => (
        <button key={i} role="radio" aria-checked={i === pick} onClick={() => onPick(i)}>
          <span>
            <b>{w.route.stops ? 'The grand way' : w.route.sea ? 'By ship' : i === 0 ? (imaginedMetres(w.route) ? 'What-if road' : 'Fastest') : imaginedMetres(w.route) ? 'What-if road' : i === ways.length - 1 ? 'The long way' : 'Another way'}</b>
            <small>{w.route.stops ? `${countriesOn(w.route)} countries` : w.route.ports ? `from ${w.route.ports[0]}` : w.route.via && (i === 0 || w.route.via !== ways[0].route.via) ? `via ${w.route.via}` : `${many(w.songs)} ${songsWord(w.songs)}`}</small>
          </span>
          {w.plan ? <Strip songs={w.plan.songs} /> : <span />}
          <em>{duration(w.ms)}</em>
        </button>
      ))}
      {onLonger && <button className="ways-more" disabled={looking} onClick={onLonger}>{looking ? 'Looking for a longer way' : 'Find a longer way, for more songs'}</button>}
      {onSail && !looking && <button className="ways-more" onClick={onSail}><Ship size={16} aria-hidden /> Go by ship instead</button>}
    </div>
  )
}
