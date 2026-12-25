import { ChevronLeft } from 'lucide-react'
import { type Memory, when } from './memories'
import { Cover } from './Trip'
import { songsWord } from './words'

interface Props {
  memories: Memory[]
  chosen: number
  keeping: boolean
  onChoose: (index: number) => void
  onKeep: (keep: boolean) => void
  onForget: () => void
  onBack: () => void
}

/** The streets, and what played on them. */
export function MusicMap({ memories, chosen, keeping, onChoose, onKeep, onForget, onBack }: Props) {
  const m = memories[chosen]
  return (
    <div className="music-map">
      <header>
        <button className="route-locate" aria-label="Back" onClick={onBack}><ChevronLeft size={20} aria-hidden /></button>
        <h1>Your music map</h1>
        <span>{memories.length} {songsWord(memories.length)}</span>
      </header>
      {m && (
        <div className="memory">
          <Cover image={m.image} />
          <p><b>{m.street || 'On the way'}</b><span>{m.title}{m.artist && `, ${m.artist}`}</span><small>{m.times === 1 ? 'Once' : `${m.times} times`}, last {when(m.last)}</small></p>
        </div>
      )}
      <ul className="memory-list">
        {memories.slice(0, 40).map((x, i) => (
          <li key={x.last}><button aria-pressed={i === chosen} aria-label={`${x.title}, ${x.street || 'on the way'}`} onClick={() => onChoose(i)}><Cover image={x.image} /></button></li>
        ))}
      </ul>
      <label className="line">
        <span><b>Remember where songs played</b><small>Kept on this phone only</small></span>
        <input type="checkbox" role="switch" checked={keeping} onChange={(e) => onKeep(e.target.checked)} />
      </label>
      {memories.length > 0 && <button className="text-button centre" onClick={() => confirm('Forget every song on your map? This can’t be undone.') && onForget()}>Forget them all</button>}
    </div>
  )
}
