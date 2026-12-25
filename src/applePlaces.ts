import { Capacitor, registerPlugin } from '@capacitor/core'
import type { LngLat, Place } from './geo'

/** The iPhone's own place search, which needs no key. See iphone/Sources/RiMaps/AppleMap.swift. */
interface Found { name: string; street: string; city: string; state: string; country: string; kind: string; lng: number; lat: number }
const Native = registerPlugin<{ search(options: { query: string; near?: LngLat }): Promise<{ places: Found[] }> }>('NativeMap')
export const appleSearches = Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('NativeMap')

const KINDS: Record<string, string> = {
  Cafe: 'cafe', Restaurant: 'restaurant', GasStation: 'fuel', EVCharger: 'charging_station', FitnessCenter: 'gym', Park: 'park', Beach: 'beach', FoodMarket: 'supermarket', Hotel: 'hotel', Airport: 'aerodrome',
}

export async function askApple(query: string, near?: LngLat): Promise<Place[]> {
  const { places } = await Native.search({ query, near })
  return places.filter((p) => p.name).map((p) => ({
    name: p.name,
    detail: [...new Set([p.street, p.city, p.state, p.country])].filter((x) => x && x !== p.name).join(', '),
    at: [p.lng, p.lat],
    city: p.city || undefined,
    kind: KINDS[p.kind.replace('MKPOICategory', '')],
  }))
}
