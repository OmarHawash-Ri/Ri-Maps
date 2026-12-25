import { Bike, Bus, Car, Cat, Dog, Footprints, type LucideIcon, Motorbike, Rabbit, Rocket, Snail, Truck, Turtle } from 'lucide-react'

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
