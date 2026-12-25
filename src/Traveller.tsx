import { Bike, Bus, Car, Cat, Dog, Footprints, type LucideIcon, Motorbike, Rabbit, Rocket, Sailboat, Snail, Truck, Turtle } from 'lucide-react'

export const TRAVELLERS: Record<string, { label: string; Icon: LucideIcon }> = {
  car: { label: 'Car', Icon: Car },
  walker: { label: 'Walker', Icon: Footprints },
  bike: { label: 'Bicycle', Icon: Bike },
  motorbike: { label: 'Motorbike', Icon: Motorbike },
  bus: { label: 'Bus', Icon: Bus },
  truck: { label: 'Truck', Icon: Truck },
  cat: { label: 'Cat', Icon: Cat },
  dog: { label: 'Dog', Icon: Dog },
  rabbit: { label: 'Rabbit', Icon: Rabbit },
  turtle: { label: 'Turtle', Icon: Turtle },
  snail: { label: 'Snail', Icon: Snail },
  rocket: { label: 'Rocket', Icon: Rocket },
  sailboat: { label: 'Sailing boat', Icon: Sailboat },
}

/** A "crossing" sign for whoever is travelling: one of ours, or any emoji the traveller typed. */
export function Traveller({ who }: { who: string }) {
  const known = TRAVELLERS[who]
  return (
    <span className="crossing">
      <span>{known ? <known.Icon size={20} strokeWidth={2} aria-hidden /> : who}</span>
    </span>
  )
}

/** The car on the map while driving, seen from above and turned with the road. */
export const CarFromAbove = () => (
  <svg className="car" width="30" height="54" viewBox="0 0 30 54" aria-hidden="true">
    <path d="M7 3.5C10 1.8 20 1.8 23 3.5c2.6 1.5 3.6 5 3.7 9L27 41c0 5-1.6 8.5-4 9.8-3 1.4-13 1.4-16 0C4.600 49.500 3 46 3 41l.3-28.500C3.400 8.500 4.400 5 7 3.500Z" fill="#1d2027" stroke="#fff" strokeWidth="2" />
    <path d="M6.500 17.500C9 14.800 21 14.800 23.500 17.500L21.800 23.500C19 22.400 11 22.400 8.200 23.500Z" fill="#9fb4d6" />
    <path d="M8.200 40.500C11 41.500 19 41.500 21.800 40.500L22.800 44.500C20 46.300 10 46.300 7.200 44.500Z" fill="#7487a6" />
    <path d="M6.500 6.500 10 5.300M23.500 6.500 20 5.300" stroke="#ffe9a8" strokeWidth="2.200" strokeLinecap="round" />
    <path d="M7 48.500h4M19 48.500h4" stroke="#e5484d" strokeWidth="2.200" strokeLinecap="round" />
  </svg>
)

/** The ship at sea, seen from above, with its wake behind it. */
export const ShipFromAbove = () => (
  <svg className="car ship" width="34" height="74" viewBox="0 0 34 74" aria-hidden="true">
    <path className="wake" d="M11 55C9 62 6 68 2 73M23 55c2 7 5 13 9 18M17 57v14" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
    <path d="M17 1.500c5.500 6 8.500 13 8.500 21V50c0 3.500-2 5.500-5 5.500h-7c-3 0-5-2-5-5.500V22.500c0-8 3-15 8.500-21Z" fill="#f4f2ec" stroke="#1d2027" strokeWidth="2" />
    <path d="M17 7.500c3.300 4.500 5 9.500 5 15V24H12v-1.500c0-5.500 1.700-10.500 5-15Z" fill="#c9a24f" />
    <rect x="12" y="27" width="10" height="7" rx="1.500" fill="#1d2027" />
    <rect x="12" y="37" width="10" height="13" rx="1.500" fill="#d9dce2" />
    <circle cx="17" cy="43.500" r="2.800" fill="#b4271d" />
  </svg>
)
