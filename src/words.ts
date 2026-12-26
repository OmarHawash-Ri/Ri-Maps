export const songsWord = (n: number) => (n === 1 ? 'song' : 'songs')

/** Total duration of a list of tracks in milliseconds. */
export const totalDuration = (tracks: { ms: number }[]): number =>
  tracks.reduce((sum, t) => sum + (t.ms > 0 ? t.ms : 0), 0)

/** Formats a duration in milliseconds as e.g. “2h 18m”, “42m”, or “3m 45s”. */
export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000))
  const hours = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
  if (mins > 0) return secs > 0 && mins < 10 ? `${mins}m ${secs}s` : `${mins}m`
  return `${secs}s`
}

/** 10214 as “10,214”. */
export const many = (n: number) => (n < 10_000 ? String(n) : n.toLocaleString('en'))

/** When you get there: the time, or the day if that is a long way off. */
export const arrival = (at: number) =>
  at - Date.now() < 20 * 3_600_000 ? new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' })
