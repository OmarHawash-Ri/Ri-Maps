/**
 * Makes src/trips/grand.json: Cape Town to Singapore by road, through as many countries as possible.
 * The app ships it ready made, so nobody has to ask the shared route service for 58 legs.
 *   node tools/grand-trip.mjs [legs.json]   (a file to keep the answers in, so a second run asks nothing)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const LOOSE = 450 // metres the line may cut a corner by
const STOPS = [
  ['Cape Town', 'South Africa', 18.4241, -33.9249], ['Mbabane', 'Eswatini', 31.1367, -26.3054], ['Maputo', 'Mozambique', 32.5732, -25.9692], ['Bulawayo', 'Zimbabwe', 28.5833, -20.15],
  ['Kasane', 'Botswana', 25.15, -17.7995], ['Lusaka', 'Zambia', 28.3228, -15.3875], ['Lilongwe', 'Malawi', 33.7741, -13.9626], ['Dodoma', 'Tanzania', 35.7516, -6.163], ['Kigali', 'Rwanda', 30.0619, -1.9441],
  ['Kampala', 'Uganda', 32.5825, 0.3476], ['Nairobi', 'Kenya', 36.8219, -1.2921], ['Addis Ababa', 'Ethiopia', 38.7578, 8.9806], ['Khartoum', 'Sudan', 32.5599, 15.5007], ['Cairo', 'Egypt', 31.2357, 30.0444],
  ['Eilat', 'Israel', 34.9519, 29.5577], ['Amman', 'Jordan', 35.9106, 31.9539], ['Damascus', 'Syria', 36.2765, 33.5138], ['Ankara', 'Turkey', 32.8597, 39.9334], ['Istanbul', 'Turkey', 28.9784, 41.0082],
  ['Sofia', 'Bulgaria', 23.3219, 42.6977], ['Thessaloniki', 'Greece', 22.9444, 40.6401], ['Skopje', 'North Macedonia', 21.4254, 41.9981], ['Tirana', 'Albania', 19.8187, 41.3275], ['Podgorica', 'Montenegro', 19.2594, 42.4304],
  ['Sarajevo', 'Bosnia and Herzegovina', 18.4131, 43.8563], ['Zagreb', 'Croatia', 15.9819, 45.815], ['Belgrade', 'Serbia', 20.4489, 44.7866], ['Timișoara', 'Romania', 21.2272, 45.7489], ['Budapest', 'Hungary', 19.0402, 47.4979],
  ['Bratislava', 'Slovakia', 17.1077, 48.1486], ['Vienna', 'Austria', 16.3738, 48.2082], ['Ljubljana', 'Slovenia', 14.5058, 46.0569], ['Milan', 'Italy', 9.19, 45.4642], ['Zürich', 'Switzerland', 8.5417, 47.3769],
  ['Strasbourg', 'France', 7.7521, 48.5734], ['Brussels', 'Belgium', 4.3517, 50.8503], ['Amsterdam', 'Netherlands', 4.9041, 52.3676], ['Hamburg', 'Germany', 9.9937, 53.5511], ['Copenhagen', 'Denmark', 12.5683, 55.6761],
  ['Stockholm', 'Sweden', 18.0686, 59.3293], ['Haparanda', 'Sweden', 24.1368, 65.8355], ['Helsinki', 'Finland', 24.9384, 60.1699], ['Tallinn', 'Estonia', 24.7536, 59.437], ['Riga', 'Latvia', 24.1052, 56.9496],
  ['Vilnius', 'Lithuania', 25.2797, 54.6872], ['Warsaw', 'Poland', 21.0122, 52.2297], ['Moscow', 'Russia', 37.6173, 55.7558], ['Astana', 'Kazakhstan', 71.4304, 51.1694], ['Tashkent', 'Uzbekistan', 69.2401, 41.2995],
  ['Dushanbe', 'Tajikistan', 68.787, 38.5598], ['Bishkek', 'Kyrgyzstan', 74.5698, 42.8746], ['Kashgar', 'China', 75.9897, 39.4704], ['Kunming', 'China', 102.8329, 24.8801], ['Vientiane', 'Laos', 102.6331, 17.9757],
  ['Hanoi', 'Vietnam', 105.8342, 21.0278], ['Ho Chi Minh City', 'Vietnam', 106.6297, 10.8231], ['Phnom Penh', 'Cambodia', 104.9282, 11.5564], ['Bangkok', 'Thailand', 100.5018, 13.7563],
  ['Kuala Lumpur', 'Malaysia', 101.6869, 3.139], ['Singapore', 'Singapore', 103.8198, 1.3521],
]

async function ask(a, b) {
  const res = await fetch(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${a[2]},${a[3]};${b[2]},${b[3]}?overview=full&geometries=geojson`, { headers: { 'User-Agent': 'RiMaps-tools' } })
  const { code, routes, waypoints } = await res.json()
  if (code !== 'Ok' || waypoints.some((w) => w.distance > 30_000)) throw new Error(`No road from ${a[0]} to ${b[0]}`)
  await new Promise((r) => setTimeout(r, 1000)) // the service is shared by everyone
  return { ms: routes[0].duration * 1000, m: routes[0].distance, line: routes[0].geometry.coordinates }
}

const kept = process.argv[2]
let legs = kept && existsSync(kept) ? JSON.parse(readFileSync(kept)).out : null
if (!legs) {
  legs = []
  for (let i = 1; i < STOPS.length; i++) legs.push(await ask(STOPS[i - 1], STOPS[i]))
  if (kept) writeFileSync(kept, JSON.stringify({ out: legs }))
}
if (legs.length !== STOPS.length - 1) throw new Error('The kept legs are for another list of stops')

/** Douglas-Peucker, with the scale taken at the leg's own latitude. */
function thin(line, metres) {
  const kx = 111_320 * Math.cos((line[line.length >> 1][1] * Math.PI) / 180)
  const flat = line.map(([x, y]) => [x * kx, y * 110_540])
  const keep = new Set([0, line.length - 1])
  const todo = [[0, line.length - 1]]
  while (todo.length) {
    const [a, b] = todo.pop()
    const [dx, dy] = [flat[b][0] - flat[a][0], flat[b][1] - flat[a][1]]
    const sq = dx * dx + dy * dy
    let [worst, at] = [metres, -1]
    for (let i = a + 1; i < b; i++) {
      const [px, py] = [flat[i][0] - flat[a][0], flat[i][1] - flat[a][1]]
      const t = sq ? Math.min(1, Math.max(0, (px * dx + py * dy) / sq)) : 0
      const off = Math.hypot(px - dx * t, py - dy * t)
      if (off > worst) [worst, at] = [off, i]
    }
    if (at > 0) keep.add(at) && todo.push([a, at], [at, b])
  }
  return line.filter((_, i) => keep.has(i))
}

const far = (a, b) => {
  const r = Math.PI / 180
  return 12_742_000 * Math.asin(Math.sqrt(Math.sin(((b[1] - a[1]) * r) / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2))
}

/** Google's way of writing a line as text, to four decimals. */
function pack(line) {
  let [x, y, out] = [0, 0, '']
  const put = (n) => {
    let v = n < 0 ? ~(n << 1) : n << 1
    for (; v >= 32; v >>= 5) out += String.fromCharCode((32 | (v & 31)) + 63)
    out += String.fromCharCode(v + 63)
  }
  for (const p of line) {
    const [nx, ny] = p.map((n) => Math.round(n * 1e4))
    put(nx - x)
    put(ny - y)
    ;[x, y] = [nx, ny]
  }
  return out
}

const line = []
const ends = [0]
let length = 0
for (const leg of legs) {
  for (const p of thin(leg.line, LOOSE)) {
    const last = line[line.length - 1]
    if (last) length += far(last, p)
    line.push(p)
  }
  ends.push(length)
}
const trip = {
  metres: Math.round(legs.reduce((sum, l) => sum + l.m, 0)), ms: Math.round(legs.reduce((sum, l) => sum + l.ms, 0)),
  stops: STOPS.map(([name, country], i) => ({ name, country, at: Number((ends[i] / length).toFixed(6)) })), line: pack(line),
}
writeFileSync(new URL('../src/trips/grand.json', import.meta.url), `${JSON.stringify(trip)}\n`)
console.log(`${new Set(STOPS.map((s) => s[1])).size} countries, ${Math.round(trip.metres / 1000)} km, ${Math.round(trip.ms / 3.6e6)} h, ${line.length} points, ${Math.round(trip.line.length / 1024)} KB`)
