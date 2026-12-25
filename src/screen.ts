/** Where YouTube's and SoundCloud's own players sit on the page. The player waits for it, as it appears with the trip. */
let place: HTMLElement | null = null
let waiting: ((el: HTMLElement) => void)[] = []

export const setScreen = (el: HTMLElement | null) => {
  place = el
  if (!el) return
  waiting.forEach((tell) => tell(el))
  waiting = []
}

export const screen = (): Promise<HTMLElement> => (place ? Promise.resolve(place) : new Promise((resolve) => waiting.push(resolve)))
