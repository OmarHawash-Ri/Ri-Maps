import { useEffect, useId, useState } from 'react'
import { searchPlaces, type LngLat, type Place } from './geo'

interface Props {
  label: string
  placeholder: string
  value: Place | null
  near: LngLat | null
  onPick: (place: Place | null) => void
}

export function PlaceField({ label, placeholder, value, near, onPick }: Props) {
  const id = useId()
  const [text, setText] = useState<string | null>(null) // null: not being edited
  const [results, setResults] = useState<Place[]>([])
  const [active, setActive] = useState(0)
  const [note, setNote] = useState('')
  const query = text?.trim() ?? ''

  useEffect(() => {
    setNote('')
    if (query.length < 3) return setResults([])
    const abort = new AbortController()
    const timer = setTimeout(() => {
      searchPlaces(query, near, abort.signal).then(
        (found) => {
          setResults(found)
          setActive(0)
          if (!found.length) setNote('No places match. Try adding the city.')
        },
        (e) => {
          if (!abort.signal.aborted) setNote(e instanceof TypeError ? 'You seem to be offline.' : e.message)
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
        placeholder={placeholder}
        value={text ?? value?.name ?? ''}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text === '') onPick(null)
          close()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close()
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
      {results.length > 0 && (
        <ul id={`${id}-list`} role="listbox" aria-label={`${label} results`}>
          {results.map((r, i) => (
            <li
              key={i}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              // Before blur, so the tap isn't lost when the list closes.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => pick(r)}
            >
              <b>{r.name}</b>
              <span>{r.detail}</span>
            </li>
          ))}
        </ul>
      )}
      {note && <p className="hint" role="status">{note}</p>}
    </div>
  )
}
