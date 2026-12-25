import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { App as Phone } from '@capacitor/app'
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'
import { ChevronRight, Flag, Image as ImageIcon, ListMusic, Layers, LocateFixed, Minus, Play, Plus, SlidersHorizontal, Music2, Navigation, Route as RouteIcon, Settings2, Volume2, VolumeX } from 'lucide-react'
import { roadColours, songColour } from './colour'
import { Dialog } from './Dialog'
import { arrivalNote, breaksAfter, duration, estimateSongs, milestone, planTrip, songAt, type FillMode, type Track } from './engine'
import { along, distance, fetchGoogleRoute, fetchLongWay, fetchThrough, fetchWays, fetchWhatIf, imaginedMetres, seaMetres, atSea, mapLinks, metresBetween, progressOn, searchPlaces, usesMiles, type LngLat, type Mode, type Path, type Place, type Route } from './geo'
import { NowPlaying, StayForIt, TurnBanner } from './Drive'
import { coverless, findCovers, unborrow, wear } from './covers'
import { bestOrder, MAX_HALTS, newHalt, stayName, staysMs, type Halt } from './halts'
import { namePoint, readPoint, sharePoint, unnamed } from './point'
import { PointCard } from './PointCard'
import { TripPlaces } from './TripPlaces'
import { remember, type Memory } from './memories'
import { MusicMap } from './MusicMap'
import { carryOn, lineUp, planOf, retime, startOf } from './ride'
import { ahead, announce, roadAt, songCue } from './turns'
import { hush, say, wake } from './voice'
import { countriesOn, Ways, type Way } from './Ways'
import { GRAND, grandRoute, isGrand } from './trips/grand'
import { morph, type Pull, settle, usePull } from './pull'
import { canSail, fetchSail } from './sea/sail'
import { arriveNotice, cancelNotice } from './notify'
import { tripUrl } from './youtube'
import { Welcome } from './Welcome'
import { bump, cheer } from './haptics'
import { calm, journey, useJourney } from './journey'
import { BUILT_IN } from './keys'
import { appleAvailable } from './map/apple'
import { suggestVibe, VIBES, type VibeId } from './kinds'
import { readLink, serviceOf, unread } from './links'
import { loadYoutube } from './decks'
import { add, merge, playsHere, sourceOf } from './mix'
import { setScreen } from './screen'
import { Home, type Saved } from './Home'
import { listFiles } from './library'
import type { Provider } from './map/types'
import { pickTheme } from './mapThemes'
import { MusicPicker, type Music } from './MusicPicker'
import { pickSongs, type Rect } from './placeBoxes'
import { player } from './player'
import { PosterDialog } from './PosterDialog'
import { Road } from './Road'
import { Settings } from './Settings'
import { dayPart, useDark, useSetting, type Theme } from './settings'
import { Cover, Modes, Trip } from './Trip'
import { arrival, many, songsWord } from './words'
import type { SongBox } from './SongBoxes'
import * as spotify from './spotify'
import { syncNow, useSynced } from './synced'
import { useStops } from './stops'
import { tripCard, type CardTrip } from './tripCard'
import { TripMap, type Camera } from './TripMap'
import { Line } from './TripOptions'

const HERE = 'My location'
const NO_HALTS: LngLat[] = []
/** Further from the road than this and it is a different road. */
const OFF_ROUTE = { drive: 60, walk: 40 }
/** Close enough to say you are there. */
const THERE = { drive: 45, walk: 25 }
const SPOTIFY_EVERY_MS = 10_000
/** This far from the road, nobody is about to drive it: the trip is for fun. */
const ELSEWHERE_METRES = 100_000
/** Google's traffic times go out of date. */
const TRAFFIC_FRESH_MS = 15 * 60_000
const native = Capacitor.isNativePlatform()

/** `partial`: found on the way, for one mode only. */
interface SavedRoutes { key: string; ways: Record<Mode, Route[]>; pick: Record<Mode, number>; live?: boolean; made?: number; partial?: boolean }
interface Fix { at: LngLat; accuracy: number; speed: number | null }
type Sheet = 'music' | 'settings' | 'poster' | 'options' | 'songs' | null

function oldMusic(): Music[] {
  try {
    const old = JSON.parse(localStorage.getItem('trip.music') ?? 'null')
    return old ? [old] : []
  } catch {
    return []
  }
}

export function App() {
  // The trip is remembered, so closing the app on the way doesn't lose it.
  const [from, setFrom] = useSetting<Place | null>('trip.from', null)
  // The number goes up when the welcome is worth seeing again, so an update plays it once.
  const [welcomed, setWelcomed] = useSetting('welcomed.2', false)
  const [to, setTo] = useSetting<Place | null>('trip.to', null)
  /** Stops on the way, how many of them are behind the traveller, and the one being stopped at now. */
  const [halts, setHalts] = useSetting<Halt[]>('trip.halts', [])
  const [reached, setReached] = useSetting('trip.reached', 0)
  const [waiting, setWaiting] = useSetting<Halt | null>('trip.waiting', null)
  const [adding, setAdding] = useState(false)
  /** A point dropped on the map. `shared`: it came with a link, so the map goes there. */
  const [point, setPoint] = useState<{ place: Place; naming: boolean; shared: boolean } | null>(null)
  const [tipSeen, setTipSeen] = useSetting('tip.hold', false)
  const [mode, setMode] = useSetting<Mode>('trip.mode', 'drive')
  const [routes, setRoutes] = useSetting<SavedRoutes | null>('trip.ways', null)
  const [extraMin, setExtraMin] = useSetting('trip.extra', 0)
  /** The playlists chosen. Until there could be several, one was kept under another name. */
  const [parts, setParts] = useSetting<Music[]>('trip.parts', oldMusic())
  const music = useMemo(() => merge(parts), [parts])
  const [fill, setFill] = useSetting<FillMode>('trip.fill', 'fit')
  const [seed, setSeed] = useSetting('trip.seed', 1)
  const [hyper, setHyper] = useSetting('trip.hyper', false)
  const [genre, setGenre] = useSetting<string | null>('trip.genre', null)
  const [travelling, setTravelling] = useSetting('trip.on', false)
  /** The songs of the trip under way, with the lengths they really got. */
  const [line, setLine] = useSetting<Track[] | null>('trip.line', null)
  /** Songs heard before the route was last redrawn, so each song keeps its colour. */
  const [shift, setShift] = useSetting('trip.shift', 0)
  const [there, setThere] = useSetting('trip.there', false)
  /** On a "what if" trip, how far along the car is, 0 to 1: the music moves it. Null when the traveller is really going. */
  const [ride, setRide] = useSetting<number | null>('trip.ride', null)
  const pretend = ride !== null
  /** The trip's sheet pulled down to its count and its button. */
  const [low, setLow] = useState(false)
  const [peek, setPeek] = useState(false)
  const [voice, setVoice] = useSetting('voice', true)
  const [memories, setMemories] = useSetting<Memory[]>('memories', [])
  const [keeping, setKeeping] = useSetting('memories.on', true)
  const [musicMap, setMusicMap] = useState(false)
  /** Which box is being typed in on the home screen. */
  const [typing, setTyping] = useState<'from' | 'to' | null>(null)
  const [memory, setMemory] = useState(0)
  const [placeVibe, setPlaceVibe] = useSetting<VibeId | null>('trip.vibe', null)

  const [saved, setSaved] = useSetting<Saved>('places', {})
  const [recents, setRecents] = useSetting<Place[]>('recents', [])
  const [home, setHome] = useSetting<LngLat | null>('home', null)
  const [theme, setTheme] = useSetting<Theme>('theme', 'auto')
  const [mapStyle, setMapStyle] = useSetting('map', 'auto')
  const [chosenProvider, setProvider] = useSetting<Provider>('map.provider', appleAvailable ? 'apple' : 'ri')
  const [showTraffic, setShowTraffic] = useSetting('map.traffic', !appleAvailable)
  const [chosenTraveller, setTraveller] = useSetting('traveller', '')
  const traveller = chosenTraveller || (mode === 'walk' ? 'walker' : 'car')

  const [vibe, setVibe] = useState<VibeId | null>(null)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [connected, setConnected] = useState(spotify.isConnected)
  const [gps, setFix] = useState<Fix | null>(null)
  const [remote, setRemote] = useState<spotify.Playing | null>(null)
  const [looking, setLooking] = useState(false)
  /** Share of the route already travelled, 0 to 1. */
  const [done, setDone] = useState(0)
  const [camera, setCamera] = useState<Camera>('overview')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [fault, setFault] = useState('')
  const [notice, setNotice] = useState<{ text: string; url?: string } | null>(null)
  const playing = useSyncExternalStore(player.subscribe, player.snapshot)
  const flying = useJourney((j) => j.kind === 'fly')

  // Only maps the app was built with a key for. Nobody is asked to type one.
  const keys = BUILT_IN
  const wanted: Provider = (chosenProvider === 'apple' ? appleAvailable : chosenProvider !== 'ri' && keys[chosenProvider]) ? chosenProvider : 'ri'
  const provider: Provider = fault ? 'ri' : wanted
  const part = dayPart(new Date().getHours())
  const mapTheme = pickTheme(provider === 'ri' ? mapStyle : 'auto', useDark(theme))

  const fail = useCallback((e: unknown) => {
    setError(e instanceof TypeError ? 'You seem to be offline' : (e as Error).message)
    setConnected(spotify.isConnected())
  }, [])

  // Several can be pasted at once, faster than the screen redraws, so the latest is kept at hand.
  const chosen = useRef(parts)
  chosen.current = parts
  const choose = useCallback((next: Music[]) => {
    chosen.current = next
    setParts(next)
    setGenre(null)
    setError('')
  }, [])
  const setMusic = useCallback((next: Music | null) => choose(next ? [next] : []), [])
  const addMusic = (next: Music): string => {
    const { parts: together, note } = add(chosen.current, next, connected)
    choose(together)
    return note
  }

  const onTrip = useRef(travelling)
  onTrip.current = travelling

  /** `quiet`: asked on the app's own initiative, so a refusal is not reported. */
  const locate = useCallback(async (quiet = false) => {
    if (!quiet) setBusy('Finding you')
    setError('')
    try {
      const { coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15_000 })
      const at: LngLat = [coords.longitude, coords.latitude]
      // Under way, the start of the trip is history.
      if (!onTrip.current) setFrom((old) => (old?.name === HERE && metresBetween(old.at, at) < 100 ? old : { name: HERE, detail: '', at }))
    } catch {
      if (!quiet) setError('Your location isn’t available. Type a starting place instead')
    }
    setBusy('')
  }, [])

  // Somebody shared a point: its link opens here, with the point behind a #.
  useEffect(() => {
    const open = () => {
      const place = readPoint(location.hash)
      if (!place || onTrip.current) return
      history.replaceState(null, '', location.pathname + location.search)
      setWelcomed(true)
      setMusicMap(false)
      setCamera('overview')
      setPoint({ place, naming: false, shared: true })
    }
    open()
    addEventListener('hashchange', open)
    return () => removeEventListener('hashchange', open)
  }, [])

  /** Drops a point where the map was held, then finds out what is there. */
  const naming = useRef<AbortController | null>(null)
  const dropPoint = (at: LngLat) => {
    naming.current?.abort()
    const asking = (naming.current = new AbortController())
    setTipSeen(true)
    bump()
    setPoint({ place: unnamed(at), naming: true, shared: false })
    void namePoint(at, asking.signal).then((place) => {
      if (asking.signal.aborted) return
      setPoint((p) => p && p.place.at === at ? { place, naming: false, shared: false } : p)
      // Used before its name was known: it gets it now, wherever it went.
      const called = <T extends Place>(p: T): T => (p.at.join() === at.join() ? { ...p, ...place } : p)
      setFrom((p) => p && called(p))
      setTo((p) => p && called(p))
      setHalts((all) => (all.some((h) => h.at.join() === at.join()) ? all.map(called) : all))
      setRecents((all) => all.map(called))
    })
  }
  const closePoint = () => setPoint(null)

  // Songs that came without a cover get their own, a few at a time. Until 1.5 they wore the playlist's.
  const bare = useMemo(() => coverless(parts), [parts]).length > 0
  useEffect(() => {
    if (!bare) return
    setParts(unborrow)
    const abort = new AbortController()
    const timer = setTimeout(() => void findCovers(coverless(chosen.current), abort.signal, (covers) => {
      setParts((all) => all.map((p) => ({ ...p, tracks: wear(p.tracks, covers) })))
      setLine((songs) => songs && wear(songs, covers))
    }), 400)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [bare, parts.map((p) => p.name).join()])

  // The website's front page hands over a playlist link. It sits behind a #, so no server ever sees it.
  useEffect(() => {
    const link = new URLSearchParams(location.hash.slice(1)).get('playlist')
    if (!link || native) return
    history.replaceState(null, '', location.pathname + location.search)
    setWelcomed(true)
    void readLink(link).then(setMusic, fail)
  }, [])

  useEffect(() => {
    spotify.listenForLogin(() => { setConnected(true); setSheet('music'); void syncNow(fail) }, fail)
    // Files live in their own storage, so the saved list may be out of date.
    if (parts.some((p) => p.kind === 'files')) {
      void listFiles().then((tracks) => {
        setParts((all) => all.flatMap((p) => (p.kind !== 'files' ? p : tracks.length ? { ...p, tracks } : [])))
        // Their covers have a new address each time the app opens.
        const covers = new Map(tracks.map((t) => [t.id, t.image ?? null]))
        setLine((songs) => songs && wear(songs, covers))
      }, () => {})
    }
    // Start from where the traveller is. The phone app asks once; a website is only asked about if it was already allowed.
    if (!travelling && (!from || from.name === HERE)) {
      void (native ? Promise.resolve(true) : navigator.permissions?.query({ name: 'geolocation' }).then((p) => p.state === 'granted', () => false) ?? Promise.resolve(false)).then(
        (allowed) => {
          if (allowed) void locate(true)
        },
      )
    }
    if (!home) {
      // Open near the traveller's time zone, without asking where they are.
      const city = Intl.DateTimeFormat().resolvedOptions().timeZone.split('/').slice(1).pop()?.replace(/_/g, ' ')
      if (city) searchPlaces(city, null, new AbortController().signal).then((found) => found[0] && setHome(found[0].at), () => {})
    }
  }, [])

  useEffect(() => {
    if (native) void SystemBars.setStyle({ style: mapTheme.dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {})
  }, [mapTheme.dark])

  // After a sync, the chosen playlist picks up its new songs.
  const { library } = useSynced(connected, fail)
  useEffect(() => {
    const ids = (tracks: Track[]) => tracks.map((t) => t.id).join()
    const next = parts.map((p) => {
      const list = p.kind === 'spotify' && library?.lists.find((l) => l.name === p.name)
      return list && list.tracks.length && ids(list.tracks) !== ids(p.tracks) ? { ...p, tracks: list.tracks } : p
    })
    if (next.some((p, i) => p !== parts[i])) setParts(next)
  }, [library])

  // Android's back button closes what is open, then steps out of the trip, then leaves.
  const back = useRef(() => {})
  back.current = () => {
    if (sheet) setSheet(null)
    else if (point) closePoint()
    else if (adding) setAdding(false)
    else if (musicMap) setMusicMap(false)
    else if (to && !travelling) goTo(null)
    else void Phone.minimizeApp()
  }
  useEffect(() => {
    if (native) void Phone.addListener('backButton', () => back.current())
  }, [])

  function goTo(place: Place | null, suggested?: VibeId) {
    setTyping(null)
    setTo(place)
    setPlaceVibe(suggested ?? null)
    setCamera('overview')
    setAdding(false)
    if (!place) return setHalts([])
    setRecents([place, ...recents.filter((r) => r.name !== place.name)].slice(0, 5))
    if (!from) void locate()
    scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' })
  }

  /** The ready-made trip. Its road is in the app, so nothing has to be asked. */
  async function goGrand() {
    const { from: start, to: end } = GRAND
    try {
      const grand = await grandRoute()
      setTyping(null)
      setPlaceVibe(null)
      setCamera('overview')
      setFrom(start)
      setMode('drive')
      setExtraMin(0)
      setHalts([])
      setRoutes({ key: `${start.at}|${end.at}|${google ? 'google' : 'open'}`, ways: { walk: [], drive: [grand] }, pick: { walk: 0, drive: 0 }, made: Date.now() })
      setTo(end)
      scrollTo({ top: 0 })
    } catch (e) {
      fail(e)
    }
  }

  // With Google chosen, the trip is timed with Google's traffic.
  const google = provider === 'google' ? keys.google : ''
  const keyOf = (start: LngLat, by: Place[], end: LngLat) => [start, ...by.map((h) => h.at), end, google ? 'google' : 'open'].join('|')
  const key = from && to ? keyOf(from.at, halts, to.at) : ''
  const fresh = routes?.key === key && (!routes.live || Date.now() - (routes.made ?? 0) < TRAFFIC_FRESH_MS)
  useEffect(() => {
    if (!key || fresh) return
    setNotice(null)
    const abort = new AbortController()
    let live = !!google
    setBusy('Measuring the trip')
    setError('')
    const measure = async (m: Mode): Promise<Route[]> => {
      if (google) {
        try {
          const found = await fetchGoogleRoute(m, from!.at, to!.at, google, abort.signal, halts)
          return found ? [found] : []
        } catch (e) {
          if (abort.signal.aborted) throw e
          live = false
        }
      }
      if (!halts.length) return fetchWays(m, from!.at, to!.at, abort.signal)
      const way = await fetchThrough(m, [from!, ...halts, to!], abort.signal)
      return way ? [way] : []
    }
    // No road? Then it is a trip that can't happen, and those are allowed too.
    const noRoad = async (a: LngLat, b: LngLat): Promise<Route[]> => {
      const road = await fetchWhatIf(a, b, abort.signal)
      // Real roads all the way beat a ship. An imagined one comes second to it.
      const ship = road.imagined ? await fetchSail(a, b, abort.signal).catch(() => null) : null
      return [...(ship ? [ship] : []), road]
    }
    Promise.allSettled([measure('walk'), measure('drive')])
      .then(async (asked) => {
        const [walk, drive] = asked.map((a) => (a.status === 'fulfilled' ? a.value : []))
        // One of them may be too much to ask, such as walking across a continent. The other still counts.
        const refused = asked.find((a) => a.status === 'rejected')
        if (refused && !walk.length && !drive.length) throw refused.reason
        if (!walk.length && !drive.length) {
          if (!halts.length) drive.push(...(await noRoad(from!.at, to!.at)))
          else drive.push((await fetchThrough('drive', [from!, ...halts, to!], abort.signal, async (a, b) => (await noRoad(a, b))[0]))!)
        }
        if (!halts.length && isGrand(from!.at, to!.at)) drive.push(await grandRoute())
        if (abort.signal.aborted) return
        setRoutes({ key, ways: { walk, drive }, pick: { walk: 0, drive: 0 }, live, made: Date.now() })
        if (google && !live) setNotice({ text: 'Google couldn’t give directions for this key, so times are without traffic' })
        if (!drive.length) setMode('walk')
        else if (!walk.length) setMode('drive')
      })
      .catch((e) => !abort.signal.aborted && fail(e))
      .finally(() => !abort.signal.aborted && setBusy(''))
    return () => {
      abort.abort()
      setBusy('')
    }
  }, [key, !routes])

  const ways = routes?.key === key ? routes.ways[mode] : []
  const pick = routes?.key === key ? routes.pick[mode] : 0
  const route = ways[pick] ?? null
  const liveTraffic = !!route && !!routes?.live
  const tripMs = route ? Math.max(60_000, route.ms + extraMin * 60_000) : 0
  const genres = useMemo(
    () => (music?.kind === 'files' ? [...new Set(music.tracks.flatMap((t) => t.genre ?? []))].sort() : []),
    [music],
  )
  /** Ri Maps plays it itself. Otherwise Spotify does what it is told, or the service just opens. */
  const inside = playsHere(music)
  const tracks = useMemo(() => {
    const all = (music?.tracks ?? []).filter((t) => !inside || !t.away)
    const matching = genre ? all.filter((t) => t.genre === genre) : []
    return matching.length ? matching : all
  }, [music, genre, inside])
  // Another service plays its list from the top, in its own order, so the trip counts it that way too.
  const theirs = !!music && !inside && (music.kind === 'link' || (music.kind === 'spotify' && !connected))
  const order: FillMode = theirs ? 'order' : fill
  const plan = useMemo(
    () => (!tripMs ? null : travelling && line?.length ? planOf(line, tripMs) : tracks.length ? planTrip(tracks, tripMs, order, seed) : null),
    [tracks, tripMs, order, seed, travelling, line],
  )
  const breaks = useMemo(() => (hyper && plan ? breaksAfter(plan) : []), [hyper, plan])
  const count = plan?.songs.length || (tripMs ? estimateSongs(tripMs) : 0)
  const cuts = useMemo(() => {
    if (!tripMs) return []
    if (!plan) return Array.from({ length: count - 1 }, (_, i) => (i + 1) / count)
    let end = 0
    return plan.songs.slice(0, -1).map((s) => (end += s.ms) / tripMs)
  }, [plan, count, tripMs])
  const path = useMemo(() => (route ? along(route.line) : null), [route])
  const unreal = !!route && !!(route.imagined || route.stops || route.sea)
  /** Time spent standing still at the stops still to come. A what-if trip doesn't wait. */
  const restMs = unreal || pretend ? 0 : staysMs(halts.slice(travelling ? reached : 0))
  const fix = useMemo<Fix | null>(
    () => (ride !== null && travelling ? path && route && { at: path.at(ride), accuracy: 5, speed: route.metres / (route.ms / 1000) } : gps),
    [ride, travelling, path, route, gps],
  )
  const here = fix?.at ?? null

  const head = useRef<HTMLElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const planning = to !== null && !travelling
  const onYoutube = inside && tracks.some((t) => sourceOf(t) === 'youtube')
  // Its player is fetched before Play is tapped. If that fails, Play says so.
  useEffect(() => {
    if (planning && onYoutube) loadYoutube().catch(() => {})
  }, [planning, onYoutube])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    player.onTrouble = (text) => {
      setNotice({ text })
      clearTimeout(timer)
      timer = setTimeout(() => setNotice((n) => (n?.text === text ? null : n)), 6000)
    }
    return () => clearTimeout(timer)
  }, [])
  const wide = innerWidth >= 860
  const room = wide ? 12 : innerHeight < 700 ? 6 : 8
  const boxed = useMemo(() => pickSongs(count, breaks, room), [count, breaks, room])
  const boxedCuts = useMemo(() => boxed.filter((i) => i > 0).map((i) => i - 1), [boxed])
  const looked = useStops(route?.stops ? null : path, cuts, [to?.name ?? '', from?.name ?? '', ...halts.map((h) => h.name)], planning ? boxedCuts : undefined)
  // A ready-made trip brings its own places.
  const stops = useMemo(
    () => route?.stops?.slice(1, -1).map((s) => ({ name: s.name, at: s.at, song: cuts.filter((c) => c <= s.at).length })) ?? looked,
    [route, cuts, looked],
  )

  const countFor = (m: Mode) => {
    if (m === mode && route) return count
    const r = routes?.key === key ? routes.ways[m][0] : null
    if (!r) return null
    const ms = Math.max(60_000, r.ms + extraMin * 60_000)
    return planTrip(tracks, ms, order, seed).songs.length || estimateSongs(ms)
  }

  // A new route is drawn song by song while the sign counts along.
  useLayoutEffect(() => {
    if (path && !travelling) journey.run('draw', Math.min(1.8, 0.9 + count * 0.06))
  }, [path])

  // Follow the traveller while a trip is on, and keep the screen awake for the turns.
  useEffect(() => {
    if (!travelling) {
      setDone(0)
      setFix(null)
      setCamera('overview')
      return
    }
    if (there) return
    setCamera('follow')
    let over = false
    let first = true
    let watch: Promise<string> | undefined
    let again: ReturnType<typeof setTimeout> | undefined
    const stop = () => void watch?.then((id) => Geolocation.clearWatch({ id })).catch(() => {})
    const lost = (code = '') => {
      if (over) return
      stop()
      watch = undefined
      // Turned off for the app: asking again won't help. No signal, as in a garage: keep trying.
      if (/(^1|000[3789])$/.test(code)) return setError('Your location is off for Ri Maps, so turns and songs can’t follow you. Turn it on in your phone’s settings')
      clearTimeout(again)
      again = setTimeout(follow, 3000)
    }
    const follow = () => {
      if (over) return
      // Without an interval Android only reports as often as the timeout.
      watch = Geolocation.watchPosition({ enableHighAccuracy: true, timeout: 30_000, interval: 1000, minimumUpdateInterval: 1000 }, (pos, err) => {
        if (over) return
        const road = roadNow.current
        if (pos && first && road && progressOn(road, [pos.coords.longitude, pos.coords.latitude]).offMetres > ELSEWHERE_METRES) {
          setRide(0)
          return setNotice({ text: 'You’re nowhere near this road, so this is a what-if trip. The car moves with your music' })
        }
        first = false
        if (pos) setFix({ at: [pos.coords.longitude, pos.coords.latitude], accuracy: pos.coords.accuracy, speed: pos.coords.speed })
        else if (err) lost(String(err.code ?? ''))
      })
      watch.catch((e) => lost(String(e?.code ?? '')))
    }
    if (!pretend) follow()
    // The lock is dropped whenever another app comes to the front, Spotify included.
    let lock: WakeLockSentinel | undefined
    const stayAwake = () => {
      if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => (over ? void l.release() : (lock = l)), () => {})
    }
    stayAwake()
    document.addEventListener('visibilitychange', stayAwake)
    return () => {
      over = true
      clearTimeout(again)
      stop()
      document.removeEventListener('visibilitychange', stayAwake)
      void lock?.release()
    }
  }, [travelling, there, pretend])

  const roadNow = useRef<LngLat[] | null>(null)
  roadNow.current = route?.line ?? null
  const doneNow = useRef(done)
  doneNow.current = done
  const position = useMemo(
    () => (ride !== null && travelling ? { fraction: ride, offMetres: 0 } : here && route ? progressOn(route.line, here, travelling && doneNow.current > 0 ? doneNow.current : undefined) : null),
    [here, route, ride, travelling],
  )
  const onRoute = position !== null && position.offMetres <= OFF_ROUTE[mode]
  useEffect(() => {
    if (travelling && position && onRoute) setDone(position.fraction) // off the route, keep the last count
  }, [travelling, position, onRoute])

  const arrived = travelling && there
  const elapsed = tripMs * done
  // Songs that come with a player to look at, and which one is on now
  const filmed = tracks.some((t) => sourceOf(t) !== 'file')
  const nowSource = inside && line?.[playing.index] ? sourceOf(line[playing.index]) : null
  const roadSong = travelling && plan?.songs.length ? songAt(plan, elapsed) : -1
  // What is really playing decides, wherever the app can know it. Otherwise it goes by the road.
  const heard = useMemo(() => {
    if (inside) return playing.index
    if (music?.kind !== 'spotify' || !remote || !line) return -1
    return line.reduce((best, s, i) => (s.id === remote.id && (best < 0 || Math.abs(i - roadSong) < Math.abs(best - roadSong)) ? i : best), -1)
  }, [inside, music?.kind, playing.index, remote?.id, line])
  const current = travelling && heard >= 0 ? heard : roadSong
  const colours = useMemo(() => roadColours(count, travelling ? current : -1, shift), [count, travelling, current, shift])
  const songStart = current > 0 ? (cuts[current - 1] ?? done) : 0
  const songEnd = cuts[current] ?? 1
  const within = current >= 0 && songEnd > songStart ? Math.min(1, Math.max(0, (done - songStart) / (songEnd - songStart))) : 0
  const passed = travelling ? Math.max(cuts.filter((c) => c <= done).length, heard) : 0

  // A song that starts early or late moves the ones after it along the road.
  useEffect(() => {
    if (!travelling || there || !line || !fix) return
    if (pretend) {
      // Skipping a song takes the car to where the next one starts.
      const start = heard < 0 ? ride : Math.min(1, startOf(line, heard) / tripMs)
      if (Math.abs(start - ride) * tripMs > 4000) setRide(start)
      if (inside && heard >= 0 && line.length - heard < 4) {
        const longer = lineUp(line, tracks)
        player.renumber(longer, heard)
        setLine(longer)
      }
      return
    }
    if (heard < 1) return
    // It may have been playing for a while, if the app was in the background when it began.
    const began = elapsed - (remote && line[heard] ? Math.max(0, (line[heard].full ?? line[heard].ms) - remote.left + Date.now() - remote.read) : 0)
    let next = Math.abs(startOf(line, heard) - began) > 4000 ? retime(line, heard, began) : line
    if (inside && line.length - heard < 4) {
      next = lineUp(next, tracks)
      player.renumber(next, heard)
    }
    if (next !== line) setLine(next)
  }, [heard])

  const felt = useRef(0)
  useEffect(() => {
    if (travelling && passed > felt.current) bump()
    felt.current = passed
  }, [passed, travelling])

  // The street each song played on is kept as the next one starts.
  const share = position && onRoute ? position.fraction : done
  const stretch = useRef<{ song: Track; colour: string; at: number; path: Path; route: Route } | null>(null)
  const keepStretch = (until: number) => {
    const s = stretch.current
    stretch.current = null
    if (!s || !keeping || pretend || (until - s.at) * s.path.metres < 60) return
    setMemories((all) => remember(all, {
      title: s.song.title, artist: s.song.artist, image: s.song.image?.startsWith('blob:') ? undefined : s.song.image, colour: s.colour,
      street: roadAt(s.route.turns ?? [], ((s.at + until) / 2) * s.path.metres), line: s.path.slice(s.at, until),
    }))
  }
  const located = fix !== null
  useEffect(() => {
    keepStretch(share)
    const song = (line ?? plan?.songs)?.[current]
    if (travelling && !there && located && path && route && song) stretch.current = { song, colour: songColour(current + shift), at: share, path, route }
  }, [travelling, there, located, path, current])

  // Turns, on the banner and aloud
  const turns = route?.turns ?? []
  const covered = path ? path.metres * done : 0
  const upcoming = travelling && !there && turns.length ? ahead(turns, covered) : null
  const toTurn = upcoming ? upcoming.turn.m - covered : 0
  const speed = fix?.speed ?? (route ? route.metres / (route.ms / 1000) : 0)
  const turnNow = !!upcoming && toTurn <= (mode === 'walk' ? 15 : Math.max(35, speed * 4))
  const turnShare = upcoming && path ? upcoming.turn.m / path.metres : null
  const said = useRef(new Set<string>())
  useEffect(() => void said.current.clear(), [path])
  useEffect(() => {
    if (!travelling || there || !located || !path || !onRoute) return
    const text = announce(turns, covered, speed, mode, usesMiles, said.current, (t) => songCue(plan, t.m / path.metres))
    if (text && voice) say(text)
  }, [covered, located, onRoute])

  // There: the last song may play to its end.
  useEffect(() => {
    if (!travelling || there || !route || !to || !fix || (route.halts && reached < route.halts.length)) return
    const close = (onRoute && route.metres * (1 - done) < THERE[mode]) || metresBetween(fix.at, to.at) < THERE[mode]
    if (!close) return
    setThere(true)
    cheer()
    void cancelNotice()
    player.lastSong = true
    last.current = remote?.id ?? ''
    if (voice) say('You’ve arrived')
  }, [fix, done, reached])

  // A stop on the way: the music waits there, and goes on when the traveller does.
  const nextHalt = travelling && !there && route?.halts ? (halts[reached] ?? null) : null
  const parked = useRef<{ at: LngLat | null; hushed: boolean }>({ at: null, hushed: false })
  useEffect(() => {
    if (!nextHalt || !fix || !path || waiting) return
    const left = (route!.halts![reached] - done) * path.metres
    if (!(onRoute && left < THERE[mode]) && metresBetween(fix.at, nextHalt.at) > THERE[mode] * 1.5) return
    setReached(reached + 1)
    bump()
    if (voice) say(`You’ve reached ${nextHalt.name}`)
    if (!nextHalt.stay || pretend) {
      setNotice({ text: `Stop ${reached + 1}: ${nextHalt.name}` })
      setTimeout(() => setNotice((n) => (n?.text.endsWith(nextHalt.name) ? null : n)), 5000)
      return
    }
    parked.current = { at: fix.at, hushed: !!controls && isPlaying }
    if (parked.current.hushed) controls!.toggle()
    setWaiting(nextHalt)
  }, [fix, done, reached, waiting])
  const driveOn = () => {
    if (parked.current.hushed && controls && !isPlaying) controls.toggle()
    parked.current = { at: null, hushed: false }
    setWaiting(null)
  }
  useEffect(() => {
    if (!waiting || !fix) return
    // After a restart it isn't known where the car was left, so it counts from here.
    parked.current.at ??= fix.at
    if (metresBetween(parked.current.at, fix.at) > (mode === 'walk' ? 60 : 130)) driveOn()
  }, [fix, waiting])
  function skipHalt() {
    if (!nextHalt) return
    if (!pretend) return fix ? void reroute(false, halts.slice(reached + 1)) : setNotice({ text: 'Your position isn’t known yet, so there is no new route' })
    const left = halts.filter((_, i) => i !== reached)
    setHalts(left)
    setRoutes((r) => r && { ...r, key: keyOf(from!.at, left, to!.at), ways: { ...r.ways, [mode]: r.ways[mode].map((w) => ({ ...w, halts: w.halts?.filter((_, i) => i !== reached) })) } })
  }

  // Follow what Spotify plays, so skipping there changes the road here.
  const last = useRef('')
  const remoteOn = travelling && music?.kind === 'spotify' && connected
  const listen = useCallback(() => spotify.nowPlaying().then(setRemote, () => {}), [])
  useEffect(() => {
    if (!remoteOn) return setRemote(null)
    const ask = () => document.visibilityState === 'visible' && void listen()
    ask()
    const timer = setInterval(ask, SPOTIFY_EVERY_MS)
    document.addEventListener('visibilitychange', ask)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', ask)
    }
  }, [remoteOn])
  useEffect(() => {
    if (there && remote?.playing && last.current && remote.id !== last.current) {
      last.current = ''
      void spotify.control.pause().then(listen, () => {})
    }
  }, [there, remote])
  const songLeft = useCallback(
    () => (inside ? player.left() : remote?.playing ? remote.left - (Date.now() - remote.read) : null),
    [inside, remote],
  )
  const command = (work: () => Promise<unknown>) => void work().then(() => setTimeout(() => void listen(), 500), fail)
  const controls = inside && playing.index >= 0
    ? { toggle: player.toggle, next: () => void player.go(playing.index + 1).catch(fail), back: () => void player.go(Math.max(0, playing.index - 1)).catch(fail) }
    : music?.kind === 'spotify' && remote
      ? { toggle: () => command(remote.playing ? spotify.control.pause : spotify.control.play), next: () => command(spotify.control.next), back: () => command(spotify.control.previous) }
      : null
  const isPlaying = inside ? playing.playing : !!remote?.playing

  // On a what-if trip the music is the engine: the car goes while it plays, and waits when it is paused.
  const engine = useRef({ stopped: false, tripMs })
  engine.current = { stopped: !!controls && !isPlaying, tripMs }
  useEffect(() => {
    if (!travelling || there || !pretend) return
    let last = Date.now()
    const timer = setInterval(() => {
      const passed = Date.now() - last
      last += passed
      const { stopped, tripMs: whole } = engine.current
      if (!stopped && whole) setRide((at) => (at === null ? at : Math.min(1, at + passed / whole)))
    }, 1000)
    return () => clearInterval(timer)
  }, [travelling, there, pretend])

  // A new route from here: because of a wrong turn, or to hear more.
  const moment = useRef({ line, current, elapsed, plan, share, travelling, there })
  moment.current = { line, current, elapsed, plan, share, travelling, there }
  const redrawn = useRef<{ busy: boolean; at: number; off: number; where: LngLat | null; tries: number }>({ busy: false, at: 0, off: 0, where: null, tries: 0 })
  async function reroute(longer: boolean, by = halts.slice(reached)) {
    if (redrawn.current.busy || !fix || !to || pretend) return
    redrawn.current.busy = true
    redrawn.current.at = Date.now()
    redrawn.current.where = fix.at
    const at = fix.at
    setLooking(true)
    try {
      const signal = AbortSignal.timeout(20_000)
      const start = { name: HERE, detail: '', at }
      const [fast] = by.length ? [await fetchThrough(mode, [start, ...by, to], signal)] : await fetchWays(mode, at, to.at, signal)
      const next = fast && longer ? await fetchLongWay(mode, at, to.at, fast, signal) : fast
      const now = moment.current
      if (!now.travelling || now.there) return
      if (!next) {
        if (longer) setNotice({ text: 'There is no good longer way from here' })
        return
      }
      const before = now.plan ? now.plan.songs.length - Math.max(0, now.current) : 0
      const songs = now.line && now.current >= 0
        ? lineUp(carryOn(now.line, now.current, startOf(now.line, now.current + 1) - now.elapsed), inside ? tracks : [])
        : null
      const ways: Record<Mode, Route[]> = { walk: [], drive: [] }
      ways[mode] = [next]
      keepStretch(now.share)
      setFrom(start)
      setHalts(by)
      setReached(0)
      setRoutes({ key: keyOf(at, by, to.at), ways, pick: { walk: 0, drive: 0 }, made: Date.now(), partial: true })
      setExtraMin(0)
      setDone(0)
      if (songs) {
        setLine(songs)
        setShift(shift + now.current)
        player.renumber(songs, 0)
      }
      void arriveNotice(to.name, next.ms + staysMs(by))
      const after = songs ? planOf(songs, Math.max(60_000, next.ms)).songs.length : 0
      if (longer) setNotice({ text: after > before ? `The long way: ${after - before} more ${songsWord(after - before)}` : `The long way, ${duration(next.ms)}` })
      if (voice && (longer || redrawn.current.tries < 2)) say(longer ? 'Taking the long way' : 'New route')
    } catch (e) {
      if (longer) fail(e)
    } finally {
      redrawn.current.busy = false
      setLooking(false)
    }
  }
  useEffect(() => {
    const r = redrawn.current
    // At a stop the car may well stand off the road.
    if (!travelling || there || waiting || !fix || !position || fix.accuracy > 60) return void (r.off = 0)
    if (onRoute) return void (r.off = r.tries = 0)
    r.off++
    // A car park is off the road too. Each try that doesn't get back on the road waits for more ground and more time.
    const moved = !r.where || metresBetween(r.where, fix.at) > 60 * (1 + r.tries)
    if (r.off < 3 || !moved || Date.now() - r.at < 12_000 * (1 + r.tries)) return
    r.tries = Math.min(9, r.tries + 1)
    void reroute(false)
  }, [fix])

  /** The long way round, looked up only when asked for. */
  async function findLonger() {
    if (!from || !to || !ways[0]) return
    setLooking(true)
    setError('')
    try {
      const found = await fetchLongWay(mode, from.at, to.at, ways[0], AbortSignal.timeout(25_000))
      if (!found) setNotice({ text: 'There is no good longer way for this trip' })
      else setRoutes((r) => (r?.key === key ? { ...r, ways: { ...r.ways, [mode]: [...r.ways[mode], found] }, pick: { ...r.pick, [mode]: r.ways[mode].length } } : r))
    } catch (e) {
      fail(e)
    }
    setLooking(false)
  }
  async function goBySea() {
    if (!from || !to) return
    setLooking(true)
    setError('')
    try {
      const ship = await fetchSail(from.at, to.at, AbortSignal.timeout(30_000))
      if (!ship) setNotice({ text: 'No ship goes between these places' })
      else setRoutes((r) => (r?.key === key ? { ...r, ways: { ...r.ways, drive: [...r.ways.drive, ship] }, pick: { ...r.pick, drive: r.ways.drive.length } } : r))
    } catch (e) {
      fail(e)
    }
    setLooking(false)
  }
  const choices = useMemo<Way[]>(
    () => (planning ? ways : []).map((r, i) => {
      const ms = Math.max(60_000, r.ms + extraMin * 60_000)
      const p = i === pick ? plan : tracks.length ? planTrip(tracks, ms, order, seed) : null
      return { route: r, plan: p, songs: p?.songs.length || estimateSongs(ms), ms }
    }),
    [planning, ways, pick, plan, tracks, extraMin, order, seed],
  )

  const tripName = to ? `${mode === 'walk' ? 'Walk' : 'Drive'} to ${to.name}` : ''
  const meta = route ? `${duration(tripMs - elapsed)}, ${distance(route.metres * (1 - done))}` : busy || (to && !from ? 'Add a start' : '')
  const note =
    travelling && here && !onRoute ? (looking ? 'Finding a new route' : 'Off the route, so the count is paused')
    : hyper && route ? (travelling ? milestone(done) : breaks.length ? `${breaks.length} ${breaks.length === 1 ? 'break' : 'breaks'} on the way` : 'Hyper road trip')
    : waiting ? ''
    : travelling && pretend ? (atSea(route, done) ? 'At sea: the ship moves with your music' : 'What-if trip: the car moves with your music')
    : route?.ports ? `Sail ${distance(seaMetres(route))} from ${route.ports[0]} to ${route.ports[1]}`
    : route?.stops ? `${countriesOn(route)} countries, just for fun. Some of these borders are closed or unsafe`
    : route?.imagined ? `What if: ${distance(imaginedMetres(route))} of this has no road`
    : halts.length && !travelling ? `${halts.length} ${halts.length === 1 ? 'stop' : 'stops'}${restMs ? `, ${duration(restMs)} there. The music waits` : ' on the way'}`
    : liveTraffic && !travelling ? 'With today’s traffic'
    : ''

  // The iPhone's widgets and live trip
  const card = useMemo<CardTrip | null>(
    () => (route && to ? { to: to.name, meta: `${duration(tripMs)}, ${distance(route.metres)}`, count, plan, colours, walking: mode === 'walk', hyper, who: traveller, theme } : null),
    [route, to, tripMs, count, plan, colours, mode, hyper, traveller, theme],
  )
  useEffect(() => {
    if (travelling) return
    const timer = setTimeout(() => tripCard.plan(card), 600)
    return () => clearTimeout(timer)
  }, [card, travelling])
  const live = travelling && card !== null
  useEffect(() => {
    if (live) tripCard.start(card!, path!, route!.turns ?? [], pretend, () => setNotice({ text: 'To see your trip in the Dynamic Island and on the lock screen, turn on Live Activities for Ri Maps in Settings' }))
  }, [live, path, pretend])
  // Apart from the above: a new route goes on in the same live trip, because iOS allows no new one in the background.
  useEffect(() => {
    if (live) return () => tripCard.end()
  }, [live])
  // The phone can't follow a car that isn't there, so it is told, every quarter of a minute.
  const nudge = ride === null ? -1 : Math.floor((ride * tripMs) / 15_000)
  useEffect(() => {
    if (live && ride !== null) tripCard.moved(ride)
  }, [live, nudge])
  useEffect(() => {
    if (live && heard >= 0) tripCard.playing(heard)
  }, [live, heard])

  async function go() {
    setRide(unreal ? 0 : null)
    if (!unreal) void arriveNotice(to!.name, tripMs + restMs)
    setReached(0)
    setWaiting(null)
    setAdding(false)
    closePoint()
    setError('')
    setNotice(null)
    journey.stop()
    const songs = plan ? lineUp(plan.songs, tracks) : null
    setLine(songs)
    setShift(0)
    setThere(false)
    setRemote(null)
    said.current.clear()
    redrawn.current = { busy: false, at: 0, off: 0, where: null, tries: 0 }
    setTravelling(true)
    scrollTo({ top: 0 })
    wake()
    if (voice) say(`${count} ${songsWord(count)} to ${to!.name}`)
    await playFrom(0, false, songs)
  }

  async function playFrom(index: number, retried = false, songs: Track[] | null = line) {
    if (!music) return
    // A playlist the app can't read plays as it is, and the trip keeps counting here.
    const blind = unread(music)
    if (theirs || (blind && !(music.uri && connected))) return void window.open(music.url, '_blank')
    if (!blind && !plan) return
    // Outside a website, YouTube is handed exactly the songs that fit, and plays them itself.
    if (music.kind === 'youtube' && !blind && !inside) return void window.open(tripUrl(plan!.songs.slice(index)), '_blank')
    bump()
    setError('')
    try {
      if (inside) await player.start(songs ?? plan!.songs, index)
      else {
        setBusy('Starting Spotify')
        const speaker = blind ? await spotify.playContext(music.uri!) : await spotify.playOnSpotify(tripName, (songs ?? plan!.songs).slice(index))
        setNotice({ text: `Playing on ${speaker}` })
        setTimeout(() => { setNotice(null); void listen() }, 2500)
      }
    } catch (e) {
      if (native && !retried && e instanceof spotify.NoDevice) {
        setNotice({ text: 'Opening Spotify. Come back here and your music starts' })
        const back = () => {
          if (document.visibilityState !== 'visible') return
          document.removeEventListener('visibilitychange', back)
          void playFrom(index, true, songs)
        }
        document.addEventListener('visibilitychange', back)
        window.open('spotify:', '_blank')
      } else fail(e)
    }
    setBusy('')
  }

  async function saveToSpotify() {
    setError('')
    setBusy('Saving to Spotify')
    try {
      const { url } = await spotify.savePlaylist(tripName, plan!.songs)
      setNotice({ text: `“${tripName}” is in your Spotify`, url })
    } catch (e) {
      fail(e)
    }
    setBusy('')
  }

  function openMusic() {
    setVibe(null)
    setSheet('music')
  }

  function fly() {
    if (flying) return journey.stop()
    scrollTo({ top: 0, behavior: 'smooth' })
    setCamera('free')
    journey.run('fly', Math.min(28, Math.max(10, 7 + count * 0.8)))
  }

  function endTrip() {
    void cancelNotice()
    hush()
    keepStretch(share)
    player.stop()
    setTravelling(false)
    setRide(null)
    setThere(false)
    setLine(null)
    setShift(0)
    setNotice(null)
    setReached(0)
    setWaiting(null)
    if (routes?.partial) setRoutes(null)
    if (arrived) {
      setTo(null)
      setHalts([])
    }
  }

  const narrow = innerWidth < 860
  // A trip across the world needs the whole screen to be seen, so its sheet starts out low.
  const vast = planning && narrow && !!route && route.metres > 7_000_000
  useEffect(() => setLow(vast), [vast, key])

  const stage = travelling && route ? 'travel' : planning ? 'plan' : musicMap ? 'memories' : 'ask'

  // The sheet glides from where it was to where it goes next, and what is new on it follows.
  const searching = stage === 'ask' && typing !== null
  const view = `${stage} ${searching}`

  // The sheet follows the finger. On a trip: down to just the count and the button, up again, and once more for all the songs.
  // At home: down to just the search, which leaves the map, and up as far as it goes.
  const lowered = stage === 'plan' ? low : stage === 'ask' && !searching && narrow && peek
  useEffect(() => setPeek(false), [stage])
  const opening = useRef(false)
  const pullTrip = (way: Pull | null, speed: number) => {
    const wasLow = opening.current
    opening.current = false
    if (wasLow ? way !== 'up' : way === 'down') morph(panel.current!, () => setLow(true), speed)
    else if (!wasLow && way === 'up') setSheet('songs')
  }
  const pullHome = (way: Pull | null, speed: number) => {
    const el = panel.current!
    if (way === 'up') morph(el, () => (peek ? setPeek(false) : el.scrollIntoView()), speed)
    if (way === 'down') morph(el, () => { if (scrollY > 0) scrollTo(0, 0); else setPeek(true) }, speed)
  }
  usePull(panel, {
    on: narrow && !searching && (stage === 'plan' || stage === 'ask'), hold: stage === 'ask' ? '.grab, .home > h1' : undefined,
    ways: stage === 'ask' ? { up: 'far', ...(peek && scrollY <= 0 ? {} : { down: 'far' }) } : low ? { up: 'far' } : { up: 'near', down: 'far' },
    // Pulled up from low, the sheet is laid out in full at once, so what it shows rises with the finger.
    onGrab: (way) => {
      if (stage !== 'plan' || !low || way !== 'up') return
      opening.current = true
      morph(panel.current!, () => setLow(false))
    },
    onPull: stage === 'ask' ? pullHome : pullTrip,
  })
  const toggleSheet = () => morph(panel.current!, () => {
    if (stage === 'plan') return setLow(!low)
    if (scrollY > 0) scrollTo(0, 0)
    setPeek(!peek)
  })
  const glide = useRef({ view, sheet: 0, card: null as DOMRect | null, move: false })
  if (glide.current.view !== view) {
    // Read before React changes the page: this is still the old screen.
    glide.current = {
      view, move: true, sheet: panel.current?.getBoundingClientRect().top ?? 0,
      card: document.querySelector('.route-card, .head-card')?.getBoundingClientRect() ?? null,
    }
  }
  useLayoutEffect(() => {
    const { move, sheet, card } = glide.current
    if (!move) return
    glide.current.move = false
    if (searching) scrollTo({ top: 0 })
    if (calm() || !panel.current) return
    const easing = 'cubic-bezier(0.22, 1, 0.36, 1)'
    const top = panel.current.getBoundingClientRect().top
    settle(panel.current, Math.max(top - innerHeight, Math.min(top + innerHeight, sheet)))
    const next = document.querySelector('.head-card')?.getBoundingClientRect()
    if (card && next && stage === 'plan') head.current?.animate([{ transform: `translateY(${card.top - next.top}px)` }, { transform: 'none' }], { duration: 460, easing })
    const parts = panel.current.querySelectorAll(searching ? '.home > section, .home > .search-head' : ':scope > *:not(.home), .home > *:not(.route-card)')
    ;[...parts].slice(0, 9).forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: 50 + i * 32, easing, fill: 'backwards' }))
  }, [view])

  // iPhone pushes the whole page up to show the box when the keyboard first opens, judging by where the box was while
  // the sheet was still gliding. The search screen doesn't move, so any such push is undone.
  useEffect(() => {
    if (!searching) return
    const since = performance.now()
    const still = () => {
      if (scrollX || scrollY) scrollTo(0, 0)
      // The sheet scrolls by hand once it has settled, to reach results behind the keyboard.
      if (panel.current && performance.now() - since < 900) panel.current.scrollTop = 0
    }
    const later = [60, 150, 300, 450, 650, 900].map((ms) => setTimeout(still, ms))
    addEventListener('scroll', still, true)
    visualViewport?.addEventListener('resize', still)
    visualViewport?.addEventListener('scroll', still)
    return () => {
      later.forEach(clearTimeout)
      removeEventListener('scroll', still, true)
      visualViewport?.removeEventListener('resize', still)
      visualViewport?.removeEventListener('scroll', still)
    }
  }, [searching])

  // What covers the map on the trip screen, so the road and the boxes stay clear of it.
  const [cover, setCover] = useState<Rect[]>([])
  useLayoutEffect(() => {
    if (stage !== 'plan') return setCover([])
    const measure = () => {
      // Under a finger nothing is decided yet.
      if (panel.current && 'held' in panel.current.dataset) return
      const next = [head.current, panel.current].flatMap((el) => {
        if (!el) return []
        // Where it will rest, not where it is while it glides in.
        return [{ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }]
      })
      setCover((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(panel.current!)
    if (head.current) watch.observe(head.current)
    addEventListener('resize', measure)
    addEventListener('sheet', measure)
    return () => {
      watch.disconnect()
      removeEventListener('resize', measure)
      removeEventListener('sheet', measure)
    }
  }, [stage])

  const boxes = useMemo<SongBox[]>(() => {
    if (!route || !planning) return []
    return boxed.map((i) => {
      const at = i ? cuts[i - 1] : 0
      const place = stops?.find((s) => s.song === i)?.name
      return {
        number: i + 1,
        title: plan?.songs[i].title ?? `Song ${i + 1}`,
        where: i === 0 ? `from ${from!.name === HERE ? 'here' : from!.name}` : place ? `near ${place}` : `${duration(at * tripMs)} in`,
        at,
        middle: (at + (cuts[i] ?? 1)) / 2,
        image: plan?.songs[i].image,
        colour: colours[i],
        isBreak: breaks.includes(i - 1),
      }
    })
  }, [route, planning, boxed, breaks, cuts, stops, plan, music, from, colours, tripMs])

  const haltPins = useMemo(() => halts.map((h) => h.at), [halts])
  const shorter = useMemo(() => {
    if (!from || !to || halts.length < 2) return null
    const order = bestOrder(from.at, halts, to.at)
    return order.some((h, i) => h !== halts[i]) ? order : null
  }, [from, to, halts])
  function addHalt(place: Place) {
    // Put where it makes the least detour: nobody adds stops in driving order.
    const start = from?.at ?? place.at
    const tries = Array.from({ length: halts.length + 1 }, (_, i) => [...halts.slice(0, i), newHalt(place), ...halts.slice(i)])
    const length = (list: Halt[]) => [start, ...list.map((h) => h.at), to!.at].reduce((sum, p, i, all) => (i ? sum + metresBetween(all[i - 1], p) : 0), 0)
    setHalts(tries.reduce((a, b) => (length(b) < length(a) - 1 ? b : a)))
    setLow(false)
    setCamera('overview')
  }
  const trip = useMemo(() => (stage === 'plan' ? { boxes, halts: route?.halts ?? [], cover, onOpen: () => setSheet('songs' as const) } : null), [stage, boxes, cover, route?.halts])

  const suggested = suggestVibe(hyper, placeVibe ?? undefined, part)
  const songNow = (line ?? plan?.songs)?.[current]
  const panelTop = cover[1]?.y

  return (
    <main
      data-stage={stage} data-searching={searching || undefined} data-part={part} data-provider={provider} data-hyper={hyper || undefined} data-low={lowered || undefined}
      style={panelTop !== undefined ? ({ '--under': `${Math.max(0, innerHeight - panelTop)}px`, '--head': `${cover[0].y + cover[0].h}px` } as CSSProperties) : undefined}
    >
      {!welcomed && <Welcome onDone={() => setWelcomed(true)} onLocate={() => void locate()} onMusic={openMusic} />}
      <TripMap
        provider={provider} providerKey={provider === 'google' || provider === 'yandex' ? keys[provider] : ''} traffic={showTraffic}
        path={path} imagined={route?.imagined} sea={route?.sea} from={from?.at ?? null} mine={from?.name === HERE} to={to?.at ?? null} here={position && onRoute && path ? path.at(position.fraction) : here} done={done} speed={fix?.speed ?? 0} home={home}
        memories={stage === 'memories' ? { list: memories, chosen: memory, onChoose: setMemory } : null} cuts={cuts} colours={colours} breaks={breaks}
        still={lowered && stage === 'ask'} theme={mapTheme} trip={trip} traveller={traveller} walking={mode === 'walk'} camera={camera} onCamera={setCamera}
        onTraveller={() => setSheet('settings')} onFault={setFault}
        halts={planning || travelling ? haltPins : NO_HALTS} point={point?.place.at ?? null} goToPoint={!!point?.shared}
        onHold={(stage === 'ask' && !searching) || (stage === 'plan' && !flying) ? dropPoint : null}
      />

      {stage === 'plan' && (
        <TripPlaces
          box={head} from={from} to={to} halts={halts} home={home} adding={adding} onAdding={setAdding}
          onFrom={setFrom} onTo={goTo} onHalts={setHalts} onAdd={addHalt}
          onOrder={shorter ? () => setHalts(shorter) : null} onLocate={() => void locate()} onBack={() => goTo(null)}
        />
      )}
      {stage === 'ask' && !searching && !tipSeen && welcomed && !point && !sheet && (
        <button className="tip" onClick={() => setTipSeen(true)}>{narrow ? 'Press and hold the map to drop a point' : 'Hold or right-click the map to drop a point'}</button>
      )}
      {point && stage !== 'travel' && (
        <PointCard
          place={point.place} naming={point.naming} from={from?.at ?? null} mode={mode}
          onStop={stage === 'plan' && halts.length < MAX_HALTS ? () => { addHalt(point.place); closePoint() } : null}
          onGo={() => { goTo(point.place); closePoint() }}
          onStart={() => { setFrom(point.place); closePoint() }}
          onShare={() => void sharePoint(point.place).then((copied) => copied && setNotice({ text: 'Link copied. Whoever opens it sees this point' }), () => setNotice({ text: 'The link couldn’t be copied here' }))}
          onClose={closePoint}
        />
      )}
      <div className="map-tools">
        <button className="round" aria-label="Maps and looks" onClick={() => setSheet('settings')}><Layers size={24} aria-hidden /></button>
        {stage === 'travel' && !arrived && (
          <>
            <button className="round" aria-label="Spoken directions" aria-pressed={voice} onClick={() => { setVoice(!voice); if (voice) hush(); else { wake(); say('Spoken directions on') } }}>{voice ? <Volume2 size={21} aria-hidden /> : <VolumeX size={21} aria-hidden />}</button>
            <button className="round" aria-label="Take the long way, for more songs" disabled={looking || !fix || pretend || !!nextHalt} onClick={() => void reroute(true)}><RouteIcon size={21} aria-hidden /></button>
          </>
        )}
        {camera === 'free' && (path || from) && !flying && stage !== 'travel' && stage !== 'memories' && (
          <button className="round" aria-label={path ? 'Show the whole trip' : 'Back to the start'} onClick={() => setCamera('overview')}><LocateFixed size={24} aria-hidden /></button>
        )}
      </div>
      {upcoming && (
        <TurnBanner turn={upcoming.turn} then={upcoming.then} metres={toTurn} now={turnNow} cue={turnShare === null ? null : songCue(plan, turnShare)} colour={songColour(Math.max(0, current) + shift)} to={to!.name} />
      )}
      {stage === 'travel' && camera === 'free' && <button className="recentre" onClick={() => setCamera('follow')}><Navigation size={16} fill="currentColor" aria-hidden />Re-centre</button>}
      {stage === 'travel' && !arrived && fix?.speed != null && fix.speed >= 0 && mode === 'drive' && (
        <p className="speed" aria-label="Your speed"><b>{Math.round(fix.speed * (atSea(route, done) ? 1.944 : usesMiles ? 2.237 : 3.6))}</b>{atSea(route, done) ? 'knots' : usesMiles ? 'mph' : 'km/h'}</p>
      )}

      {stage === 'ask' && (
        <nav className="tabs" aria-label="App">
          <button aria-current={!sheet ? 'page' : undefined} onClick={() => setSheet(null)}><Navigation size={22} aria-hidden />Trip</button>
          <button aria-current={sheet === 'music' ? 'page' : undefined} onClick={openMusic}><Music2 size={22} aria-hidden />Music</button>
          <button aria-current={sheet === 'settings' ? 'page' : undefined} onClick={() => setSheet('settings')}><Settings2 size={22} aria-hidden />Settings</button>
        </nav>
      )}
      <div
        className="panel" ref={panel}
        onFocus={(e) => { const box = e.target.closest<HTMLElement>('.route-card [data-box]'); if (box) setTyping(box.dataset.box as 'from' | 'to') }}
        onBlur={(e) => { if (!(e.relatedTarget as Element | null)?.closest('.route-card [data-box]')) setTyping(null) }}
        // A tap would close the search first, and slide the thing being tapped away from under the finger.
        onMouseDown={(e) => { if (searching && (e.target as Element).closest('button')) e.preventDefault() }}
      >
        {(stage === 'plan' || (stage === 'ask' && !searching)) && <button className="grab" aria-label={!lowered ? 'Make room for the map' : stage === 'plan' ? 'Show the whole trip' : 'Show the whole sheet'} aria-expanded={!lowered} onClick={toggleSheet} />}
        {stage === 'travel' && <button className="grab" aria-label="Show more or less" onClick={() => scrollTo({ top: scrollY > 40 ? 0 : innerHeight * 0.55, behavior: calm() ? 'auto' : 'smooth' })} />}
        {/* First, so that what went wrong is seen without scrolling. */}
        {error && <p className="banner banner--bad" role="alert">{error}</p>}
        {fault && stage !== 'travel' && <p className="banner banner--bad" role="alert">{fault}. Showing the Ri map</p>}
        {notice && <p className="banner" role="status">{notice.text} {notice.url && <a href={notice.url} target="_blank" rel="noreferrer">Open in Spotify</a>}</p>}
        {stage === 'plan' && route && <Modes mode={mode} counts={{ walk: countFor('walk'), drive: countFor('drive') }} onMode={setMode} />}
        {stage === 'ask' && (
          <Home
            from={from} near={from?.at ?? home} mode={mode} saved={saved} recents={recents} music={music} connected={connected}
            onFrom={setFrom} onLocate={() => void locate()} onPick={goTo}
            onMusic={setMusic} onAdd={addMusic} onOpenMusic={openMusic} onError={fail}
            typing={searching ? typing : null} onClose={() => { (document.activeElement as HTMLElement | null)?.blur(); setTyping(null) }}
            memories={memories} onMusicMap={() => { setMemory(0); setMusicMap(true) }} onGrand={() => void goGrand()}
          />
        )}
        {stage === 'memories' && (
          <MusicMap
            memories={memories} chosen={memory} keeping={keeping} onChoose={setMemory} onKeep={setKeeping}
            onForget={() => { setMemories([]); setMusicMap(false) }} onBack={() => setMusicMap(false)}
          />
        )}
        {(stage === 'plan' || arrived) && to && <Trip
          to={to} arrived={arrived} songs={route ? count : 0} cuts={cuts} meta={meta}
          estimate={planning && !!route && !plan} arrive={route ? Date.now() + tripMs + restMs : null} note={note} traveller={traveller}
        />}
        {stage === 'plan' && route && <Ways ways={choices} pick={pick} onPick={(i) => setRoutes((r) => r && { ...r, pick: { ...r.pick, [mode]: i } })} onLonger={ways.length < 2 && !halts.length && !google && !unreal && route.metres < 3_000_000 ? () => void findLonger() : null} onSail={mode === 'drive' && !halts.length && from && !ways.some((w) => w.sea) && canSail(from.at, to!.at) ? () => void goBySea() : null} looking={looking} />}
        <p className="sr" role="status">{route && !arrived ? `${count - passed} ${songsWord(count - passed)} to ${to!.name}, ${meta}` : arrived ? 'You have arrived' : busy}</p>


        {stage === 'plan' && route && (
          <>
            {music && (
              <button className="music-row" onClick={openMusic}>
                <Cover image={music.image ?? plan?.songs[0]?.image} kind={music.kind} />
                <span><b>{music.name}</b><small>{unread(music) ? `Plays in ${serviceOf(music)}` : `${music.tracks.length} ${songsWord(music.tracks.length)}`}</small></span>
                <ChevronRight size={20} aria-hidden />
              </button>
            )}
            <div className="actions">
              {flying
                ? <button className="button primary" onClick={fly}>Stop the preview</button>
                : plan
                  ? <button className="button primary" disabled={!!busy} onClick={go}><Play size={20} fill="currentColor" aria-hidden />{!inside && music?.kind === 'youtube' ? `Get my trip playlist · ${many(count)}` : theirs ? `Start in ${serviceOf(music)} · ${many(count)}` : `Play ${many(count)} ${songsWord(count)}`}</button>
                  : music && unread(music)
                    ? <button className="button primary" disabled={!!busy} onClick={go}><Play size={20} fill="currentColor" aria-hidden />Start with {serviceOf(music)}</button>
                    : <button className="button primary" onClick={openMusic}>{connected ? 'Choose a playlist' : 'Paste a playlist'}</button>}
              <button className="button square" aria-label="Trip options" onClick={() => setSheet('options')}><SlidersHorizontal size={22} aria-hidden /></button>
            </div>
            {plan
              ? (
                <div className="trip-links">
                  <button className="text-button" onClick={() => setSheet('songs')}><ListMusic size={17} aria-hidden />{count === 1 ? 'See the song' : `All ${many(count)} songs`}</button>
                  <button className="text-button" onClick={() => setSheet('poster')}><ImageIcon size={17} aria-hidden />Poster</button>
                </div>
              )
              : !unread(music) && !connected && <button className="text-button centre" onClick={openMusic}>Use my own files instead</button>}
          </>
        )}

        {/* One place in the page through the whole trip: moved, the player would start its song again. */}
        {travelling && inside && playing.index >= 0 && filmed && <div className="screen" ref={setScreen} hidden={!nowSource || nowSource === 'file'} />}
        {arrived && music && <StayForIt song={songNow} music={music} left={songLeft} onStop={() => (inside ? player.stop() : command(spotify.control.pause))} />}
        {arrived && <button className="button primary" onClick={endTrip}>Done</button>}
        {stage === 'travel' && !arrived && route && (
          <>
            {waiting && (
              <section className="halt" aria-label="At a stop">
                <Flag size={19} aria-hidden />
                <p><b>{waiting.name}</b><span>{controls || inside ? 'Music waits' : 'Stopped'}, {stayName(waiting.stay)} planned</span></p>
                <button className="button primary" onClick={driveOn}>Drive on</button>
              </section>
            )}
            {music && (
              <NowPlaying
                music={music} song={songNow} service={`Playing in ${serviceOf(music)}`} colour={songColour(Math.max(0, current) + shift)} within={within}
                turnAt={turnShare !== null && turnShare > songStart && turnShare < songEnd ? (turnShare - songStart) / (songEnd - songStart) : null}
                playing={isPlaying} controls={controls}
              />
            )}
            <div className="drive-foot">
              <p>
                <strong>{duration(tripMs - elapsed)}</strong>
                <span>{distance(route.metres * (1 - done))}, {many(count - passed)} {songsWord(count - passed)}, {arrival(Date.now() + tripMs - elapsed + restMs)}</span>
              </p>
              {music && !controls && !notice && (unread(music)
                ? <button className="button" disabled={!!busy} onClick={() => void playFrom(0)}>Open {serviceOf(music)}</button>
                : plan && <button className="button" disabled={!!busy} onClick={() => void playFrom(Math.max(0, current))}>{!inside && (theirs || music.kind === 'youtube') ? `Open ${serviceOf(music)}` : 'Play'}</button>)}
              <button className="button end" onClick={endTrip}>End</button>
            </div>
            {note && <p className="trip-note">{note}</p>}
          </>
        )}

        {stage === 'travel' && !arrived && route?.halts && path && (
          <section className="group">
            <h2>Stops</h2>
            <ol className="halt-list">
              {halts.map((h, i) => (
                <li key={`${h.at}${i}`} data-done={i < reached || undefined}>
                  <i className="halt-mark" aria-hidden="true">{i + 1}</i>
                  <p><b>{h.name}</b><span>{i < reached ? 'Done' : `${distance(Math.max(0, route.halts![i] - done) * path.metres)}, ${stayName(h.stay).toLowerCase()}`}</span></p>
                  {i === reached && <button className="chip" disabled={looking} onClick={skipHalt}>Skip</button>}
                </li>
              ))}
            </ol>
          </section>
        )}

        {stage === 'travel' && route && to && !arrived && (
          <section className="group">
            <h2>Directions in</h2>
            <div className="apps">
              {mapLinks(mode, from && from.name !== HERE ? from.at : null, to.at, halts.slice(reached).map((h) => h.at)).map((m) => (
                <a key={m.name} className="button" href={m.url} target="_blank" rel="noreferrer">{m.name}</a>
              ))}
            </div>
          </section>
        )}

        {stage === 'travel' && plan && !arrived && (
          <section className="group">
            <h2>Up next</h2>
            <p className="hint">{arrivalNote(plan)}</p>
            <Road plan={plan} colours={colours} stops={stops} breaks={breaks} current={current} within={within} playing={playing.playing} traveller={traveller} />
          </section>
        )}
      </div>

      <Dialog open={sheet === 'songs' && planning} title={plan ? `${many(count)} ${songsWord(count)} to ${to?.name}` : 'On the way'} onClose={() => setSheet((s) => (s === 'songs' ? null : s))}>
        {plan ? (
          <>
            <p className="hint">{[arrivalNote(plan), plan.repeats && 'songs repeat, because your music is shorter than the trip', breaks.length > 0 && 'break time isn’t counted'].filter(Boolean).join('; ')}</p>
            {route?.stops && (
              <details className="countries">
                <summary>{countriesOn(route)} countries on the way</summary>
                <ol className="stops">
                  {route.stops.filter((s, i, all) => all.findIndex((x) => x.country === s.country) === i).map((s) => <li key={s.country}><span>{s.country}</span><b>song {many(cuts.filter((c) => c <= s.at).length + 1)}</b></li>)}
                </ol>
              </details>
            )}
            <Road plan={plan} colours={colours} stops={stops} breaks={breaks} current={-1} within={0} playing={false} traveller={traveller} />
          </>
        ) : (
          <ol className="stops">
            {stops?.map((s) => <li key={s.name}><span>{s.name}</span><b>{s.song} {songsWord(s.song)}</b></li>)}
            <li><span>{to?.name}</span><b>{count} {songsWord(count)}</b></li>
          </ol>
        )}
      </Dialog>

      <Dialog open={sheet === 'options' && planning} title="Trip options" onClose={() => setSheet((s) => (s === 'options' ? null : s))}>
        <div className="lines">
          <Line label="Music" hint={!music ? 'None yet, so songs are counted at 3½ minutes' : unread(music) ? `${music.name}, in ${serviceOf(music)}` : `${music.name}, ${music.tracks.length} ${songsWord(music.tracks.length)}`}>
            <button className="chip" onClick={openMusic}>{music ? 'Change' : 'Choose'}</button>
          </Line>
          {connected && (
            <div className="chips" role="group" aria-label="Kind of songs">
              {[...VIBES].sort((a, b) => Number(b.id === suggested) - Number(a.id === suggested)).map((v) => (
                <button key={v.id} className={v.id === suggested ? 'chip suits' : 'chip'} onClick={() => { setVibe(v.id); setSheet('music') }}>{v.label}{v.id === suggested && ' suits this trip'}</button>
              ))}
            </div>
          )}
          {genres.length > 1 && (
            <div className="chips" role="group" aria-label="Kind of songs">
              <button className="chip" aria-pressed={!genre} onClick={() => setGenre(null)}>Everything</button>
              {genres.map((g) => <button key={g} className="chip" aria-pressed={genre === g} onClick={() => setGenre(g)}>{g}</button>)}
            </div>
          )}
          {plan && !theirs && (
            <Line label="Song order" hint={fill === 'fit' ? 'Mixed so the last song ends as you arrive' : 'As in your playlist'}>
              {fill === 'fit' && <button className="chip" onClick={() => setSeed(seed + 1)}>Shuffle</button>}
              <button className="chip" onClick={() => setFill(fill === 'fit' ? 'order' : 'fit')}>{fill === 'fit' ? 'Keep order' : 'Fit the trip'}</button>
            </Line>
          )}
          <Line label="Extra time" hint={liveTraffic ? 'Traffic is already counted. Add time for stops' : mode === 'walk' ? 'For stops on the way' : 'For traffic, which isn’t counted'}>
            <button className="button square" aria-label="5 minutes less" disabled={!extraMin} onClick={() => setExtraMin(extraMin - 5)}><Minus size={22} aria-hidden /></button>
            <output>{extraMin} min</output>
            <button className="button square" aria-label="5 minutes more" disabled={extraMin >= 120} onClick={() => setExtraMin(extraMin + 5)}><Plus size={22} aria-hidden /></button>
          </Line>
          <label className="line">
            <span><b>Hyper road trip</b><small>Mix several playlists, with a break every 2 hours</small></span>
            <input type="checkbox" role="switch" checked={hyper} onChange={(e) => setHyper(e.target.checked)} />
          </label>
          {route && to && (
            <>
              <Line label="Open in">
                {mapLinks(mode, from && from.name !== HERE ? from.at : null, to.at, halts.map((h) => h.at)).map((m) => <a key={m.name} className="chip" href={m.url} target="_blank" rel="noreferrer">{m.name.replace(' Maps', '')}</a>)}
              </Line>
              <Line label="This trip">
                {!calm() && provider === 'ri' && <button className="chip" onClick={() => { setSheet(null); fly() }}>Preview flight</button>}
                {!routes?.live && <button className="chip" onClick={() => setSheet('poster')}>Poster</button>}
                {plan && connected && music?.kind === 'spotify' && <button className="chip" disabled={!!busy} onClick={() => { setSheet(null); void saveToSpotify() }}>Save to Spotify</button>}
                {plan && onYoutube && plan.songs.every((t) => sourceOf(t) === 'youtube') && <a className="chip" href={tripUrl(plan.songs)} target="_blank" rel="noreferrer">Songs in YouTube</a>}
                {!plan && <button className="chip" onClick={() => { setSheet(null); void go() }}>Go without music</button>}
              </Line>
              <Line label={`Save ${to.name} as`}>
                {(['Home', 'Work'] as const).map((name) => {
                  const isThis = saved[name]?.at.join() === to.at.join()
                  return <button key={name} className="chip" aria-pressed={isThis} onClick={() => setSaved({ ...saved, [name]: isThis ? undefined : to })}>{name}</button>
                })}
              </Line>
            </>
          )}
          <Line label="Maps and looks" hint={{ ri: 'Ri map', apple: 'Apple Maps', google: 'Google Maps', yandex: 'Yandex Maps' }[provider]}>
            <button className="chip" onClick={() => setSheet('settings')}>Change</button>
          </Line>
        </div>
      </Dialog>

      <MusicPicker
        open={sheet === 'music'} music={music} parts={parts} mix={hyper} vibe={vibe} onVibe={setVibe} connected={connected}
        onDisconnect={() => { setConnected(false); choose(parts.filter((p) => p.kind !== 'spotify')) }}
        onError={fail}
        onClose={() => setSheet((s) => (s === 'music' ? null : s))} onPick={setMusic} onAdd={addMusic}
        onRemove={(p) => choose(chosen.current.filter((x) => x !== p))}
      />
      <Settings
        open={sheet === 'settings'} onClose={() => setSheet((s) => (s === 'settings' ? null : s))}
        theme={theme} onTheme={setTheme} mapStyle={mapStyle} onMapStyle={setMapStyle} traveller={traveller} onTraveller={setTraveller}
        map={{
          provider: wanted, traffic: showTraffic, onTraffic: setShowTraffic, fault,
          onProvider: (p) => { setFault(''); setProvider(p) },
        }}
      />
      <PosterDialog
        open={sheet === 'poster'} onClose={() => setSheet((s) => (s === 'poster' ? null : s))} firstTheme={pickTheme(mapStyle, mapTheme.dark).id}
        trip={path && to && from ? { from: from.name === HERE ? 'here' : from.name, to: to.name, songs: count, meta, path, cuts, colours, list: plan?.songs ?? null } : null}
      />
    </main>
  )
}
