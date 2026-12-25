import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { LngLatBounds, Map as MapLibre } from 'maplibre-gl'
import { atlas } from './atlas'
import { blend } from './colour'
import { clock } from './engine'
import type { LngLat, Path } from './geo'
import { addTripLayers, drawBands } from './map/ri'
import type { MapTheme } from './mapThemes'
import { bandsOf } from './TripMap'

/** Two by three, as posters are printed. */
const [WIDTH, HEIGHT] = [1200, 1800]
const FONT = "'Geist Variable', -apple-system, system-ui, sans-serif"
const EDGE = 84

export interface PosterSong { title: string; artist: string; ms: number; image?: string }
export interface PosterTrip {
  from: string
  to: string
  songs: number
  meta: string
  path: Path
  cuts: number[]
  colours: string[]
  /** What will play, in order. Null until there is music. */
  list: PosterSong[] | null
}

/** The map part, with the way there on it. */
function photograph(theme: MapTheme, trip: PosterTrip, height: number): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const box = document.createElement('div')
    box.className = 'darkroom'
    box.style.cssText = `width:${WIDTH / 2}px;height:${height / 2}px`
    document.body.append(box)
    const map = new MapLibre({
      container: box, style: atlas(theme, false), interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: 2,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    })
    const finish = (failed: boolean) => {
      clearTimeout(timer)
      if (failed) reject(new Error('The map took too long to draw. Check your connection and try again.'))
      else {
        const copy = document.createElement('canvas')
        copy.width = WIDTH
        copy.height = HEIGHT
        const g = copy.getContext('2d')!
        g.fillStyle = theme.bg
        g.fillRect(0, 0, WIDTH, HEIGHT)
        g.drawImage(map.getCanvas(), 0, 0, WIDTH, height)
        for (const [at, r] of [[trip.path.at(0), 11], [trip.path.at(1), 15]] as const) {
          const p = map.project(at)
          for (const [size, colour] of [[r + 7, theme.bg], [r, theme.text]] as const) {
            g.fillStyle = colour
            g.beginPath()
            g.arc(p.x * 2, p.y * 2, size, 0, 7)
            g.fill()
          }
        }
        resolve(copy)
      }
      map.remove()
      box.remove()
    }
    const timer = setTimeout(() => finish(true), 20_000)
    map.on('error', () => {})
    map.once('style.load', () => {
      addTripLayers(map, theme)
      drawBands(map, bandsOf(trip.path, trip.cuts, trip.colours))
      const points = trip.path.slice(0, 1)
      map.fitBounds(points.reduce((b, p) => b.extend(p), new LngLatBounds(points[0], points[0])), {
        animate: false, maxZoom: 15, padding: { top: 70, left: 70, right: 70, bottom: 110 },
      })
      map.once('idle', () => finish(false))
    })
  })
}

/** A cover for the canvas. Some services don't let their pictures be drawn, and then the song keeps its colour. */
const cover = (src?: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    if (!src) return resolve(null)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    setTimeout(() => resolve(null), 6000)
    img.src = src
  })

/** Shortens `text` until it fits. */
function clip(g: CanvasRenderingContext2D, text: string, width: number): string {
  if (g.measureText(text).width <= width) return text
  while (text.length > 1 && g.measureText(`${text}…`).width > width) text = text.slice(0, -1)
  return `${text.trimEnd()}…`
}

const compass = ([lng, lat]: LngLat) => `${Math.abs(lat).toFixed(3)}° ${lat < 0 ? 'S' : 'N'}  ${Math.abs(lng).toFixed(3)}° ${lng < 0 ? 'W' : 'E'}`

/** How the songs are set: large with covers for a short trip, down to three fine columns for a night on the road. */
export function sleeve(songs: number): { columns: number; rows: number; row: number; size: number; covers: boolean } {
  if (songs <= 7) return { columns: 1, rows: 7, row: 66, size: 25, covers: true }
  if (songs <= 24) return { columns: 2, rows: 12, row: 42, size: 19, covers: true }
  return { columns: 3, rows: 17, row: 27.5, size: 15.5, covers: false }
}

/** A print of the trip, after the maptoposter posters: the way there on top, and under it the music that plays on it. */
export async function makePoster(theme: MapTheme, trip: PosterTrip): Promise<Blob> {
  const list = trip.list ?? []
  const set = sleeve(list.length)
  const room = set.columns * set.rows
  const shown = list.slice(0, list.length > room ? room - 1 : room)
  const rows = Math.min(set.rows, Math.ceil((shown.length + (list.length > shown.length ? 1 : 0)) / set.columns))
  // The map takes whatever the songs leave.
  const mapHeight = Math.round(HEIGHT - 290 - (rows ? rows * set.row + 24 : 0))
  const [canvas, covers] = await Promise.all([
    photograph(theme, trip, mapHeight),
    Promise.all(shown.map((s) => (set.covers ? cover(s.image) : null))),
    document.fonts.load(`600 40px ${FONT}`),
  ])
  const g = canvas.getContext('2d')!
  const soft = blend(theme.text, theme.bg, 0.38)

  const fade = g.createLinearGradient(0, mapHeight - 300, 0, mapHeight - 20)
  fade.addColorStop(0, `${theme.bg}00`)
  fade.addColorStop(1, theme.bg)
  g.fillStyle = fade
  g.fillRect(0, mapHeight - 300, WIDTH, 301)

  // From where, to where
  g.textBaseline = 'alphabetic'
  g.textAlign = 'center'
  g.fillStyle = theme.text
  const spaced = (s: string) => [...s.toUpperCase()].join('\u200a\u2009')
  const title = `${spaced(trip.from)}   –   ${spaced(trip.to)}`
  let size = 74
  do g.font = `650 ${size}px ${FONT}`
  while (g.measureText(title).width > WIDTH - 2 * EDGE && (size -= 2) > 26)
  g.fillText(clip(g, title, WIDTH - 2 * EDGE), WIDTH / 2, mapHeight + 14)
  g.fillRect(WIDTH / 2 - 150, mapHeight + 46, 300, 2)
  g.font = `500 28px ${FONT}`
  g.fillText(`${trip.songs} ${trip.songs === 1 ? 'song' : 'songs'},  ${trip.meta}`, WIDTH / 2, mapHeight + 96)
  g.fillStyle = soft
  g.font = `400 19px ${FONT}`
  g.fillText(`${compass(trip.path.at(0))}   –   ${compass(trip.path.at(1))}`, WIDTH / 2, mapHeight + 131)

  // The music
  const top = mapHeight + 184
  const gap = 38
  const width = (WIDTH - 2 * EDGE - gap * (set.columns - 1)) / set.columns
  shown.forEach((song, i) => {
    const x = EDGE + Math.floor(i / rows) * (width + gap)
    const y = top + (i % rows) * set.row
    const colour = trip.colours[i] ?? theme.text
    let left = x
    if (set.covers) {
      const side = set.row - 12
      g.save()
      g.beginPath()
      g.roundRect(x, y, side, side, side * 0.2)
      g.fillStyle = colour
      g.fill()
      g.clip()
      const img = covers[i]
      if (img) {
        const s = Math.min(img.width, img.height) || 1
        g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, x, y, side, side)
      }
      g.restore()
      left += side + 14
    }
    const line = y + (set.covers ? (set.row - 12) / 2 + set.size * 0.36 : set.size)
    g.textAlign = 'right'
    g.font = `400 ${set.size * 0.86}px ${FONT}`
    g.fillStyle = soft
    const length = clock(song.ms)
    g.fillText(length, x + width, line)
    const right = x + width - g.measureText(length).width - 14
    g.textAlign = 'left'
    g.font = `600 ${set.size}px ${FONT}`
    g.fillStyle = theme.dark ? blend(colour, '#ffffff', 0.35) : colour
    g.fillText(String(i + 1), left, line)
    left += g.measureText('0'.repeat(String(shown.length).length)).width + set.size * 0.55
    g.fillStyle = theme.text
    g.font = `550 ${set.size}px ${FONT}`
    const name = clip(g, song.title, right - left)
    g.fillText(name, left, line)
    left += g.measureText(name).width + set.size * 0.6
    if (set.columns < 3 && right - left > 60) {
      g.font = `400 ${set.size * 0.9}px ${FONT}`
      g.fillStyle = soft
      g.fillText(clip(g, song.artist, right - left), left, line)
    }
  })
  if (list.length > shown.length) {
    g.textAlign = 'left'
    g.font = `600 ${set.size}px ${FONT}`
    g.fillStyle = soft
    g.fillText(`and ${list.length - shown.length} more`, EDGE + (set.columns - 1) * (width + gap), top + (rows - 1) * set.row + set.size)
  }

  g.fillStyle = soft
  g.font = `400 17px ${FONT}`
  g.textAlign = 'left'
  g.fillText('Map data © OpenStreetMap contributors', EDGE, HEIGHT - 44)
  g.textAlign = 'right'
  g.fillText('Ri Maps', WIDTH - EDGE, HEIGHT - 44)

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The poster could not be saved.'))), 'image/png'),
  )
}

/** Opens the phone's share sheet, or downloads the picture on a computer. */
export async function sharePoster(blob: Blob, title: string) {
  const name = `${title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}.png`
  if (Capacitor.isNativePlatform()) {
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve((reader.result as string).split(',')[1])
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
    const { uri } = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache })
    await Share.share({ title, files: [uri] }).catch(() => {}) // closing the share sheet is not an error
    return
  }
  const file = new File([blob], name, { type: 'image/png' })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ title, files: [file] }).catch(() => {})
    return
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
