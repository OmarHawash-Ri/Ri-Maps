import { useEffect, useRef, useState } from 'react'
import { Check, FolderPlus, Heart, ListMusic, Music2, RefreshCw, SquarePlay } from 'lucide-react'
import { Dialog } from './Dialog'
import { mixTracks, type Track } from './engine'
import { VIBES, type VibeId } from './kinds'
import { addFiles, clearFiles, listFiles } from './library'
import { songsWord } from './words'
import * as spotify from './spotify'
import { ago, syncNow, useSynced } from './synced'
import { serviceOf, unread } from './links'
import { PasteLink } from './PasteLink'
import * as youtube from './youtube'

export interface Music {
  /** `link`: another service, which plays it in its own app or page. */
  kind: 'spotify' | 'files' | 'youtube' | 'link'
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
  /** Road trips can stack several playlists. */
  mix: boolean
  vibe: VibeId | null
  onVibe: (vibe: VibeId | null) => void
  connected: boolean
  onDisconnect: () => void
  onClose: () => void
  onPick: (music: Music | null) => void
  onError: (error: unknown) => void
}

export function MusicPicker({ open, music, mix, vibe, onVibe, connected, onDisconnect, onClose, onPick, onError }: Props) {
  const fileInput = useRef<HTMLInputElement>(null)
  const { library, progress, missed } = useSynced(connected, onError)
  const [matches, setMatches] = useState<spotify.Playlist[] | null>(null)
  const [files, setFiles] = useState<Track[]>([])
  const [clientId, setClientId] = useState(spotify.getClientId)
  const [setup, setSetup] = useState(false)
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
      if (p.theirs && !kept?.tracks.length) {
        onPick({ kind: 'spotify', name: p.name, tracks: [], uri: `spotify:playlist:${p.id}`, url: `https://open.spotify.com/playlist/${p.id}`, image: p.image })
        return onClose()
      }
      const tracks = kept?.tracks ?? (await spotify.loadTracks(p.id))
      if (!tracks.length) throw new Error(`“${p.name}” has no songs that can be played`)
      onPick(
        mixing
          ? { kind: 'spotify', name: `${music.name} + ${p.name}`, tracks: mixTracks(music.tracks, tracks) }
          : { kind: 'spotify', name: p.name, tracks, image: p.image },
      )
      onClose()
    })

  const [channel, setChannel] = useState<youtube.ChannelList[] | null>(null)

  async function useYoutube(url: string, name: string, image?: string) {
    const tracks = await youtube.playlistTracks(youtube.listIdOf(url))
    if (!tracks.length) throw new Error(`“${name}” has no songs that can be played`)
    onPick({ kind: 'youtube', name, tracks, url, image: image ?? tracks[0].image })
  }

  const chooseFiles = (list: File[]) =>
    attempt(`Adding ${list.length} ${songsWord(list.length)}`, async () => {
      const failed = await addFiles(list)
      const all = await listFiles()
      setFiles(all)
      if (all.length) onPick({ kind: 'files', name: 'My files', tracks: all })
      if (failed.length) throw new Error(`Could not read ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? ` and ${failed.length - 3} more` : ''}`)
      onClose()
    })

  function connect() {
    if (!spotify.getClientId() && !clientId.trim()) return setSetup(true)
    if (clientId.trim()) spotify.setClientId(clientId)
    void attempt('Opening Spotify', spotify.connect)
  }

  const row = (p: spotify.Playlist) => {
    const chosen = music?.kind === 'spotify' && music.name === p.name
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
  const shown = vibe ? matches : library?.lists
  const total = library?.lists.reduce((n, l) => n + l.tracks.length, 0) ?? 0

  return (
    <Dialog open={open} title="Your music" onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}

      <section className="group">
        <h3>Spotify</h3>
        {connected ? (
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
        ) : spotify.available ? (
          <>
            <button className="button spotify-button" disabled={!!busy} onClick={connect}><Music2 size={20} aria-hidden />Connect Spotify</button>
            <p className="hint">Sign in once. Your playlists and Liked Songs are synced, and you press Sync when you add new songs.</p>
            {/* Only a copy of the app built without a Spotify ID ever shows this. */}
            {setup && !import.meta.env.VITE_SPOTIFY_CLIENT_ID && (
              <form className="group" onSubmit={(e) => { e.preventDefault(); connect() }}>
                <p className="hint">
                  This copy of Ri Maps isn’t registered with Spotify yet. Its owner does that once at{' '}
                  <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">developer.spotify.com</a>, with the redirect address <code>{spotify.redirectUri}</code>, and enters the Client ID here.
                </p>
                <label className="field">
                  Client ID
                  <input value={clientId} onChange={(e) => setClientId(e.target.value)} required pattern="\s*[0-9a-fA-F]{32}\s*" title="32 letters and numbers from the Spotify dashboard" autoComplete="off" spellCheck={false} />
                </label>
                <button className="button primary" disabled={!!busy}>Continue</button>
              </form>
            )}
          </>
        ) : (
          <p className="hint">Spotify can’t sign in to a page opened from a file. Use the phone app or the website for Spotify.</p>
        )}
      </section>

      <section className="group">
        <h3>Paste a playlist link</h3>
        {music && unread(music) && !library?.lists.some((l) => l.name === music.name) && (
          <div className="list">
            <button aria-pressed="true" onClick={onClose}>
              <span className="art">{music.image ? <img src={music.image} alt="" /> : <SquarePlay size={20} aria-hidden />}</span>
              <span className="what"><b>{music.name}</b><small>Plays in {serviceOf(music)} when you start</small></span>
              <Check size={20} aria-hidden />
            </button>
          </div>
        )}
        <PasteLink onChannel={setChannel} onMusic={(m) => { onPick(m); onClose() }} />
        {!!channel?.length && (
          <div className="list">
            {channel.map((p) => (
              <button key={p.id} disabled={!!busy} onClick={() => void attempt(`Loading “${p.name}”`, async () => { await useYoutube(`https://www.youtube.com/playlist?list=${p.id}`, p.name, p.image); onClose() })}>
                <span className="art">{p.image ? <img src={p.image} alt="" loading="lazy" /> : <SquarePlay size={20} aria-hidden />}</span>
                <span className="what"><b>{p.name}</b><small>{p.count} {songsWord(p.count)}</small></span>
              </button>
            ))}
          </div>
        )}
        {channel?.length === 0 && <p className="hint">That channel has no public playlists</p>}
        <p className="hint">Songs from YouTube, SoundCloud, Deezer and Apple Music albums are counted exactly. Spotify and others don’t share song lengths, so those are counted at 3½ minutes a song.</p>
      </section>

      <section className="group">
        <h3>Songs on this device</h3>
        {files.length > 0 && (
          <div className="list">
            <button disabled={!!busy} aria-pressed={music?.kind === 'files'} onClick={() => { onPick({ kind: 'files', name: 'My files', tracks: files }); onClose() }}>
              <span className="art"><Music2 size={20} aria-hidden /></span>
              <span className="what"><b>My files</b><small>{files.length} {songsWord(files.length)}</small></span>
              {music?.kind === 'files' && <Check size={20} aria-hidden />}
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
            <button className="text-button" disabled={!!busy} onClick={() => attempt('', async () => { await clearFiles(); setFiles([]); if (music?.kind === 'files') onPick(null) })}>
              Remove all files
            </button>
          )}
        </div>
      </section>

      <p className="hint" role="status">{busy}</p>
    </Dialog>
  )
}
