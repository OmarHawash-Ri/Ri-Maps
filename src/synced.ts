import { useEffect, useSyncExternalStore } from 'react'
import * as spotify from './spotify'

/** The traveller's Spotify music as last synced, shared by the home screen and the music sheet. */
interface State { library: spotify.Library | null; progress: string; missed: number }
const empty: State = { library: null, progress: '', missed: 0 }
let state = empty
let running: Promise<void> | null = null
const listeners = new Set<() => void>()

function set(next: Partial<State>) {
  state = { ...state, ...next }
  listeners.forEach((fn) => fn())
}

export function syncNow(onError: (error: unknown) => void): Promise<void> {
  running ??= (async () => {
    set({ progress: 'Reading your playlists', missed: 0 })
    try {
      const { missed, ...library } = await spotify.sync((done, total) => set({ progress: `Syncing ${done + 1} of ${total}` }))
      set({ library, missed })
    } catch (e) {
      onError(e)
    }
    set({ progress: '' })
  })().finally(() => {
    running = null
  })
  return running
}

/** The first connection syncs by itself; after that only the Sync button asks Spotify again. */
export function useSynced(connected: boolean, onError: (error: unknown) => void): State {
  useEffect(() => {
    if (!connected) return set(empty)
    if (!state.library && !running) void spotify.synced().then((kept) => (kept ? set({ library: kept }) : syncNow(onError)))
  }, [connected])
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
    () => state,
  )
}

export function ago(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`
  const days = Math.floor(minutes / (24 * 60))
  return days === 1 ? 'yesterday' : `${days} days ago`
}
