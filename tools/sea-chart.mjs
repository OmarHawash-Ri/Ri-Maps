/**
 * Makes src/sea/chart.json: which half-degree squares of the world a ship can be in, as run lengths written as text.
 *   node tools/sea-chart.mjs land.json   (GeoJSON of the world's land, such as Natural Earth's 1:110m, public domain)
 */
import { readFileSync, writeFileSync } from 'node:fs'

const W = 720
const H = 360
const lng = (x) => -180 + (x + 0.5) / 2
const lat = (y) => 90 - (y + 0.5) / 2

const data = JSON.parse(readFileSync(process.argv[2]))
const shapes = data.geometries ?? data.features?.map((f) => f.geometry) ?? [data.geometry ?? data]
const rings = shapes.flatMap((g) => (g.type === 'MultiPolygon' ? g.coordinates.flat() : g.type === 'Polygon' ? g.coordinates : []))

// Even-odd rule along nine lines through each row of squares. A square is sea when most of it is.
const land = new Uint8Array(W * H)
for (let y = 0; y < H; y++) {
  for (const dy of [-1 / 6, 0, 1 / 6]) {
    const at = lat(y) + dy
    const hits = []
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [[x1, y1], [x2, y2]] = [ring[i - 1], ring[i]]
        if (y1 > at !== y2 > at) hits.push(x1 + ((at - y1) / (y2 - y1)) * (x2 - x1))
      }
    }
    hits.sort((a, b) => a - b)
    for (let x = 0; x < W; x++) for (const dx of [-1 / 6, 0, 1 / 6]) if (hits.filter((h) => h < lng(x) + dx).length % 2) land[y * W + x]++
  }
}
const sea = Uint8Array.from(land, (n) => (n < 5 ? 1 : 0))
// Ice, and nobody's shipping lane
for (let y = 0; y < H; y++) if (lat(y) > 74 || lat(y) < -66) sea.fill(0, y * W, (y + 1) * W)

// Straits and canals too narrow for squares this size
const CHANNELS = [
  [[-7, 35.9], [-5.6, 35.95], [-4, 36.1]], // Gibraltar
  [[-1, 50.2], [0.6, 50.6], [1.5, 51], [2.5, 51.7], [3, 52.3]], // Dover
  [[25, 39.6], [26.2, 40], [27, 40.6], [28.8, 40.8], [29.1, 41.3], [29.6, 41.9]], // the Turkish straits
  [[10, 57.9], [11.3, 57.2], [11.2, 56.2], [10.9, 55.5], [11, 54.6], [12.2, 54.4], [13.4, 54.9], [15, 55.2]], // into the Baltic
  [[20, 59.2], [22.5, 59.6], [25, 59.9], [28, 60]], // Gulf of Finland
  [[32.4, 32], [32.35, 30.8], [32.5, 29.9], [33, 28.8], [33.9, 27.6], [35, 26.4]], // Suez
  [[42, 14.3], [43.2, 12.9], [43.6, 12.3], [45, 11.9]], // Bab-el-Mandeb
  [[54.5, 26], [56.4, 26.5], [57, 25.4], [58.5, 25]], // Hormuz
  [[-80, 10.2], [-79.7, 9.2], [-79.5, 8.6], [-79.6, 7.5]], // Panama
  [[96, 5.9], [98.5, 4.8], [100.3, 3.4], [101.6, 2.4], [103.2, 1.2], [104.3, 1.3], [105.2, 2]], // Malacca and Singapore
  [[104.8, -6.4], [105.8, -5.9], [106.6, -5.3]], // Sunda
  [[140.5, -10.8], [142.2, -10.5], [144, -9.9]], // Torres
  [[-76, -52.6], [-73.5, -53.2], [-70.9, -53.6], [-70, -52.6], [-67.8, -52.4]], // Magellan
  [[173.5, -39.8], [174.5, -41.2], [175.3, -42]], // Cook
  [[139.5, 41.2], [140.6, 41.4], [142, 41.5]], // Tsugaru
  [[128, 34], [129.6, 34.7], [131, 35.5]], // Korea
  [[134.8, 33.4], [135, 34.2], [135.2, 34.5]], // Osaka
  [[-90.2, 28.6], [-89.8, 29.4]], [[72, 18.9], [72.6, 18.9]], [[121.9, 30.6], [122.6, 30.9]],
  [[8, 54], [8.6, 54]], [[-9.6, 38.6], [-9.2, 38.6]], [[-123.3, 48.8], [-123.6, 48.3], [-124.8, 48.5]], // Hamburg, Lisbon, Vancouver
  [[-122.7, 48], [-123.4, 48.3]], [[-152, 59.6], [-151, 60.6], [-150.2, 61]], [[-58, -34.7], [-56.5, -35.2], [-55, -35.6]], // Seattle, Anchorage, River Plate
  [[-76.3, 38.9], [-76, 37.4], [-75.5, 36.9]], [[12.6, 45.3], [13.2, 45], [13.6, 44.6]], // Baltimore, the top of the Adriatic
]
for (const line of CHANNELS) {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const steps = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * 8)
    for (let s = 0; s <= steps; s++) {
      const [px, py] = [a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps]
      sea[Math.floor((90 - py) * 2) * W + Math.floor((px + 180) * 2)] = 1
    }
  }
}

// Lakes, and seas with no way out, are no use to a ship: keep only what the Atlantic reaches.
const open = new Uint8Array(W * H)
const todo = [Math.floor((90 - 30) * 2) * W + Math.floor((180 - 40) * 2)]
open[todo[0]] = 1
while (todo.length) {
  const at = todo.pop()
  const [x, y] = [at % W, (at / W) | 0]
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    if (y + dy < 0 || y + dy >= H) continue
    const next = (y + dy) * W + ((x + dx + W) % W)
    if (sea[next] && !open[next]) {
      open[next] = 1
      todo.push(next)
    }
  }
}

let runs = ''
const put = (n) => {
  for (; n >= 32; n >>= 5) runs += String.fromCharCode((32 | (n & 31)) + 63)
  runs += String.fromCharCode(n + 63)
}
let [value, length] = [0, 0]
for (const cell of open) {
  if (cell === value) length++
  else {
    put(length)
    ;[value, length] = [cell, 1]
  }
}
put(length)
writeFileSync(new URL('../src/sea/chart.json', import.meta.url), `${JSON.stringify({ runs })}\n`)
console.log(`${open.reduce((a, b) => a + b, 0)} squares of sea, ${(runs.length / 1024).toFixed(1)} KB`)
