import { useState } from 'react'
import { ArrowRight, Link2, LoaderCircle } from 'lucide-react'
import { namedSongs, songLinks, songNames, spotifySongs } from './lengths'
import { playlistLinks, readLink, serviceOf, unread } from './links'
import type { Music } from './MusicPicker'
import { songsWord } from './words'
import * as youtube from './youtube'

interface Props {
  /** What is chosen now. */
  music: Music | null
  /** Says what became of it, when that isn't plain to see. */
  onMusic: (music: Music) => string
  /** After everything pasted was read. */
  onRead?: (playlists: number) => void
  onChannel?: (lists: youtube.ChannelList[]) => void
}

/** One box for playlists from anywhere, and for the songs of one that keeps them to itself. Pasting is enough. */
export function PasteLink({ music, onMusic, onRead, onChannel }: Props) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  /** The songs of the playlist chosen now, copied from its own app. */
  async function fillIn(ids: string[], names: ReturnType<typeof songNames>) {
    const spotify = ids.length > 0
    const open = music && (unread(music) || music.tracks[0].id.startsWith('name:') || (music.kind === 'spotify' && music.url))
    if (!open || (spotify && music.kind !== 'spotify')) {
      throw new Error(`Paste the playlist’s own link first, then its songs, so it is clear what to open${spotify ? ' in Spotify' : ''}`)
    }
    const total = ids.length || names.length
    setBusy(`Looking up ${total} ${songsWord(total)}`)
    const { tracks, guessed } = spotify ? await spotifySongs(ids) : await namedSongs(names)
    onMusic({ ...music, tracks: tracks.map((t) => ({ ...t, image: t.image ?? music.image })) })
    const known = total - guessed
    setNote(guessed ? `Found the length of ${known} ${songsWord(known)}. ${guessed === 1 ? 'One other counts as 3½ minutes' : `The other ${guessed} count as 3½ minutes each`}` : `Every song in “${music.name}” now has its real length`)
  }

  async function read(pasted: string) {
    if (!pasted.trim() || busy) return
    setBusy('Reading the playlist')
    setError('')
    setNote('')
    try {
      const whose = youtube.canRead && onChannel ? youtube.channelOf(pasted) : null
      const links = playlistLinks(pasted)
      const ids = songLinks(pasted)
      const names = songNames(pasted)
      if (whose) onChannel!(await youtube.channelPlaylists(whose))
      else if (!links.length && (ids.length || names.length)) await fillIn(ids, names)
      else {
        for (const [i, link] of (links.length ? links : [pasted]).entries()) {
          if (links.length > 1) setBusy(`Reading playlist ${i + 1} of ${links.length}`)
          setNote(onMusic(await readLink(link)))
        }
        onRead?.(links.length)
      }
      setText('')
    } catch (e) {
      setError(e instanceof TypeError ? 'You seem to be offline' : (e as Error).message)
    }
    setBusy('')
  }

  const hint = music && unread(music) ? `Counted at 3½ minutes a song, because ${serviceOf(music)} keeps the lengths to itself` : 'Spotify, YouTube, SoundCloud, Apple Music, Deezer and more'
  return (
    <form className="paste" onSubmit={(e) => { e.preventDefault(); void read(text) }}>
      <div>
        <Link2 size={18} aria-hidden />
        <input
          type="text" inputMode="url" value={text} aria-label={onChannel ? 'Playlist link or YouTube channel' : 'Playlist link'}
          placeholder={music ? 'Add another playlist link' : 'Paste any playlist link'} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          onChange={(e) => { setText(e.target.value); setError('') }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text')
            const list = songLinks(pasted).length > 1 || songNames(pasted).length > 0
            if (!list && !/https:\/\/|spotify:/.test(pasted)) return
            e.preventDefault()
            // A long list has no place in one line. If it can't be used, the box says why.
            setText(list ? '' : pasted.trim())
            void read(pasted)
          }}
        />
        <button aria-label="Use this playlist" disabled={!!busy || !text.trim()}>{busy ? <LoaderCircle className="spin" size={18} aria-hidden /> : <ArrowRight size={18} aria-hidden />}</button>
      </div>
      {error ? <p className="error" role="alert">{error}</p> : <p className="hint" role="status">{busy || note || hint}</p>}
    </form>
  )
}
