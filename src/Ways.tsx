import { type Track } from './engine'
import { duration, type Plan } from './engine'
import type { Route } from './geo'
import { songColour } from './colour'
import { songsWord } from './words'

export interface Way { route: Route; plan: Plan | null; songs: number; ms: number }

const Strip = ({ songs }: { songs: Track[] }) => (
  <span className="strip" aria-hidden="true">
    {songs.slice(0, 5).map((s, i) => <i key={i} style={{ background: songColour(i) }}>{s.image && <img src={s.image} alt="" />}</i>)}
    {songs.length > 5 && <small>+{songs.length - 5}</small>}
  </span>
)

interface Props { ways: Way[]; pick: number; onPick: (i: number) => void; onLonger: (() => void) | null; looking: boolean }

/** The ways there, each with the songs it takes. */
export function Ways({ ways, pick, onPick, onLonger, looking }: Props) {
  return (
    <div className="ways" role="radiogroup" aria-label="Route">
      {ways.map((w, i) => (
        <button key={i} role="radio" aria-checked={i === pick} onClick={() => onPick(i)}>
          <span><b>{i === 0 ? 'Fastest' : i === ways.length - 1 ? 'The long way' : 'Another way'}</b><small>{w.route.via && (i === 0 || w.route.via !== ways[0].route.via) ? `via ${w.route.via}` : `${w.songs} ${songsWord(w.songs)}`}</small></span>
          {w.plan ? <Strip songs={w.plan.songs} /> : <span />}
          <em>{duration(w.ms)}</em>
        </button>
      ))}
      {onLonger && <button className="ways-more" disabled={looking} onClick={onLonger}>{looking ? 'Looking for a longer way' : 'Find a longer way, for more songs'}</button>}
    </div>
  )
}
