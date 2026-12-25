import type { DayPart } from './settings'

export type VibeId = 'morning' | 'chill' | 'happy' | 'hype' | 'focus' | 'night' | 'roadtrip'
export const VIBES: { id: VibeId; label: string; search: string }[] = [
  { id: 'morning', label: 'Morning', search: 'good morning coffee' },
  { id: 'happy', label: 'Happy', search: 'feel good happy' },
  { id: 'chill', label: 'Chill', search: 'chill acoustic' },
  { id: 'hype', label: 'Hype', search: 'hype workout' },
  { id: 'focus', label: 'Focus', search: 'focus instrumental' },
  { id: 'night', label: 'Night', search: 'late night drive' },
  { id: 'roadtrip', label: 'Road trip', search: 'road trip singalong' },
]

export interface PlaceKind { id: string; label: string; tag: string; km: number; vibe?: VibeId }
export const PLACE_KINDS: PlaceKind[] = [
  { id: 'coffee', label: 'Coffee', tag: 'amenity:cafe', km: 10, vibe: 'chill' },
  { id: 'food', label: 'Food', tag: 'amenity:restaurant', km: 10, vibe: 'happy' },
  { id: 'fuel', label: 'Fuel', tag: 'amenity:fuel', km: 30 },
  { id: 'charging', label: 'Charging', tag: 'amenity:charging_station', km: 30 },
  { id: 'gym', label: 'Gym', tag: 'leisure:fitness_centre', km: 15, vibe: 'hype' },
  { id: 'park', label: 'Park', tag: 'leisure:park', km: 15, vibe: 'chill' },
  { id: 'beach', label: 'Beach', tag: 'natural:beach', km: 150, vibe: 'happy' },
  { id: 'groceries', label: 'Groceries', tag: 'shop:supermarket', km: 10 },
  { id: 'hotel', label: 'Hotel', tag: 'tourism:hotel', km: 20, vibe: 'night' },
  { id: 'airport', label: 'Airport', tag: 'aeroway:aerodrome', km: 150, vibe: 'roadtrip' },
]

/** What to suggest: the trip decides first, then the destination, then the time of day. */
export function suggestVibe(hyper: boolean, destination: VibeId | undefined, part: DayPart): VibeId {
  if (hyper) return 'roadtrip'
  return destination ?? (part === 'day' ? 'happy' : part)
}
