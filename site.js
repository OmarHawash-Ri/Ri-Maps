const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

// Clips play only while they are on screen.
const seen = new IntersectionObserver((all) => all.forEach(({ target, isIntersecting }) => (isIntersecting && !calm ? target.play().catch(() => {}) : target.pause())), { threshold: 0.35 })
document.querySelectorAll('.phone video, .film video').forEach((v) => seen.observe(v))

// The phone at the top runs through the whole trip.
const reel = document.querySelector('[data-reel]')
const parts = reel.dataset.reel.split(' ')
let part = 0
reel.addEventListener('ended', () => {
  part = (part + 1) % parts.length
  reel.poster = `media/${parts[part]}.jpg`
  reel.src = `media/${parts[part]}.mp4`
  reel.play().catch(() => {})
})

const place = document.getElementById('place')
const places = ['Paris?', 'work?', 'the sea?', 'Grandma’s?', 'Rome?', 'home?']
let at = 0
if (!calm) setInterval(() => {
  if (document.hidden) return
  at = (at + 1) % places.length
  place.textContent = places[at]
  place.classList.remove('swap')
  void place.offsetWidth
  place.classList.add('swap')
}, 2600)

// Behind a #, the link goes straight to the app and to no server.
document.getElementById('paste').addEventListener('submit', (e) => {
  e.preventDefault()
  location.href = `app/#${new URLSearchParams({ playlist: document.getElementById('link').value.trim() })}`
})

// The road through the four stops. It takes each one's colour as the car reaches it.
const trip = document.querySelector('.trip')
const stops = [...document.querySelectorAll('.stop')]
const [bed, line, songs, car] = ['bed', 'line', 'songs', 'car'].map((n) => document.querySelector(`.road-${n}`))
const colours = stops.map((s) => s.style.getPropertyValue('--song'))
const lanes = colours.map((c) => {
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  p.setAttribute('stroke', c)
  p.style.strokeLinecap = 'butt'
  return songs.appendChild(p)
})
let length = 0
let ends = []
let height = 0
function lay() {
  const box = trip.getBoundingClientRect()
  height = box.height
  const narrow = innerWidth <= 820
  const mid = narrow ? 28 : box.width / 2
  const swing = narrow ? 9 : Math.min(70, box.width * 0.055)
  const points = [[mid, 0], ...stops.map((s, i) => {
    const r = s.getBoundingClientRect()
    return [mid + (i % 2 ? -swing : swing), r.top - box.top + (narrow ? 90 : r.height / 2)]
  }), [mid, height]]
  let d = `M${points[0]}`
  const marks = []
  for (let i = 1; i < points.length; i++) {
    const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]]
    const bend = (y1 - y0) * 0.48
    d += `C${x0} ${y0 + bend} ${x1} ${y1 - bend} ${x1} ${y1}`
    bed.setAttribute('d', d)
    marks.push(bed.getTotalLength())
  }
  line.setAttribute('d', d)
  lanes.forEach((p) => p.setAttribute('d', d))
  length = marks.at(-1)
  // A song runs from halfway before its stop to halfway after it.
  ends = marks.slice(0, 4).map((m, i) => (i < 3 ? (m + marks[i + 1]) / 2 : length))
  drive()
}
let shown = 0
function drive() {
  const box = trip.getBoundingClientRect()
  const want = Math.min(1, Math.max(0, (innerHeight * 0.56 - box.top) / height))
  shown = calm ? 1 : want
  // The road is a little longer than it is tall, so its point at a height is searched for.
  let [lo, hi] = [0, length]
  for (let i = 0; i < 16; i++) {
    const m = (lo + hi) / 2
    if (bed.getPointAtLength(m).y < shown * height) lo = m
    else hi = m
  }
  lanes.forEach((p, i) => {
    const from = i ? ends[i - 1] : 0
    p.style.strokeDasharray = `0 ${from} ${Math.max(0, Math.min(lo, ends[i]) - from)} ${length * 2}`
  })
  const [a, b] = [bed.getPointAtLength(lo), bed.getPointAtLength(Math.min(length, lo + 6))]
  const turn = lo + 6 > length ? 180 : (Math.atan2(b.x - a.x, a.y - b.y) * 180) / Math.PI
  car.setAttribute('transform', `translate(${a.x} ${a.y}) rotate(${turn}) scale(${innerWidth <= 820 ? 0.72 : 1}) translate(-15 -27)`)
}
let waiting = false
addEventListener('scroll', () => {
  if (waiting) return
  waiting = true
  requestAnimationFrame(() => { waiting = false; drive() })
}, { passive: true })
new ResizeObserver(lay).observe(trip)
document.fonts.ready.then(lay)
