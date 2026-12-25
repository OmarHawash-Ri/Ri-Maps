import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Music2 } from 'lucide-react'
import type { LngLat, Path } from './geo'
import { journey } from './journey'
import type { MapEngine } from './map/types'
import { placeBoxes, pointer, type Placed, type Point, type Rect } from './placeBoxes'

export interface SongBox {
  /** Counted from 1. */
  number: number
  title: string
  where: string
  /** Where on the road this song starts, 0 to 1. */
  at: number
  /** The middle of its stretch, where its cover belongs. */
  middle: number
  image?: string
  colour: string
  isBreak: boolean
}

interface Props {
  map: MapEngine
  path: Path
  boxes: SongBox[]
  /** Every place a song changes, including those without a box. */
  changes: number[]
  /** Parts of the screen that are taken, such as the sign. */
  keepClear: Rect[]
  onOpen: () => void
}

/** A box at each place the song changes, tied to the road by a pointer line. */
export function SongBoxes({ map, path, boxes, changes, keepClear, onOpen }: Props) {
  const layer = useRef<HTMLDivElement>(null)
  const [placed, setPlaced] = useState<(Placed | null)[]>([])
  const kept = useRef<(Point | null)[]>([])
  const points: LngLat[] = boxes.map((b) => path.at(b.middle))

  const arrange = () => {
    const root = layer.current
    if (!root) return
    root.classList.add('song-boxes--full') // measure every box at full size, including shrunken ones
    const sizes = [...root.querySelectorAll<HTMLElement>('.song-box')].map((el) => ({ w: el.offsetWidth, h: el.offsetHeight }))
    root.classList.remove('song-boxes--full')
    const on = (p: LngLat) => map.project(p) ?? { x: -999, y: -999 }
    const road = Array.from({ length: 121 }, (_, i) => on(path.at(i / 120)))
    const around = (p: Point): Rect => ({ x: p.x - 28, y: p.y - 28, w: 56, h: 56 })
    const page = { x: 10, y: 10, w: root.clientWidth - 20, h: root.clientHeight - 20 }
    const anchors = points.map(on)
    const next = placeBoxes(anchors, sizes, road, [...keepClear, around(road[0]), around(road[120])], page, kept.current, { w: 30, h: 30 })
    kept.current = next.map((box, i) => box && { x: box.x - anchors[i].x, y: box.y - anchors[i].y })
    setPlaced(next)
  }

  useLayoutEffect(() => {
    kept.current = []
    arrange()
  }, [map, path, boxes])
  useLayoutEffect(arrange, [keepClear])
  useEffect(() => {
    void document.fonts.ready.then(arrange) // text is wider or narrower once the font is in
  }, [])

  // While the map moves, boxes travel with their place on the road. When it stops, any that no longer fit find a new spot.
  useEffect(() => {
    const follow = () => {
      const root = layer.current
      if (!root) return
      const elements = root.querySelectorAll<HTMLElement>('.song-box')
      const lines = root.querySelectorAll<SVGPolylineElement>(':scope > svg > polyline')
      points.forEach((p, i) => {
        const offset = kept.current[i]
        if (!offset) return
        const from = map.project(p)
        if (!from) return
        const box = { x: from.x + offset.x, y: from.y + offset.y, w: elements[i].offsetWidth, h: elements[i].offsetHeight }
        elements[i].style.translate = `${box.x}px ${box.y}px`
        lines[i].setAttribute('points', pointer(from, box).map((q) => `${q.x},${q.y}`).join(' '))
      })
      root.querySelectorAll<SVGCircleElement>(':scope > svg > circle').forEach((dot, i) => {
        const at = map.project(path.at(changes[i]))
        if (!at) return
        dot.setAttribute('cx', String(at.x))
        dot.setAttribute('cy', String(at.y))
      })
    }
    // Boxes appear as the road reaches them, and step aside during the flyover.
    const reveal = () => {
      const { kind, at } = journey.get()
      const root = layer.current
      if (!root) return
      root.classList.toggle('song-boxes--away', kind === 'fly')
      const reached = kind === 'draw' ? at : 1
      root.querySelectorAll<HTMLElement>('[data-at]').forEach((el) => el.classList.toggle('ahead', Number(el.dataset.at) > reached))
    }
    follow()
    reveal()
    const stop = journey.subscribe(reveal)
    const offMove = map.on('move', follow)
    const offSettle = map.on('settle', arrange)
    return () => {
      stop()
      offMove()
      offSettle()
    }
  }, [map, path, boxes, changes, placed, keepClear])

  return (
    <div className="song-boxes" ref={layer}>
      <svg aria-hidden="true">
        {boxes.map((b, i) => <polyline key={b.number} data-at={b.at} points={placed[i]?.line.map((q) => `${q.x},${q.y}`).join(' ')} />)}
        {changes.map((at) => <circle key={at} data-at={at} r={changes.length > 24 ? 0 : 4.5} />)}
      </svg>
      <ol aria-label="Where each song starts">
        {boxes.map((b, i) => {
          const spot = placed[i]
          const style = { '--colour': b.colour, translate: spot ? `${spot.x}px ${spot.y}px` : undefined } as CSSProperties
          return (
            <li key={b.number}>
              <button className={`song-box${!spot ? ' song-box--none' : spot.small ? ' song-box--small' : ''}`} data-at={b.at} style={style} tabIndex={spot ? 0 : -1} aria-hidden={!spot || undefined} aria-label={`Song ${b.number}, ${b.title}, ${b.where}${b.isBreak ? ', after a break' : ''}`} onClick={onOpen}>
                {b.image ? <img src={b.image} alt="" draggable={false} /> : <Music2 size={18} aria-hidden />}
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
