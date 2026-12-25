import { useEffect, useState } from 'react'
import { Share2 } from 'lucide-react'
import { Dialog } from './Dialog'
import { MAP_THEMES } from './mapThemes'
import { makePoster, sharePoster, type PosterTrip } from './poster'
import { MapStyles } from './Settings'

interface Props { open: boolean; onClose: () => void; trip: PosterTrip | null; firstTheme: string }

export function PosterDialog({ open, onClose, trip, firstTheme }: Props) {
  const [theme, setTheme] = useState(firstTheme)
  const [poster, setPoster] = useState<{ blob: Blob; url: string } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open || !trip) return
    let current = true
    let url = ''
    setPoster(null)
    setError('')
    makePoster(MAP_THEMES.find((t) => t.id === theme)!, trip).then(
      (blob) => {
        if (!current) return
        url = URL.createObjectURL(blob)
        setPoster({ blob, url })
      },
      (e) => current && setError((e as Error).message),
    )
    return () => {
      current = false
      URL.revokeObjectURL(url)
    }
  }, [open, theme])

  const title = trip ? `${trip.songs} songs to ${trip.to}` : ''
  return (
    <Dialog open={open} title="Trip poster" onClose={onClose}>
      <div className="poster" aria-busy={!poster && !error}>
        {poster && <img src={poster.url} alt={`Poster: ${title}`} />}
        {error && <p className="error" role="alert">{error}</p>}
        {!poster && !error && <p className="hint" role="status">Printing the map</p>}
      </div>
      <MapStyles value={theme} onPick={setTheme} />
      <button className="button primary" disabled={!poster} onClick={() => void sharePoster(poster!.blob, title).catch((e) => setError((e as Error).message))}>
        <Share2 size={18} aria-hidden />Save or share
      </button>
    </Dialog>
  )
}
