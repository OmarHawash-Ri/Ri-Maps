/** A point somebody drops on the map by holding a finger on it, and the link that shares it. */
import { Share } from '@capacitor/share'
import { metresBetween, placeAt, type LngLat, type Place } from './geo'
import { native } from './platform'

/** Links made in the phone apps, or in a copy saved on a computer, open the website. */
const SITE = 'https://rimaps.app/app/'
const address = () => (!native && /^https?:$/.test(location.protocol) ? location.origin + import.meta.env.BASE_URL : SITE)

export const coordinates = ([lng, lat]: LngLat) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`

/** Close enough to a door or a street to be called by its name. */
const AT_METRES = 30

/** What to call the point: the place it is on, or what it is near. */
export async function namePoint(at: LngLat, signal: AbortSignal): Promise<Place> {
  const found = await placeAt(at, signal).catch(() => null)
  if (!found) return unnamed(at)
  const near = metresBetween(at, found.at) > AT_METRES
  return { name: near ? `Near ${found.name}` : found.name, detail: found.detail || coordinates(at), at, city: found.city, kind: found.kind }
}
export const unnamed = (at: LngLat): Place => ({ name: 'Dropped point', detail: coordinates(at), at })

/** The point sits behind a #, so no server ever sees it. */
export const pointLink = (p: Place, base = address()): string =>
  `${base}#${new URLSearchParams({ point: `${p.at[1].toFixed(5)},${p.at[0].toFixed(5)}`, name: p.name })}`

/** Reads such a link's end. Anything that isn't a place on earth is ignored. */
export function readPoint(hash: string): Place | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const [, lat, lng] = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(params.get('point') ?? '') ?? []
  if (lat === undefined || Math.abs(Number(lat)) > 85 || Math.abs(Number(lng)) > 180) return null
  const at: LngLat = [Number(lng), Number(lat)]
  const name = (params.get('name') ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
  return name ? { name, detail: coordinates(at), at } : unnamed(at)
}

/** Opens the phone's share sheet. Where there is none the link is copied, and the answer is true. */
export async function sharePoint(p: Place): Promise<boolean> {
  const url = pointLink(p)
  if (native) {
    await Share.share({ title: p.name, text: p.name, url }).catch(() => {}) // closing the share sheet is not an error
    return false
  }
  if (matchMedia('(pointer: coarse)').matches && navigator.share) {
    await navigator.share({ title: p.name, text: p.name, url }).catch(() => {})
    return false
  }
  await navigator.clipboard.writeText(url)
  return true
}
