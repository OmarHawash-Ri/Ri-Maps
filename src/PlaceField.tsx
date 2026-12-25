import { type ReactNode, useEffect, useId, useState } from 'react'
import { distance, metresBetween, searchPlaces, type LngLat, type Place } from './geo'
import { placeIcon } from './placeIcon'

interface Props {
  label: string
  placeholder: string
  value: Place | null
  near: LngLat | null
  onPick: (place: Place | null) => void
  children?: ReactNode
}

export function PlaceField({ label, placeholder, value, near, onPick, children }: Props) {
  const id = useId()
  const [text, setText] = useState<string | null>(null) // null: not being edited
  const [results, setResults] = useState<Place[]>([])
  const [active, setActive] = useState(0)
  const [note, setNote] = useState('')
  const [searching, setSearching] = useState(false)
  const query = text?.trim() ?? ''

  useEffect(() => {
    setNote('')
    setSearching(query.length >= 3)
    if (query.length < 3) return setResults([])
    const abort = new AbortController()
    const timer = setTimeout(() => {
      searchPlaces(query, near, abort.signal).then(
        (found) => {
          setSearching(false)
          setResults(found)
          setActive(0)
          if (!found.length) setNote('No match. Try adding the city')
        },
        (e) => {
          if (!abort.signal.aborted) setSearching(false)
          if (!abort.signal.aborted) setNote(e instanceof TypeError ? 'You seem to be offline' : e.message)
        },
      )
    }, 350)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [query, near])

  const close = () => {
    setText(null)
    setResults([])
    setSearching(false)
    setNote('')
  }
  const pick = (place: Place) => {
    onPick(place)
    close()
  }

  return (
    <div className="place">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls={`${id}-list`}
        aria-activedescendant={results.length ? `${id}-${active}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        enterKeyHint="search"
        spellCheck={false}
        placeholder={placeholder}
        value={text ?? value?.name ?? ''}
        onFocus={(e) => e.target.select()}
        autoCorrect="off"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text === '') onPick(null)
          close()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close()
          if (e.key === 'Enter' && !results.length && query.length >= 3) {
            e.preventDefault()
            const box = e.currentTarget
            setNote('Searching…')
            searchPlaces(query, near, new AbortController().signal).then(
              (found) => {
                if (!found.length) return setNote('No match. Try adding the city')
                pick(found[0])
                box.blur()
              },
              () => setNote('Place search is not responding. Try again in a moment.'),
            )
          }
          if (!results.length) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((active + (e.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length)
          }
          if (e.key === 'Enter') {
            e.preventDefault()
            pick(results[active])
            e.currentTarget.blur()
          }
        }}
      />
      {children}
      {searching && results.length === 0 && (
        <div className="finding" role="status" aria-label="Searching">
          {[0, 1, 2].map((i) => (
            <div key={i}><i /><span /><span /></div>
          ))}
        </div>
      )}
      {results.length > 0 && (
        <ul id={`${id}-list`} role="listbox" aria-label={`${label} results`}>
          {results.map((r, i) => {
            const Icon = placeIcon(r.kind)
            return (
              <li
                key={`${r.name}${r.at}`}
                style={{ animationDelay: `${i * 35}ms` }}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                // Keeps the box focused, so the list is still there when the tap lands. iPhone needs mouse-down, not pointer-down.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(r)}
              >
                <Icon size={18} aria-hidden />
                <b>{r.name}</b>
                <span>{r.detail}</span>
                {near && <em>{distance(metresBetween(near, r.at))}</em>}
              </li>
            )
          })}
        </ul>
      )}
      {note && <p className="hint" role="status">{note}</p>}
    </div>
  )
}
