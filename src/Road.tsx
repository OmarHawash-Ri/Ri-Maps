import { type CSSProperties, useState } from 'react'
import { clock, type Plan } from './engine'
import { inkOn } from './colour'
import type { Stop } from './stops'
import { Traveller } from './Traveller'
import { many } from './words'

const FIRST = 12
/** A trip of weeks has thousands of songs, more than a phone can list at once. */
const MORE = 300

interface Props {
  plan: Plan
  colours: string[]
  stops: Stop[] | null
  breaks: number[]
  /** The song playing now, or -1. */
  current: number
  /** How far through it the traveller is, 0 to 1. */
  within: number
  playing: boolean
  traveller: string
}

/** The songs as one strip of road: longer songs are longer stretches. */
export function Road({ plan, colours, stops, breaks, current, within, playing, traveller }: Props) {
  const [shown, setShown] = useState(FIRST)
  const all = shown > FIRST
  const start = all ? 0 : Math.max(0, current - 1)
  const songs = plan.songs.slice(start, start + shown)
  const hidden = plan.songs.length - songs.length
  const placeAfter = (i: number) => stops?.find((s) => s.song === i + 1)?.name

  return (
    <>
      <ol className="road" start={start + 1}>
        {songs.map((song, offset) => {
          const i = start + offset
          const place = placeAfter(i)
          const isBreak = breaks.includes(i)
          const style = {
            '--colour': colours[i],
            '--on': inkOn(colours[i]),
            '--length': `${Math.round(Math.min(110, Math.max(56, song.ms / 3000)))}px`,
            '--within': within,
          } as CSSProperties
          return (
            <li key={i} style={style} aria-current={i === current || undefined}>
              <span className="lane" aria-hidden="true">
                <b>{i + 1}</b>
                {i === current && <Traveller who={traveller} />}
              </span>
              <span className="song">
                {song.url ? <a href={song.url} target="_blank" rel="noreferrer">{song.title}</a> : <b>{song.title}</b>}
                {song.artist && <span>{song.artist}</span>}
                {isBreak
                  ? <span className="rest"><b aria-hidden="true">P</b> Take a break{place && ` near ${place}`}</span>
                  : place && <span className="ends">ends near {place}</span>}
              </span>
              {i === current && playing && <span className="bars" aria-hidden="true"><i /><i /><i /></span>}
              <span className="length">{clock(song.ms)}</span>
            </li>
          )
        })}
      </ol>
      {(hidden > 0 || all) && plan.songs.length > FIRST && (
        <button className="text-button" onClick={() => setShown(hidden > 0 ? shown + MORE : FIRST)}>{!hidden ? 'Show fewer' : plan.songs.length > MORE ? `Show ${Math.min(MORE, hidden)} more of ${many(plan.songs.length)} songs` : `Show all ${plan.songs.length} songs`}</button>
      )}
    </>
  )
}
