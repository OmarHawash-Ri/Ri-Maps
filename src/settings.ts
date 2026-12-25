import { useEffect, useState } from 'react'

/** State that survives a restart. */
export function useSetting<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') ?? initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // Storage is full or blocked. The app still works, it just won't remember this.
    }
  }, [key, value])
  return [value, setValue] as const
}

export type Theme = 'auto' | 'light' | 'dark'

/** Applies the theme to the page and reports whether it is dark right now. */
export function useDark(theme: Theme): boolean {
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystemDark(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  const dark = theme === 'auto' ? systemDark : theme === 'dark'
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  return dark
}

export type DayPart = 'morning' | 'day' | 'night'
export const dayPart = (hour: number): DayPart => (hour >= 5 && hour < 11 ? 'morning' : hour >= 21 || hour < 5 ? 'night' : 'day')

export const firstEmoji = (text: string): string => {
  const parts = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text.trim())]
  return parts.find((p) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(p.segment))?.segment ?? ''
}
