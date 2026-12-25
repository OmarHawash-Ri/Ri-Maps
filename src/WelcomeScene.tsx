import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { songColour } from './colour'
import { calm } from './journey'
import { songsWord } from './words'

/** The little town of the welcome screens: 390 by 430, with one trip of four songs through it. */
const ROAD = 'M66 372L150 334Q161 328 157 316L138 254Q134 241 146 236L262 192Q274 187 270 175L250 112Q247 99 259 95L326 72'
const STREETS = [
  'M-20 300L410 128', 'M-20 398L150 334L300 452', 'M40 -20L138 254L190 450', 'M250 112L196 -20', 'M270 175L320 330L300 452', 'M-20 176L118 190L262 192', 'M320 330L410 300', 'M66 372L20 220L60 -20', 'M259 95L410 40', 'M118 190L226 60L326 72L350 -20',
]
const W = 390
const H = 430
/** Where each cover stands beside the road, and where it lies when they are dealt out as a hand of records. */
const COVERS = [
  { at: 0.12, dx: 44, dy: 30, fan: [84, 252, -13] },
  { at: 0.38, dx: -52, dy: 0, fan: [158, 226, -4] },
  { at: 0.62, dx: 36, dy: 42, fan: [232, 226, 5] },
  { at: 0.88, dx: 48, dy: 24, fan: [306, 252, 14] },
]
const ART = [
  <><rect width="64" height="64" fill="#d6336c" /><circle cx="32" cy="34" r="17" fill="#ffd9e6" /><path d="M32 51V14c8 3 14 8 14 16" fill="none" stroke="#7a0f38" strokeWidth="5" /></>,
  <><rect width="64" height="64" fill="#f08c2e" /><circle cx="32" cy="42" r="15" fill="#fff0cf" /><path d="M0 44h64v20H0z" fill="#b5480a" /></>,
  <><rect width="64" height="64" fill="#1f4fb5" /><path d="M10 36a22 22 0 0 1 44 0Z" fill="#a9c6ff" /><path d="M32 36v14a6 6 0 0 1-12 0" fill="none" stroke="#a9c6ff" strokeWidth="4" /></>,
  <><rect width="64" height="64" fill="#4b2f96" /><circle cx="44" cy="20" r="9" fill="#e7dcff" /><path d="M0 64 22 34l12 14 10-10 20 26Z" fill="#23134f" /></>,
]

/** What each step looks like. One set of numbers, so any step can glide into any other. */
const SCENES = [
  { draw: 1, car: 0, x: 195, y: 215, k: 1, map: 1, covers: 1, fan: 0, here: 0, count: 1, turn: 0, note: 0 },
  { draw: 1, car: 0.4, x: 0, y: 0, k: 1.7, map: 1, covers: 0, fan: 0, here: 0, count: 0, turn: 1, note: 0 },
  { draw: 0, car: 0, x: 66, y: 356, k: 1.75, map: 1, covers: 0, fan: 0, here: 1, count: 0, turn: 0, note: 1 },
  { draw: 1, car: 0, x: 195, y: 215, k: 1.1, map: 0.22, covers: 1, fan: 1, here: 0, count: 0, turn: 0, note: 0 },
]
type Scene = (typeof SCENES)[number]

export function WelcomeScene({ step }: { step: number }) {
  const root = useRef<HTMLDivElement>(null)
  const now = useRef<Scene>({ ...SCENES[0], draw: 0, covers: 0, count: 0, k: 1.18 })

  useEffect(() => {
    const el = root.current!
    const one = <T extends Element>(name: string) => el.querySelector<T>(`[data-part='${name}']`)!
    const road = one<SVGPathElement>('road')
    const length = road.getTotalLength()
    const point = (t: number) => road.getPointAtLength(Math.min(1, Math.max(0, t)) * length)
    const [town, car, here, count, turn, note, number, word] = ['town', 'car', 'here', 'count', 'turn', 'note', 'number', 'word'].map((n) => one<HTMLElement & SVGGElement>(n))
    const songs = [...el.querySelectorAll<SVGPathElement>('[data-song]')]
    const covers = [...el.querySelectorAll<SVGGElement>('[data-cover]')]
    const s = now.current
    const mix = (a: number, b: number, t: number) => a + (b - a) * t

    const paint = () => {
      const p = point(s.car)
      // On the driving step the view rides along with the car.
      const [x, y] = s.turn > 0 ? [mix(s.x, p.x, s.turn), mix(s.y, p.y - 34, s.turn)] : [s.x, s.y]
      const on = (q: { x: number; y: number }) => [(q.x - x) * s.k + W / 2, (q.y - y) * s.k + H / 2]
      town.setAttribute('transform', `translate(${W / 2 - x * s.k} ${H / 2 - y * s.k}) scale(${s.k})`)
      town.style.opacity = String(s.map)
      songs.forEach((path, i) => path.setAttribute('stroke-dasharray', `0 ${i * 25} ${Math.min(25, Math.max(0, s.draw * 100 - i * 25))} 200`))
      covers.forEach((g, i) => {
        const c = COVERS[i]
        const [cx, cy] = on(point(c.at))
        const shown = Math.min(1, Math.max(0, (s.covers * (s.fan > 0 ? 1 : s.draw) * 1.12 - c.at) * 9)) * Math.min(1, s.covers * 1.5)
        const size = shown * mix(0.66, 1.42, s.fan)
        g.setAttribute('transform', `translate(${mix(cx + c.dx, c.fan[0], s.fan)} ${mix(cy + c.dy, c.fan[1], s.fan)}) rotate(${c.fan[2] * s.fan}) scale(${size}) translate(-32 -32)`)
      })
      const [ax, ay] = on(p)
      const q = point(s.car + 0.02)
      const angle = (Math.atan2(q.x - p.x, p.y - q.y) * 180) / Math.PI
      car.setAttribute('transform', `translate(${ax} ${ay}) rotate(${angle}) scale(${mix(0.5, 0.86, s.turn)}) translate(-15 -27)`)
      car.style.opacity = String(s.map * (1 - s.here) * (1 - s.fan))
      const [hx, hy] = on(point(0))
      here.setAttribute('transform', `translate(${hx} ${hy}) scale(${s.here})`)
      for (const [box, v] of [[count, s.count], [turn, s.turn], [note, s.note]] as const) {
        box.style.opacity = String(v)
        box.style.transform = `translateY(${(1 - v) * (box === count ? 14 : -18)}px)`
      }
      const n = Math.max(1, Math.round(s.draw * 4))
      number.textContent = String(n)
      word.textContent = songsWord(n)
    }

    const to = SCENES[step]
    paint()
    if (calm()) {
      Object.assign(s, to)
      paint()
      return
    }
    const tl = gsap.timeline({ onUpdate: paint })
    const base = { ease: 'power3.inOut', duration: 0.95 }
    if (step === 0) {
      const { draw: _, count: __, ...view } = to // these two have their own moment, below
      s.draw = s.count = 0
      tl.to(s, { ...view, duration: s.k === 1.18 ? 1.4 : 0.8, ease: 'power2.out' }, 0)
        .to(s, { count: 1, duration: 0.4, ease: 'power2.out' }, 0.35)
        .to(s, { draw: 1, duration: 2, ease: 'power1.inOut' }, 0.4)
    } else if (step === 1) {
      tl.to(s, { ...base, ...to, car: 0.08, turn: 1 }, 0).to(s, { car: 0.94, duration: 6.5, ease: 'sine.inOut', repeat: -1, yoyo: false, repeatDelay: 0.9 }, 0.7)
    } else {
      tl.to(s, { ...base, ...to }, 0)
      if (step === 3) tl.fromTo(covers.map((c) => c.firstElementChild), { rotate: 0 }, { rotate: 4, transformOrigin: '50% 50%', duration: 1.6, ease: 'sine.inOut', stagger: 0.18, repeat: -1, yoyo: true }, 1)
    }
    return () => void tl.kill()
  }, [step])

  return (
    <div className="scene" ref={root} aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        <defs><clipPath id="cover-clip"><rect width="64" height="64" rx="13" /></clipPath></defs>
        <g data-part="town">
          <path className="scene-park" d="M284 208 402 160V286L332 312Z M-30 -30H50L22 150 -30 164Z M170 262 246 234 268 300 196 340Z" />
          <path className="scene-water" d="M-40 262C40 236 66 300 36 344S-6 420 60 470H-60Z" />
          <g className="scene-streets">{STREETS.map((d) => <path key={d} d={d} />)}</g>
          <path className="scene-road" d={ROAD} data-part="road" />
          {COVERS.map((_, i) => <path key={i} className="scene-song" d={ROAD} pathLength={100} data-song stroke={songColour(i)} />)}
          <circle className="scene-start" cx="66" cy="372" r="5.500" />
          <circle className="scene-end" cx="326" cy="72" r="7.500" />
        </g>
        <g data-part="here"><circle className="scene-pulse" r="21" /><circle r="12" fill="#fff" /><circle r="8.500" fill="#1a73e8" /></g>
        <g data-part="car">
          <path d="M7 3.500C10 1.800 20 1.800 23 3.500c2.600 1.500 3.600 5 3.700 9L27 41c0 5-1.600 8.500-4 9.800-3 1.400-13 1.400-16 0C4.600 49.500 3 46 3 41l.3-28.500C3.400 8.500 4.400 5 7 3.500Z" fill="#1d2027" stroke="#fff" strokeWidth="2.500" />
          <path d="M6.500 17.500C9 14.800 21 14.800 23.500 17.500L21.800 23.500C19 22.400 11 22.400 8.200 23.500Z" fill="#9fb4d6" /><path d="M8.200 40.500C11 41.500 19 41.500 21.800 40.500L22.800 44.500C20 46.300 10 46.300 7.200 44.500Z" fill="#7487a6" />
        </g>
        {ART.map((art, i) => <g key={i} data-cover className="scene-cover"><g><rect x="-3" y="-3" width="70" height="70" rx="16" fill="#fff" /><g clipPath="url(#cover-clip)">{art}</g></g></g>)}
      </svg>
      <p className="scene-count" data-part="count"><strong data-part="number">1</strong> <b data-part="word">song</b> <span>13 min</span></p>
      <p className="scene-turn" data-part="turn"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14 4 9l5-5" /><path d="M20 20v-7a4 4 0 0 0-4-4H4" /></svg><span><b>Turn left</b>as this song ends</span></p>
      <p className="scene-note" data-part="note"><img src="icon-192.png" alt="" /><span><b>Ri Maps</b>You should be there. The last song is ending</span></p>
    </div>
  )
}
