import { useEffect, useRef, useState } from 'react'
import {
  BedDouble, BriefcaseBusiness, ChevronRight, MapPinned, Clock3, Coffee, Dumbbell, Fuel, Globe, Heart, House, ListMusic, LocateFixed, type LucideIcon,
  Music2, Plane, PlugZap, ShoppingCart, TreePalm, Trees, Utensils,
} from 'lucide-react'
import { estimateSongs } from './engine'
import { serviceOf, unread } from './links'
import { metresBetween, nearbyPlaces, roughMs, distance, type LngLat, type Mode, type Place } from './geo'
import { PLACE_KINDS, type PlaceKind, type VibeId } from './kinds'
import type { Memory } from './memories'
import type { Music } from './MusicPicker'
import { PasteLink } from './PasteLink'
import { PlaceField } from './PlaceField'
import { GRAND } from './trips/grand'
import { formatDuration, many, songsWord, totalDuration } from './words'
import * as spotify from './spotify'
import { useSynced } from './synced'
import { useSongsAway, type Away } from './tripSongs'

const ICONS: Record<string, LucideIcon> = {
  coffee: Coffee, food: Utensils, fuel: Fuel, charging: PlugZap, gym: Dumbbell, park: Trees, beach: TreePalm, groceries: ShoppingCart, hotel: BedDouble, airport: Plane,
}

export type Saved = Partial<Record<'Home' | 'Work', Place>>

interface Props {
  from: Place | null
  near: LngLat | null
  mode: Mode
  saved: Saved
  recents: Place[]
  music: Music | null
  connected: boolean
  onFrom: (place: Place | null) => void
  onLocate: () => void
  onPick: (place: Place, vibe?: VibeId) => void
  onMusic: (music: Music) => void
  /** Puts it with what is already chosen, and says what became of it. */
  onAdd: (music: Music) => string
  onOpenMusic: () => void
  onError: (error: unknown) => void
  memories: Memory[]
  onMusicMap: () => void
  /** The ready-made trip through as many countries as a car could reach. */
  onGrand: () => void
  /** The box being typed in, while the search is open. */
  typing: 'from' | 'to' | null
  onClose: () => void
}

export function Home({ from, near, mode, saved, recents, music, connected, onFrom, onLocate, onPick, onMusic, onAdd, onOpenMusic, onError, memories, onMusicMap, onGrand, typing, onClose }: Props) {
  const [kind, setKind] = useState<PlaceKind | null>(null)
  const toBox = useRef<HTMLDivElement>(null)
  // While the start is being typed, a known place is the start. Then the destination is asked for.
  const choose = (place: Place, vibe?: VibeId) => {
    if (typing !== 'from') return onPick(place, vibe)
    onFrom(place)
    toBox.current?.querySelector('input')?.focus()
  }
  const isSaved = (p: Place) => [saved.Home, saved.Work].some((s) => s?.at.join() === p.at.join())
  const rows: { place: Place; label: string; Icon: LucideIcon; detail: string; vibe?: VibeId }[] = [
    ...(saved.Home ? [{ place: saved.Home, label: 'Home', Icon: House, detail: saved.Home.name, vibe: 'chill' as const }] : []),
    ...(saved.Work ? [{ place: saved.Work, label: 'Work', Icon: BriefcaseBusiness, detail: saved.Work.name, vibe: 'focus' as const }] : []),
    ...recents.filter((p) => !isSaved(p)).slice(0, 3).map((p) => ({ place: p, label: p.name, Icon: Clock3, detail: p.detail })),
  ]
  const away = useSongsAway(from?.at ?? null, mode, rows.map((r) => r.place), music?.tracks ?? [])

  return (
    <div className="home">
      {typing ? (
        <header className="search-head">
          <h1>{typing === 'from' ? 'Start from' : 'Where to?'}</h1>
          <button className="link" onClick={onClose}>Cancel</button>
        </header>
      ) : <h1>Where to?</h1>}

      <div className="route-card">
        <i className="route-mark" aria-hidden="true" />
        <div className="route-box" data-box="from"><PlaceField label="From" placeholder="Where are you starting?" value={from} near={near} onPick={onFrom} /></div>
        <button className="route-locate" aria-label="Start from my location" onClick={onLocate}><LocateFixed size={18} aria-hidden /></button>
        <i className="route-mark route-mark--to" aria-hidden="true" />
        <div className="route-box" data-box="to" ref={toBox}><PlaceField label="Destination" placeholder="Where to?" value={null} near={near} onPick={(p) => p && onPick(p)} /></div>
      </div>

      <div className="kinds" role="group" aria-label="Find nearby">
        {PLACE_KINDS.map((k) => {
          const Icon = ICONS[k.id]
          return (
            <button key={k.id} aria-pressed={kind === k} onClick={() => { setKind(kind === k ? null : k); if (!from) onLocate() }}>
              <Icon size={16} aria-hidden />{k.label}
            </button>
          )
        })}
      </div>

      {kind && <Nearby kind={kind} from={from?.at ?? null} mode={mode} onPick={onPick} />}

      <Listening music={music} connected={connected} onMusic={onMusic} onAdd={onAdd} onOpen={onOpenMusic} onError={onError} />

      {memories.length > 0 && (
        <section>
          <ul className="rows">
            <li>
              <button onClick={onMusicMap}>
                <MapPinned size={18} aria-hidden />
                <b>Your music map</b>
                <span>{memories[0].title}{memories[0].street && `, on ${memories[0].street}`}</span>
                <em><b>{memories.length}</b> {songsWord(memories.length)}</em>
              </button>
            </li>
          </ul>
        </section>
      )}

      {rows.length > 0 && (
        <section>
          <h2>Your places</h2>
          <ul className="rows">
            {rows.map(({ place, label, Icon, detail, vibe }) => (
              <li key={`${label}${place.at.join()}`}>
                <button onClick={() => choose(place, vibe)}>
                  <Icon size={18} aria-hidden />
                  <b>{label}</b>
                  <span>{detail}</span>
                  <Count away={away(place)} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!typing && (
        <section>
          <h2>What if</h2>
          <ul className="rows">
            <li>
              <button onClick={onGrand}>
                <Globe size={18} aria-hidden />
                <b>{GRAND.from.name} to {GRAND.to.name}</b>
                <span>{GRAND.countries} countries, {distance(GRAND.metres)}</span>
                <em><b>{many(estimateSongs(GRAND.ms))}</b> songs</em>
              </button>
            </li>
          </ul>
          <p className="hint">Any two places work, even with a sea between them. The car then moves with your music.</p>
        </section>
      )}
    </div>
  )
}

/** The product in one corner of a row: how many songs, and the time under it. */
function Count({ away }: { away: Away | null }) {
  if (!away) return <ChevronRight className="rows-go" size={18} aria-hidden />
  return <em><b>{away.songs}</b> {songsWord(away.songs)}<small>{away.time}</small></em>
}

function Nearby({ kind, from, mode, onPick }: { kind: PlaceKind; from: LngLat | null; mode: Mode; onPick: Props['onPick'] }) {
  const [places, setPlaces] = useState<Place[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setPlaces(null)
    setError('')
    if (!from) return
    const abort = new AbortController()
    nearbyPlaces(kind.tag, kind.km, from, abort.signal).then(setPlaces, (e) => {
      if (!abort.signal.aborted) setError(e instanceof TypeError ? 'You seem to be offline' : e.message)
    })
    return () => abort.abort()
  }, [kind, from?.join()])

  const Icon = ICONS[kind.id]
  if (!from) return <p className="hint" role="status">Set a starting place to see what is near it</p>
  if (error) return <p className="error" role="alert">{error}</p>
  if (!places) return <div className="rows rows--waiting" role="status" aria-label="Looking nearby"><i /><i /><i /></div>
  if (!places.length) return <p className="hint" role="status">Nothing like that within {kind.km} km</p>
  return (
    <ul className="rows" aria-label={`${kind.label} nearby`}>
      {places.map((p) => {
        const n = estimateSongs(roughMs(mode, metresBetween(from, p.at)))
        return (
          <li key={p.at.join()}>
            <button onClick={() => onPick(p, kind.vibe)}>
              <Icon size={18} aria-hidden />
              <b>{p.name}</b>
              <span>{[distance(metresBetween(from, p.at)), p.detail].filter(Boolean).join(', ')}</span>
              <em>about <b>{n}</b> {songsWord(n)}</em>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** What will be playing: connect Spotify once, then Liked Songs and playlists sit here as covers. */
function Listening({ music, connected, onMusic, onAdd, onOpen, onError }: { music: Music | null; connected: boolean; onMusic: Props['onMusic']; onAdd: Props['onAdd']; onOpen: () => void; onError: Props['onError'] }) {
  const { library, progress } = useSynced(connected, onError)
  const lists = library?.lists

  function choose(list: spotify.SyncedList) {
    if (list.theirs) return onMusic({ kind: 'spotify', name: list.name, tracks: [], uri: `spotify:playlist:${list.id}`, url: `https://open.spotify.com/playlist/${list.id}`, image: list.image })
    if (!list.tracks.length) return onError(new Error(`“${list.name}” has no songs that can be played`))
    onMusic({ kind: 'spotify', name: list.name, tracks: list.tracks, image: list.image })
  }

  // A pasted playlist or files, named here so it is plain what will play.
  const own = music && !lists?.some((l) => l.name === music.name) ? music : null
  const chosen = own && (
    <ul className="rows">
      <li>
        <button onClick={onOpen}>
          {own.image ? <img className="rows-art" src={own.image} alt="" /> : <ListMusic size={18} aria-hidden />}
          <b>{own.name}</b>
          <span>{unread(own) ? `Chosen, plays in ${serviceOf(own)}` : `${own.tracks.length} ${songsWord(own.tracks.length)} · ${formatDuration(totalDuration(own.tracks))}, chosen`}</span>
          <ChevronRight className="rows-go" size={18} aria-hidden />
        </button>
      </li>
    </ul>
  )
  const paste = <PasteLink music={music} onMusic={onAdd} />

  if (!connected) {
    return (
      <section>
        <h2>Your music</h2>
        {chosen}
        {paste}
        <ul className="rows">
          <li>
            <button onClick={onOpen}>
              <Music2 size={18} aria-hidden />
              <b>Your own songs</b>
              <span>Audio files on this device</span>
              <ChevronRight className="rows-go" size={18} aria-hidden />
            </button>
          </li>
        </ul>
      </section>
    )
  }

  return (
    <section>
      <header>
        <h2>Your music</h2>
        <button className="link" onClick={onOpen}>{progress || 'All playlists'}</button>
      </header>
      <div className="covers">
        {!lists && [0, 1, 2].map((i) => <i key={i} />)}
        {lists?.slice(0, 10).map((l) => {
          const chosen = music?.kind === 'spotify' && music.name === l.name
          return (
            <button key={l.id} aria-pressed={chosen} onClick={() => choose(l)}>
              <span className={l.id === 'liked' ? 'cover cover--liked' : 'cover'}>
                {l.image ? <img src={l.image} alt="" loading="lazy" /> : l.id === 'liked' ? <Heart size={28} fill="currentColor" aria-hidden /> : <ListMusic size={28} aria-hidden />}
              </span>
              <b>{l.name}</b>
              <small>{chosen ? 'Chosen' : l.theirs ? 'Plays in Spotify' : `${l.tracks.length} ${songsWord(l.tracks.length)}`}</small>
            </button>
          )
        })}
      </div>
      {chosen}
      {paste}
      <p className="from-spotify">From <a href="https://open.spotify.com" target="_blank" rel="noreferrer">Spotify</a></p>
    </section>
  )
}
