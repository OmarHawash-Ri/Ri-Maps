import { useEffect, useRef, useState } from 'react'
import { Check, FolderPlus, Heart, ListMusic, Music2, RefreshCw, SquarePlay, X } from 'lucide-react'
import { Dialog } from './Dialog'
import type { Track } from './engine'
import { VIBES, type VibeId } from './kinds'
import { addFiles, clearFiles, listFiles } from './library'
import { formatDuration, songsWord, totalDuration } from './words'
import * as spotify from './spotify'
import { ago, syncNow, useSynced } from './synced'
import { readLink, serviceOf, unread } from './links'
import { PasteLink } from './PasteLink'
import { Cover } from './Trip'
import * as wolfSpotify from './wolfSpotify'
import * as youtube from './youtube'

export interface Music {
  /** `link`: another service. `mix`: playlists from several places. */
  kind: 'spotify' | 'files' | 'youtube' | 'link' | 'mix'
  /** Whose it is, for a `link`. */
  service?: string
  name: string
  /** Empty when the songs can't be read: YouTube, or someone else's playlist on Spotify. */
  tracks: Track[]
  /** Where to open such a playlist, and what to ask Spotify to play. */
  url?: string
  uri?: string
  image?: string
}

interface Props {
  open: boolean
  music: Music | null
  /** The playlists it is made of. */
  parts: Music[]
  /** On road trips, picking a Spotify playlist adds it to the others. */
  mix: boolean
  vibe: VibeId | null
  onVibe: (vibe: VibeId | null) => void
  connected: boolean
  onDisconnect: () => void
  onClose: () => void
  onPick: (music: Music | null) => void
  /** Puts it with the others, and says what became of it. Throws when they can't play together. */
  onAdd: (music: Music) => string
  onRemove: (part: Music) => void
  onError: (error: unknown) => void
}

export function MusicPicker({ open, music, parts, mix, vibe, onVibe, connected, onDisconnect, onClose, onPick, onAdd, onRemove, onError }: Props) {
  const fileInput = useRef<HTMLInputElement>(null)
  const { library, progress, missed } = useSynced(connected, onError)
  const [matches, setMatches] = useState<spotify.Playlist[] | null>(null)
  const [files, setFiles] = useState<Track[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  async function attempt(label: string, work: () => Promise<void>) {
    setBusy(label)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e instanceof TypeError ? 'You seem to be offline' : (e as Error).message)
      if (connected && !spotify.isConnected()) onDisconnect()
    }
    setBusy('')
  }

  useEffect(() => {
    if (!open) return
    void attempt('', async () => setFiles(await listFiles()))
  }, [open])

  useEffect(() => {
    setMatches(null)
    const mood = VIBES.find((v) => v.id === vibe)
    if (!open || !connected || !mood) return
    let current = true
    void attempt(`Finding ${mood.label.toLowerCase()} playlists`, async () => {
      const found = await spotify.searchPlaylists(mood.search)
      if (current) setMatches(found)
    })
    return () => {
      current = false
    }
  }, [open, connected, vibe])

  const mixing = mix && music?.kind === 'spotify' && !unread(music)

  const choosePlaylist = (p: spotify.Playlist) =>
    attempt(`Loading “${p.name}”`, async () => {
      const kept = library?.lists.find((l) => l.id === p.id)
      let tracks: Track[] | undefined = kept?.tracks
      let image = p.image
      if (p.theirs && !tracks?.length) {
        try {
          const loaded = await wolfSpotify.fetchPlaylist(p.id)
          tracks = loaded.tracks
          image = image ?? loaded.image
        } catch {
          tracks = []
        }
        if (!tracks.length) {
          onPick({ kind: 'spotify', name: p.name, tracks: [], uri: `spotify:playlist:${p.id}`, url: `https://open.spotify.com/playlist/${p.id}`, image })
          return onClose()
        }
      }
      const resolved = tracks ?? (await spotify.loadTracks(p.id))
      if (!resolved.length) throw new Error(`“${p.name}” has no songs that can be played`)
      const picked: Music = { kind: 'spotify', name: p.name, tracks: resolved, uri: `spotify:playlist:${p.id}`, url: `https://open.spotify.com/playlist/${p.id}`, image }
      if (mixing) onAdd(picked)
      else onPick(picked)
      onClose()
    })

  const refreshPlaylist = (p: Music) => {
    if (!p.url) return
    return attempt(`Refreshing “${p.name}”`, async () => {
      const fresh = await readLink(p.url!)
      onAdd(fresh)
    })
  }


  const [channel, setChannel] = useState<youtube.ChannelList[] | null>(null)

  /** Doesn't close: from a channel, several may be wanted. */
  async function useYoutube(url: string, name: string, image?: string) {
    const tracks = await youtube.playlistTracks(youtube.listIdOf(url))
    if (!tracks.length) throw new Error(`“${name}” has no songs that can be played`)
    onAdd({ kind: 'youtube', name, tracks, url, image: image ?? tracks[0].image })
  }

  const chooseFiles = (list: File[]) =>
    attempt(`Adding ${list.length} ${songsWord(list.length)}`, async () => {
      const failed = await addFiles(list)
      const all = await listFiles()
      setFiles(all)
      if (all.length) onAdd({ kind: 'files', name: 'My files', tracks: all })
      if (failed.length) throw new Error(`Could not read ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? ` and ${failed.length - 3} more` : ''}`)
    })

  const row = (p: spotify.Playlist) => {
    const chosen = parts.some((m) => m.kind === 'spotify' && m.name === p.name)
    return (
      <button key={p.id} aria-pressed={chosen} disabled={!!busy} onClick={() => void choosePlaylist(p)}>
        <span className={p.id === 'liked' ? 'art art--liked' : 'art'}>
          {p.image ? <img src={p.image} alt="" loading="lazy" /> : p.id === 'liked' ? <Heart size={20} fill="currentColor" aria-hidden /> : <ListMusic size={20} aria-hidden />}
        </span>
        <span className="what"><b>{p.name}</b>{p.theirs ? <small>Someone else’s, plays in Spotify</small> : p.count !== null && <small>{p.count} {songsWord(p.count)}</small>}</span>
        {chosen && <Check size={20} aria-hidden />}
      </button>
    )
  }
  const own = parts.some((p) => p.kind === 'files')
  const shown = vibe ? matches : library?.lists
  const total = library?.lists.reduce((n, l) => n + l.tracks.length, 0) ?? 0

  return (
    <Dialog open={open} title="Your music" onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}

      {music && (
        <section className="group">
          <h3>{parts.length > 1 ? `${music.tracks.length} songs together` : 'Chosen'}</h3>
          <ul className="mix">
            {parts.map((p) => (
              <li key={`${p.kind} ${p.url ?? p.name}`}>
                <Cover image={p.image} kind={p.kind} />
                <p><b>{p.name}</b><small>{unread(p) ? `Plays in ${serviceOf(p)} when you start` : `${serviceOf(p)}, ${p.tracks.length} ${songsWord(p.tracks.length)} · ${formatDuration(totalDuration(p.tracks))}`}</small></p>
                {p.url && <button className="icon-button" aria-label={`Refresh “${p.name}”`} disabled={!!busy} onClick={() => void refreshPlaylist(p)}><RefreshCw size={16} aria-hidden /></button>}
                <button className="icon-button" aria-label={`Remove “${p.name}”`} onClick={() => onRemove(p)}><X size={17} aria-hidden /></button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="group">
        <h3>{music ? 'Add another playlist' : 'Paste a playlist link'}</h3>
        <PasteLink music={music} onChannel={setChannel} onMusic={onAdd} onRead={(n) => { if (!parts.length && n === 1) onClose() }} />
        {!!channel?.length && (
          <div className="list">
            {channel.map((p) => (
              <button key={p.id} disabled={!!busy} onClick={() => void attempt(`Loading “${p.name}”`, () => useYoutube(`https://www.youtube.com/playlist?list=${p.id}`, p.name, p.image))}>
                <span className="art">{p.image ? <img src={p.image} alt="" loading="lazy" /> : <SquarePlay size={20} aria-hidden />}</span>
                <span className="what"><b>{p.name}</b><small>{p.count} {songsWord(p.count)}</small></span>
                {parts.some((m) => m.url?.endsWith(`list=${p.id}`)) && <Check size={20} aria-hidden />}
              </button>
            ))}
          </div>
        )}
        {channel?.length === 0 && <p className="hint">That channel has no public playlists</p>}
        {music && unread(music)
          ? <p className="hint"><b>For the real lengths:</b> {serviceOf(music) === 'Spotify' ? 'open the playlist in Spotify on a computer, select all its songs, copy them, and paste them here.' : 'paste the song names here, one on each line, like “Rihanna - Diamonds”.'}</p>
          : <p className="hint">Songs from Spotify, YouTube, SoundCloud, Deezer and Apple Music albums are counted to the second. For other services, paste the link first, then the songs.</p>}
      </section>

      {connected && <section className="group">
        <h3>Spotify</h3>
          <>
            <div className="sync">
              <p role="status">
                <b>{progress || (library ? `${total} ${songsWord(total)} synced` : 'Not synced yet')}</b>
                {!progress && library && <small>{missed ? `${missed} playlists are left for next time` : `Last synced ${ago(library.at)}`}</small>}
              </p>
              <button className="chip" disabled={!!progress} onClick={() => void syncNow(onError)}><RefreshCw size={16} aria-hidden />Sync</button>
            </div>
            {mixing && (
              <p className="hint">
                Playlists you pick are added to “{music.name}”. <button className="text-button" onClick={() => onPick(null)}>Start over</button>
              </p>
            )}
            <div className="chips chips--scroll" role="group" aria-label="Kind of songs">
              <button aria-pressed={!vibe} onClick={() => onVibe(null)}>My playlists</button>
              {VIBES.map((v) => <button key={v.id} aria-pressed={vibe === v.id} onClick={() => onVibe(v.id)}>{v.label}</button>)}
            </div>
            {!shown && (busy || progress) && <div className="list list--waiting" aria-hidden="true"><i /><i /><i /></div>}
            {vibe && matches?.length === 0 && <p className="hint">No playlists found for this mood</p>}
            {!!shown?.length && <div className="list">{shown.map(row)}</div>}
            <button className="text-button" onClick={() => { spotify.disconnect(); void spotify.forget(); onDisconnect() }}>Disconnect Spotify</button>
          </>
      </section>}

      <section className="group">
        <h3>Songs on this device</h3>
        {files.length > 0 && (
          <div className="list">
            <button disabled={!!busy} aria-pressed={own} onClick={() => void attempt('', async () => { onAdd({ kind: 'files', name: 'My files', tracks: files }) })}>
              <span className="art"><Music2 size={20} aria-hidden /></span>
              <span className="what"><b>My files</b><small>{files.length} {songsWord(files.length)}</small></span>
              {own && <Check size={20} aria-hidden />}
            </button>
          </div>
        )}
        <input
          ref={fileInput} type="file" accept="audio/*" multiple hidden
          onChange={(e) => {
            const list = [...(e.target.files ?? [])]
            e.target.value = ''
            if (list.length) void chooseFiles(list)
          }}
        />
        <div className="actions">
          <button className="button" disabled={!!busy} onClick={() => fileInput.current!.click()}><FolderPlus size={18} aria-hidden />Add audio files</button>
          {files.length > 0 && (
            <button className="text-button" disabled={!!busy} onClick={() => attempt('', async () => { await clearFiles(); setFiles([]); parts.filter((p) => p.kind === 'files').forEach(onRemove) })}>
              Remove all files
            </button>
          )}
        </div>
      </section>

      <p className="hint" role="status">{busy}</p>
    </Dialog>
  )
}
