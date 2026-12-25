import { useEffect, useRef, useState } from 'react'
import type { Track } from './engine'
import { addFiles, clearFiles, listFiles } from './library'
import * as spotify from './spotify'

export interface Music { kind: 'spotify' | 'files'; name: string; tracks: Track[] }

interface Props {
  open: boolean
  connected: boolean
  onDisconnect: () => void
  onClose: () => void
  onPick: (music: Music | null) => void
}

export function MusicPicker({ open, connected, onDisconnect, onClose, onPick }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [playlists, setPlaylists] = useState<spotify.Playlist[] | null>(null)
  const [files, setFiles] = useState<Track[]>([])
  const [clientId, setClientId] = useState(spotify.getClientId)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open])

  async function attempt(label: string, work: () => Promise<void>) {
    setBusy(label)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e instanceof TypeError ? 'You seem to be offline.' : (e as Error).message)
      if (connected && !spotify.isConnected()) onDisconnect()
    }
    setBusy('')
  }

  useEffect(() => {
    if (!open) return
    void attempt('', async () => setFiles(await listFiles()))
  }, [open])

  useEffect(() => {
    if (!connected) return setPlaylists(null)
    if (open && !playlists) void attempt('Loading your playlists…', async () => setPlaylists(await spotify.listPlaylists()))
  }, [open, connected])

  const choosePlaylist = (p: spotify.Playlist) =>
    attempt(`Loading “${p.name}”…`, async () => {
      const tracks = await spotify.loadTracks(p.id)
      if (!tracks.length) throw new Error(`“${p.name}” has no songs that can be played.`)
      onPick({ kind: 'spotify', name: p.name, tracks })
      onClose()
    })

  const chooseFiles = (list: File[]) =>
    attempt(`Adding ${list.length} ${list.length === 1 ? 'song' : 'songs'}…`, async () => {
      const failed = await addFiles(list)
      const all = await listFiles()
      setFiles(all)
      if (all.length) onPick({ kind: 'files', name: 'My files', tracks: all })
      if (failed.length) throw new Error(`Could not read ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? ` and ${failed.length - 3} more` : ''}.`)
      onClose()
    })

  return (
    <dialog ref={dialog} className="picker" aria-labelledby="picker-title" onClose={onClose}>
      <header>
        <h2 id="picker-title">Choose your music</h2>
        <button className="plain" onClick={onClose}>Close</button>
      </header>
      {busy && <p className="hint" role="status">{busy}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <section>
        <h3>Songs on this device</h3>
        {files.length > 0 && (
          <button className="row" disabled={!!busy} onClick={() => { onPick({ kind: 'files', name: 'My files', tracks: files }); onClose() }}>
            <b>My files</b><span>{files.length} {files.length === 1 ? 'song' : 'songs'}</span>
          </button>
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
          <button disabled={!!busy} onClick={() => fileInput.current!.click()}>Add audio files</button>
          {files.length > 0 && (
            <button className="plain" disabled={!!busy} onClick={() => attempt('', async () => { await clearFiles(); setFiles([]); onPick(null) })}>
              Remove all files
            </button>
          )}
        </div>
      </section>

      <section>
        <h3>Spotify</h3>
        {connected ? (
          <>
            {playlists?.map((p) => (
              <button key={p.id} className="row" disabled={!!busy} onClick={() => choosePlaylist(p)}>
                <b>{p.name}</b>{p.count !== null && <span>{p.count} songs</span>}
              </button>
            ))}
            <button className="plain" onClick={() => { spotify.disconnect(); onDisconnect() }}>Disconnect Spotify</button>
          </>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); spotify.setClientId(clientId); void attempt('Opening Spotify…', spotify.connect) }}>
            <label htmlFor="client-id">Spotify Client ID</label>
            <input id="client-id" value={clientId} onChange={(e) => setClientId(e.target.value)} required pattern="\s*[0-9a-fA-F]{32}\s*" title="32 letters and numbers from the Spotify dashboard" autoComplete="off" spellCheck={false} />
            <p className="hint">
              Create an app at <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">developer.spotify.com/dashboard</a>,
              add this redirect URI, and paste its Client ID here: <code>{spotify.redirectUri}</code>
            </p>
            <button disabled={!!busy}>Connect Spotify</button>
          </form>
        )}
      </section>
    </dialog>
  )
}
