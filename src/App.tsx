import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Geolocation } from '@capacitor/geolocation'
import { arrivalNote, clock, duration, estimateSongs, planTrip, songAt, songsLeft, type FillMode } from './engine'
import { distance, fetchRoute, progressOn, type LngLat, type Mode, type Place, type Route } from './geo'
import { MusicPicker, type Music } from './MusicPicker'
import { PlaceField } from './PlaceField'
import { player } from './player'
import * as spotify from './spotify'
import { TripMap } from './TripMap'

const HERE = 'My location'
const OFF_ROUTE_METRES = 250
const songsWord = (n: number) => (n === 1 ? 'song' : 'songs')
type Routes = Record<Mode, Route | null>

export function App() {
  const [from, setFrom] = useState<Place | null>(null)
  const [to, setTo] = useState<Place | null>(null)
  const [mode, setMode] = useState<Mode>('drive')
  const [routes, setRoutes] = useState<Routes | null>(null)
  const [extraMin, setExtraMin] = useState(0)
  const [music, setMusic] = useState<Music | null>(null)
  const [fill, setFill] = useState<FillMode>('fit')
  const [seed, setSeed] = useState(1)
  const [picking, setPicking] = useState(false)
  const [connected, setConnected] = useState(spotify.isConnected)
  const [travelling, setTravelling] = useState(false)
  const [here, setHere] = useState<LngLat | null>(null)
  /** Share of the route already travelled, 0 to 1. */
  const [done, setDone] = useState(0)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<{ text: string; url?: string } | null>(null)
  const playing = useSyncExternalStore(player.subscribe, player.snapshot)

  const fail = useCallback((e: unknown) => {
    setError(e instanceof TypeError ? 'You seem to be offline.' : (e as Error).message)
    setConnected(spotify.isConnected())
  }, [])

  useEffect(() => {
    spotify.listenForLogin(() => { setConnected(true); setPicking(true) }, fail)
  }, [fail])

  const locate = useCallback(async () => {
    setBusy('Finding you…')
    setError('')
    try {
      const { coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15_000 })
      setFrom({ name: HERE, detail: '', at: [coords.longitude, coords.latitude] })
    } catch {
      setError('Your location isn’t available. Type a starting place instead.')
    }
    setBusy('')
  }, [])

  useEffect(() => {
    setRoutes(null)
    setNotice(null)
    if (!from || !to) return
    const abort = new AbortController()
    setBusy('Working out the trip…')
    setError('')
    Promise.all([fetchRoute('walk', from.at, to.at, abort.signal), fetchRoute('drive', from.at, to.at, abort.signal)])
      .then(([walk, drive]) => {
        setRoutes({ walk, drive })
        if (!walk && !drive) setError('There is no road or path between these places.')
      })
      .catch((e) => !abort.signal.aborted && fail(e))
      .finally(() => !abort.signal.aborted && setBusy(''))
    return () => {
      abort.abort()
      setBusy('')
    }
  }, [from, to, fail])

  const route = routes?.[mode] ?? null
  const tripMs = route ? Math.max(60_000, route.ms + extraMin * 60_000) : 0
  const plan = useMemo(
    () => (music && tripMs ? planTrip(music.tracks, tripMs, fill, seed) : null),
    [music, tripMs, fill, seed],
  )
  const count = plan?.songs.length || (tripMs ? estimateSongs(tripMs) : 0)

  const cuts = useMemo(() => {
    if (!tripMs) return []
    if (!plan) return Array.from({ length: count - 1 }, (_, i) => (i + 1) / count)
    let end = 0
    return plan.songs.slice(0, -1).map((s) => (end += s.ms) / tripMs)
  }, [plan, count, tripMs])

  const countFor = (m: Mode) => {
    if (m === mode) return count
    const r = routes?.[m]
    if (!r) return null
    const ms = Math.max(60_000, r.ms + extraMin * 60_000)
    return (music && planTrip(music.tracks, ms, fill, seed).songs.length) || estimateSongs(ms)
  }

  // Follow the traveller while a trip is on.
  useEffect(() => {
    if (!travelling) return
    const watch = Geolocation.watchPosition({ enableHighAccuracy: true, timeout: 30_000 }, (pos) => {
      if (pos) setHere([pos.coords.longitude, pos.coords.latitude])
    })
    watch.catch(() => setError('Your location isn’t available, so the countdown can’t follow you.'))
    let lock: WakeLockSentinel | undefined
    let over = false
    navigator.wakeLock?.request('screen').then((l) => (over ? void l.release() : (lock = l)), () => {})
    return () => {
      over = true
      void watch.then((id) => Geolocation.clearWatch({ id })).catch(() => {})
      void lock?.release()
      setHere(null)
    }
  }, [travelling])

  const position = useMemo(() => (here && route ? progressOn(route.line, here) : null), [here, route])
  const onRoute = position !== null && position.offMetres <= OFF_ROUTE_METRES
  useEffect(() => {
    if (!travelling) setDone(0)
    else if (position && onRoute) setDone(position.fraction) // off the route, keep the last count
  }, [travelling, position, onRoute])
  const arrived = done > 0.985
  const remainingMs = tripMs * (1 - done)
  const shown = arrived ? 0 : travelling ? songsLeft(plan, tripMs, remainingMs) : count
  const current = playing.index >= 0 ? playing.index : travelling && plan?.songs.length ? songAt(plan, tripMs - remainingMs) : -1

  const tripName = to ? `${mode === 'walk' ? 'Walk' : 'Drive'} to ${to.name}` : ''

  async function go() {
    setError('')
    setNotice(null)
    setTravelling(true)
    if (!music || !plan) return
    try {
      if (music.kind === 'files') await player.start(plan.songs)
      else {
        setBusy('Starting Spotify…')
        setNotice({ text: `Playing on ${await spotify.playOnSpotify(tripName, plan.songs)}.` })
      }
    } catch (e) {
      fail(e)
    }
    setBusy('')
  }

  async function save() {
    setError('')
    setBusy('Saving to Spotify…')
    try {
      const { url } = await spotify.savePlaylist(tripName, plan!.songs)
      setNotice({ text: `Saved “${tripName}” to your Spotify.`, url })
    } catch (e) {
      fail(e)
    }
    setBusy('')
  }

  function endTrip() {
    player.stop()
    setTravelling(false)
    setNotice(null)
  }

  return (
    <main>
      <TripMap from={from?.at ?? null} to={to?.at ?? null} here={here} line={route?.line ?? null} cuts={cuts} />

      <div className="panel">
        <section className="sign" aria-live="polite">
          {route && to ? (
            <>
              <p className="sign-place">{to.name}</p>
              <p className="sign-count"><strong>{arrived ? 'Here' : shown}</strong>{!arrived && <span>{songsWord(shown)}{travelling ? ' to go' : ' away'}</span>}</p>
              <p className="sign-meta">
                {arrived ? 'You have arrived.' : `${duration(remainingMs)}, ${distance(route.metres * (1 - done))}`}
                {!plan && !arrived && ' (at 3½ minutes a song)'}
              </p>
              {travelling && here && !onRoute && <p className="sign-meta">You’re off this route, so the count is paused.</p>}
            </>
          ) : (
            <>
              <h1>How many songs away is it?</h1>
              <p className="sign-meta">Pick a start and a destination to find out.</p>
            </>
          )}
        </section>

        {busy && <p className="hint" role="status">{busy}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice.text} {notice.url && <a href={notice.url} target="_blank" rel="noreferrer">Open in Spotify</a>}</p>}

        {travelling ? (
          <div className="actions">
            {playing.index >= 0 && (
              <>
                <button onClick={player.toggle}>{playing.playing ? 'Pause' : 'Play'}</button>
                <button className="secondary" onClick={() => player.go(playing.index + 1).catch(fail)}>Next song</button>
              </>
            )}
            <button className="secondary" onClick={endTrip}>End trip</button>
          </div>
        ) : (
          <>
            <section className="places">
              <PlaceField label="From" placeholder="Start address or place" value={from} near={to?.at ?? null} onPick={setFrom} />
              {from?.name !== HERE && <button className="plain" onClick={locate}>Use my location</button>}
              <PlaceField label="To" placeholder="Where are you going?" value={to} near={from?.at ?? null} onPick={setTo} />
            </section>

            {routes && (routes.walk || routes.drive) && (
              <>
                <fieldset className="modes">
                  <legend>How are you going?</legend>
                  {(['walk', 'drive'] as const).map((m) => (
                    <label key={m}>
                      <input type="radio" name="mode" checked={mode === m} disabled={!routes[m]} onChange={() => setMode(m)} />
                      <b>{m === 'walk' ? 'Walk' : 'Drive'}</b>
                      <span>{routes[m] ? `${countFor(m)} ${songsWord(countFor(m)!)}` : 'No route'}</span>
                    </label>
                  ))}
                </fieldset>

                <div className="stepper" role="group" aria-label="Extra time">
                  <span>{mode === 'walk' ? 'Extra for stops' : 'Extra for traffic'}</span>
                  <button className="secondary" aria-label="5 minutes less" disabled={!extraMin} onClick={() => setExtraMin(extraMin - 5)}>−</button>
                  <output>{extraMin} min</output>
                  <button className="secondary" aria-label="5 minutes more" disabled={extraMin >= 120} onClick={() => setExtraMin(extraMin + 5)}>+</button>
                </div>
              </>
            )}

            <button className="row" onClick={() => setPicking(true)}>
              <b>{music ? music.name : 'Choose your music'}</b>
              <span>{music ? `${music.tracks.length} ${songsWord(music.tracks.length)}${music.kind === 'spotify' ? ' from Spotify' : ''}` : 'Spotify or your own files'}</span>
            </button>

            {route && (
              <div className="actions">
                <button disabled={!!busy} onClick={go}>{plan ? `Play ${count} ${songsWord(count)} and go` : 'Start trip'}</button>
                {plan && music?.kind === 'spotify' && <button className="secondary" disabled={!!busy} onClick={save}>Save to Spotify</button>}
              </div>
            )}
          </>
        )}

        {plan && (
          <section className="setlist">
            <header>
              <h2>Songs for the trip</h2>
              {!travelling && fill === 'fit' && <button className="plain" onClick={() => setSeed(seed + 1)}>Shuffle again</button>}
            </header>
            {!travelling && (
              <div className="fill" role="group" aria-label="How to choose songs">
                <button aria-pressed={fill === 'fit'} onClick={() => setFill('fit')}>End when I arrive</button>
                <button aria-pressed={fill === 'order'} onClick={() => setFill('order')}>Keep playlist order</button>
              </div>
            )}
            <p className="hint">{arrivalNote(plan)}{plan.repeats && ' Your music is shorter than the trip, so songs repeat.'}</p>
            <ol>
              {plan.songs.map((s, i) => (
                <li key={i} aria-current={i === current || undefined}>
                  <span className="num">{i + 1}</span>
                  <span className="song">
                    <b>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> : s.title}</b>
                    {s.artist && <span>{s.artist}</span>}
                  </span>
                  <span className="len">{clock(s.ms)}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
        <footer className="hint">
          Place search by <a href="https://photon.komoot.io">Photon</a>, directions by <a href="https://routing.openstreetmap.de/about.html">FOSSGIS</a>, map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>. Drive times don’t include live traffic.
        </footer>
      </div>

      <MusicPicker
        open={picking} connected={connected}
        onDisconnect={() => { setConnected(false); if (music?.kind === 'spotify') setMusic(null) }}
        onClose={() => setPicking(false)} onPick={setMusic}
      />
    </main>
  )
}
