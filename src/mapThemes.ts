import { blend } from './colour'
import sets from './posterThemes.json'

/** Five kinds of road, from motorway down to side street. */
export type Roads = [string, string, string, string, string]

export interface MapTheme {
  id: string
  name: string
  dark: boolean
  bg: string
  /** Built-up land. */
  land: string
  text: string
  water: string
  parks: string
  building: string
  edge: string
  roads: Roads
  casings: Roads
}

// White streets on warm paper, soft water and parks: quiet, so the route and its song boxes are what you see first.
const DAY: MapTheme = {
  id: 'day', name: 'Day', dark: false,
  bg: '#f6f4ef', land: '#f0eee8', text: '#43474d', water: '#a9d9f3', parks: '#c9e9b4', building: '#e8e5de', edge: '#d9d5cc',
  roads: ['#ffd470', '#ffe8a3', '#ffffff', '#ffffff', '#ffffff'],
  casings: ['#efb953', '#e9ca7a', '#dcd8cf', '#e2dfd7', '#e2dfd7'],
}

const NIGHT: MapTheme = {
  id: 'night', name: 'Night', dark: true,
  bg: '#1b2027', land: '#1f252d', text: '#c9d1dc', water: '#10314a', parks: '#1a3329', building: '#272e38', edge: '#333c48',
  roads: ['#8a7748', '#6b6650', '#4d5766', '#3d4755', '#353e4a'],
  casings: ['#14181e', '#14181e', '#14181e', '#161a21', '#161a21'],
}

/** The colour sets after Day and Night come from maptoposter by Ankur Gupta (MIT licence). */
const printed: MapTheme[] = sets.map((s) => ({
  id: s.id, name: s.name, dark: s.dark, bg: s.bg, text: s.text, water: s.water, parks: s.parks,
  land: blend(s.bg, s.text, 0.03), building: blend(s.bg, s.text, 0.11), edge: blend(s.bg, s.text, 0.2),
  roads: s.roads as Roads, casings: [s.bg, s.bg, s.bg, s.bg, s.bg],
}))

export const MAP_THEMES: MapTheme[] = [DAY, NIGHT, ...printed]

/** "auto" follows the light or dark theme of the app. */
export const pickTheme = (id: string, dark: boolean): MapTheme =>
  MAP_THEMES.find((t) => t.id === id) ?? (dark ? NIGHT : DAY)
