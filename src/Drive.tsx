import { type CSSProperties, useEffect, useState } from 'react'
import {
  ArrowUp, ArrowUpLeft, ArrowUpRight, CornerUpLeft, CornerUpRight, Flag, type LucideIcon, MapPin, Merge, Music2, Pause, Play, RotateCcw, Ship, SkipBack, SkipForward, Undo2,
} from 'lucide-react'
import { clock, type Track } from './engine'
import { distance, usesMiles } from './geo'
import type { Music } from './MusicPicker'
import { type Cue, sayTurn, type Side, type Turn } from './turns'
import { Cover } from './Trip'

const SIDES: Record<Side, LucideIcon> = {
  left: CornerUpLeft, 'sharp left': CornerUpLeft, 'slight left': ArrowUpLeft, right: CornerUpRight, 'sharp right': CornerUpRight, 'slight right': ArrowUpRight, straight: ArrowUp, uturn: Undo2,
}
const iconOf = (t: Turn): LucideIcon => (t.type === 'arrive' ? MapPin : t.type === 'stop' ? Flag : t.type === 'board' || t.type === 'land' ? Ship : t.type === 'roundabout' ? RotateCcw : t.type === 'merge' ? Merge : SIDES[t.side] ?? ArrowUp)

/** For a road without a name. */
const plain = (turn: Turn) => sayTurn(turn).replace(/^./, (c) => c.toUpperCase())

/** Short distances the way road signs give them. */
const close = (metres: number) => {
  if (usesMiles) return metres < 320 ? `${Math.max(10, Math.round((metres * 1.094) / 10) * 10)} yd` : distance(metres)
  return metres < 950 ? `${Math.max(10, Math.round(metres / 10) * 10)} m` : distance(metres)
}

interface TurnProps { turn: Turn; then: Turn | null; metres: number; now: boolean; cue: Cue | null; colour: string; to: string }

/** The next turn, and where it falls in the music. Takes the song's own colour when it is time to turn. */
export function TurnBanner({ turn, then, metres, now, cue, colour, to }: TurnProps) {
  const Icon = iconOf(turn)
  const Then = then && iconOf(then)
  return (
    <section className="turn" data-now={now || undefined} style={{ '--song': colour } as CSSProperties} aria-label="Next turn">
      <Icon className="turn-icon" size={38} strokeWidth={2.4} aria-hidden />
      <p>
        <strong>{now ? 'Now' : close(metres)}</strong>
        <span>{turn.type === 'arrive' ? to : turn.type === 'board' || turn.type === 'land' ? plain(turn) : `${turn.type === 'roundabout' && turn.exit ? `Exit ${turn.exit}${turn.road && ', '}` : ''}${turn.road}` || plain(turn)}</span>
      </p>
      {(turn.lanes || Then || cue) && (
        <footer>
          {turn.lanes && (
            <span className="lanes" aria-hidden="true">
              {turn.lanes.map((lane, i) => {
                const Arrow = SIDES[lane.sides[0]] ?? ArrowUp
                return <Arrow key={i} size={18} strokeWidth={2.4} data-use={lane.use || undefined} />
              })}
            </span>
          )}
          {Then && <span className="then">then <Then size={16} strokeWidth={2.4} aria-hidden /></span>}
          {cue && <span className="cue"><Music2 size={14} aria-hidden /><i>{cue.text}</i></span>}
        </footer>
      )}
    </section>
  )
}

interface NowProps {
  music: Music
  song: Track | undefined
  service: string
  colour: string
  /** How far through the song, 0 to 1, and where in it the next turn comes. */
  within: number
  turnAt: number | null
  playing: boolean
  controls: { toggle: () => void; next: () => void; back: () => void } | null
}

export function NowPlaying({ music, song, service, colour, within, turnAt, playing, controls }: NowProps) {
  const link = song?.url ?? music.url
  return (
    <section className="now" aria-label="Playing" style={{ '--song': colour, '--within': within } as CSSProperties}>
      <Cover image={song ? song.image : music.image} kind={music.kind} />
      <p>
        <b>{song?.title ?? music.name}</b>
        <span>{song?.artist || service}{music.kind === 'spotify' && link && <> · <a href={link} target="_blank" rel="noreferrer">Spotify</a></>}</span>
      </p>
      {controls && (
        <div className="now-controls">
          <button aria-label="Previous song" onClick={controls.back}><SkipBack size={20} fill="currentColor" aria-hidden /></button>
          <button className="now-play" aria-label={playing ? 'Pause' : 'Play'} onClick={controls.toggle}>
            {playing ? <Pause size={20} fill="currentColor" aria-hidden /> : <Play size={20} fill="currentColor" aria-hidden />}
          </button>
          <button aria-label="Skip this song" onClick={controls.next}><SkipForward size={20} fill="currentColor" aria-hidden /></button>
        </div>
      )}
      <div className="now-bar" aria-hidden="true">{turnAt !== null && <i style={{ left: `${turnAt * 100}%` }} />}</div>
    </section>
  )
}

/** Counts the song down, for whoever stays in the car to hear the end. */
export function StayForIt({ song, music, left, onStop }: { song: Track | undefined; music: Music; left: () => number | null; onStop: () => void }) {
  const [ms, setMs] = useState(left)
  useEffect(() => {
    const timer = setInterval(() => setMs(left()), 500)
    return () => clearInterval(timer)
  }, [left])
  if (ms === null || ms <= 0) return null
  return (
    <section className="stay">
      <div>
        <Cover image={song ? song.image : music.image} kind={music.kind} />
        <p><b>{song?.title ?? music.name}</b><span>{clock(ms)} left. Stay for the end</span></p>
        <span className="bars" aria-hidden="true"><i /><i /><i /></span>
      </div>
      <button className="button" onClick={onStop}>Stop the music</button>
    </section>
  )
}
