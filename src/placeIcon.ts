import { Building2, Coffee, Fuel, GraduationCap, Hospital, Landmark, type LucideIcon, MapPin, Plane, Route, ShoppingCart, TrainFront, Trees, Utensils } from 'lucide-react'

const ICONS: [RegExp, LucideIcon][] = [
  [/^(cafe|bakery)$/, Coffee],
  [/^(restaurant|fast_food|bar|pub|food_court)$/, Utensils],
  [/^(fuel|charging_station)$/, Fuel],
  [/^(supermarket|mall|convenience|marketplace|department_store)$/, ShoppingCart],
  [/^(aerodrome|terminal)$/, Plane],
  [/^(station|halt|bus_stop|bus_station|tram_stop|subway_entrance)$/, TrainFront],
  [/^(city|town|village|suburb|neighbourhood|quarter|hamlet|locality)$/, Building2],
  [/^(residential|primary|secondary|tertiary|trunk|motorway|pedestrian|unclassified|living_street|footway|service)$/, Route],
  [/^(park|garden|nature_reserve|beach|forest|wood)$/, Trees],
  [/^(hospital|clinic|pharmacy)$/, Hospital],
  [/^(university|school|college|kindergarten)$/, GraduationCap],
  [/^(attraction|museum|monument|memorial|castle|place_of_worship|viewpoint)$/, Landmark],
]

/** A picture of what a search result is, so a list of names can be read at a glance. */
export const placeIcon = (kind = ''): LucideIcon => ICONS.find(([pattern]) => pattern.test(kind))?.[1] ?? MapPin
