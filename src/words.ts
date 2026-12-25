export const songsWord = (n: number) => (n === 1 ? 'song' : 'songs')

/** 10214 as “10,214”. */
export const many = (n: number) => (n < 10_000 ? String(n) : n.toLocaleString('en'))

/** When you get there: the time, or the day if that is a long way off. */
export const arrival = (at: number) =>
  at - Date.now() < 20 * 3_600_000 ? new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' })
