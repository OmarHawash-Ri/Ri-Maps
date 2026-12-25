
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

export function blend(a: string, b: string, amount: number): string {
  const [x, y] = [channels(a), channels(b)]
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * amount).toString(16).padStart(2, '0')).join('')}`
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

export const inkOn = (hex: string) => (contrast(hex, '#ffffff') >= 4.5 ? '#ffffff' : '#000000')

/** Neighbouring songs must never look alike, by day or by night. */
const SONGS = ['#d6336c', '#e8590c', '#2f6fde', '#7048c8', '#0c8f8f']
export const songColour = (i: number) => SONGS[i % SONGS.length]

const MOST = 24
/** One colour per song. A long trip has more songs than the eye can part, so they share a couple of dozen stretches, except right around the one playing. */
export function roadColours(songs: number, around = -1, shift = 0): string[] {
  return Array.from({ length: Math.max(1, songs) }, (_, i) =>
    songColour(songs <= MOST || (around >= 0 && Math.abs(i - around) <= 4) ? i + shift : Math.floor((i * MOST) / songs)))
}
