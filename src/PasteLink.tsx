import { useState } from 'react'
import { ArrowRight, Link2, LoaderCircle } from 'lucide-react'
import { readLink } from './links'
import type { Music } from './MusicPicker'
import * as youtube from './youtube'

interface Props { onMusic: (music: Music) => void; onChannel?: (lists: youtube.ChannelList[]) => void }

/** One box for a playlist from anywhere. Pasting is enough: nothing else to press. */
export function PasteLink({ onMusic, onChannel }: Props) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function read(link: string) {
    if (!link.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      const whose = youtube.canRead && onChannel ? youtube.channelOf(link) : null
      if (whose) onChannel!(await youtube.channelPlaylists(whose))
      else onMusic(await readLink(link))
      setText('')
    } catch (e) {
      setError(e instanceof TypeError ? 'You seem to be offline' : (e as Error).message)
    }
    setBusy(false)
  }

  return (
    <form className="paste" onSubmit={(e) => { e.preventDefault(); void read(text) }}>
      <div>
        <Link2 size={18} aria-hidden />
        <input
          type="text" inputMode="url" value={text} aria-label={onChannel ? 'Playlist link or YouTube channel' : 'Playlist link'}
          placeholder="Paste any playlist link" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          onChange={(e) => { setText(e.target.value); setError('') }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text')
            if (!/https:\/\/|spotify:/.test(pasted)) return
            e.preventDefault()
            setText(pasted.trim())
            void read(pasted)
          }}
        />
        <button aria-label="Use this playlist" disabled={busy || !text.trim()}>{busy ? <LoaderCircle className="spin" size={18} aria-hidden /> : <ArrowRight size={18} aria-hidden />}</button>
      </div>
      {error ? <p className="error" role="alert">{error}</p> : <p className="hint" role="status">{busy ? 'Reading the playlist' : 'Spotify, YouTube, SoundCloud, Apple Music, Deezer and more'}</p>}
    </form>
  )
}
