/** What plays each kind of song. All of them report back in the same words, so the trip doesn't care which it is. */
import type { Track } from './engine'
import { fileCover, getFile } from './library'
import { parse } from './links'
import type { Source } from './mix'
import { screen } from './screen'

export interface Reports {
  playing: (on: boolean) => void
  ended: () => void
  /** The service won't play this one here. */
  refused: () => void
}

export interface Deck {
  /** `still`: whether this song is still wanted, after any waiting. */
  play: (song: Track, still: () => boolean) => Promise<void>
  toggle: () => void
  pause: () => void
  stop: () => void
  /** How long the song has left, in ms. */
  left: () => number | null
}

/** The traveller's own files, with lock-screen controls where supported. */
export function fileDeck(on: Reports): Deck {
  const audio = new Audio()
  let url = ''
  audio.onended = on.ended
  audio.onplay = () => on.playing(true)
  audio.onpause = () => on.playing(false)
  return {
    async play(song, still) {
      const [file, cover] = await Promise.all([getFile(song.id), fileCover(song.id).catch(() => null)])
      if (!still()) return
      if (!file) throw new Error(`“${song.title}” is no longer stored here. Add the file again.`)
      URL.revokeObjectURL(url)
      url = URL.createObjectURL(file)
      audio.src = url
      if (navigator.mediaSession) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: song.title, artist: song.artist, album: 'Ri Maps',
          // Shown on the lock screen and in the car
          artwork: [
            ...(cover ? [{ src: cover, sizes: '240x240', type: 'image/jpeg' }] : []),
            ...(location.protocol === 'file:' ? [] : [{ src: `${import.meta.env.BASE_URL}icon-512.png`, sizes: '512x512', type: 'image/png' }]),
          ],
        })
      }
      await audio.play()
    },
    toggle: () => (audio.paused ? void audio.play() : audio.pause()),
    pause: () => audio.pause(),
    stop() {
      audio.pause()
      audio.removeAttribute('src')
      URL.revokeObjectURL(url)
    },
    left: () => (audio.duration ? (audio.duration - audio.currentTime) * 1000 : null),
  }
}

interface YtPlayer {
  loadVideoById: (id: string) => void
  playVideo: () => void
  pauseVideo: () => void
  getPlayerState: () => number
  getDuration: () => number
  getCurrentTime: () => number
  destroy: () => void
}
interface YtApi { Player: new (el: HTMLElement, options: object) => YtPlayer }
declare global {
  interface Window { YT?: YtApi; onYouTubeIframeAPIReady?: () => void }
}
const YT_ENDED = 0
const YT_PLAYING = 1
const YT_PAUSED = 2
const YT_LOADING = 3
const NO_YOUTUBE = 'YouTube’s player didn’t load. Check your connection, or an ad blocker that stops it'

let api: Promise<YtApi> | null = null
/** YouTube's own player code. Asked for early, so that a tap on Play is followed by sound at once. */
export const loadYoutube = (): Promise<YtApi> =>
  (api ??= new Promise<YtApi>((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      api = null
      script.remove()
      reject(new Error(NO_YOUTUBE))
    }
    const timer = setTimeout(fail, 15_000)
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer)
      resolve(window.YT!)
    }
    script.onerror = () => {
      clearTimeout(timer)
      fail()
    }
    script.src = 'https://www.youtube.com/iframe_api'
    document.head.append(script)
  }))

/** YouTube's player, which its rules want in plain sight and at least 200 pixels each way. */
export function youtubeDeck(on: Reports): Deck {
  let open: Promise<YtPlayer> | null = null
  let player: YtPlayer | null = null
  let box: HTMLElement | null = null
  let round = 0

  const close = () => {
    round++
    player?.destroy()
    box?.remove()
    open = player = box = null
  }

  async function make(): Promise<YtPlayer> {
    const mine = round
    const [{ Player }, place] = await Promise.all([loadYoutube(), screen()])
    if (mine !== round) throw new Error(NO_YOUTUBE)
    box = place.appendChild(document.createElement('div'))
    const seat = box.appendChild(document.createElement('div'))
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(NO_YOUTUBE)), 15_000)
      const made = new Player(seat, {
        width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: () => {
            clearTimeout(timer)
            if (mine !== round) return
            player = made
            resolve(made)
          },
          onStateChange: ({ data }: { data: number }) => {
            if (data === YT_ENDED) on.ended()
            else if (data === YT_PLAYING) on.playing(true)
            else if (data === YT_PAUSED) on.playing(false)
          },
          onError: on.refused,
        },
      })
    })
  }

  return {
    async play(song, still) {
      try {
        const yt = await (open ??= make())
        if (!still()) return
        box!.hidden = false
        yt.loadVideoById(song.id)
      } catch (e) {
        if (!still()) return
        close()
        throw e
      }
    },
    toggle: () => ([YT_PLAYING, YT_LOADING].includes(player?.getPlayerState() ?? -1) ? player!.pauseVideo() : player?.playVideo()),
    pause() {
      player?.pauseVideo()
      if (box) box.hidden = true
    },
    stop: close,
    left: () => (player?.getDuration() ? (player.getDuration() - player.getCurrentTime()) * 1000 : null),
  }
}

const SOUNDCLOUD = 'https://w.soundcloud.com'

/** SoundCloud's player. A new song is a new address for its frame. */
export function soundcloudDeck(on: Reports): Deck {
  let frame: HTMLIFrameElement | null = null
  let length = 0
  let at = 0
  let going = false
  let told = false
  const post = (method: string, value: string | null = null) => frame?.contentWindow?.postMessage(JSON.stringify({ method, value }), SOUNDCLOUD)
  const say = (playing: boolean) => {
    told = true
    if (playing !== going) on.playing((going = playing))
  }
  const listen = (e: MessageEvent) => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== SOUNDCLOUD || typeof e.data !== 'string') return
    const { method, value } = parse(e.data)
    if (method === 'ready') {
      // Anything asked before this is lost.
      for (const event of ['play', 'pause', 'finish', 'playProgress', 'error']) post('addEventListener', event)
      post('getDuration')
    } else if (method === 'play') say(true)
    else if (method === 'pause') say(false)
    else if (method === 'error') on.refused()
    else if (method === 'getDuration') length = Number(value) || length
    else if (method === 'playProgress') {
      at = Number(value?.currentPosition) || 0
      // It may have begun before anyone listened. After that, only its own word counts: one of these can trail a pause.
      if (!told) say(true)
    } else if (method === 'finish') {
      going = false
      on.ended()
    }
  }
  const close = () => {
    removeEventListener('message', listen)
    frame?.remove()
    frame = null
    going = false
  }
  return {
    async play(song, still) {
      const place = await screen()
      if (!still()) return
      close()
      frame = document.createElement('iframe')
      frame.title = `${song.title} on SoundCloud`
      frame.allow = 'autoplay'
      length = song.ms
      at = 0
      told = false
      frame.onload = () => post('addEventListener', 'ready')
      const params = new URLSearchParams({ url: `https://api.soundcloud.com/tracks/${song.id.slice(2)}`, auto_play: 'true', hide_related: 'true', show_comments: 'false', show_reposts: 'false', visual: 'true' })
      frame.src = `${SOUNDCLOUD}/player/?${params}`
      addEventListener('message', listen)
      place.append(frame)
    },
    toggle: () => post('toggle'),
    pause: close,
    stop: close,
    left: () => (frame ? Math.max(0, length - at) : null),
  }
}

export const DECKS: Record<Source, (on: Reports) => Deck> = { file: fileDeck, youtube: youtubeDeck, soundcloud: soundcloudDeck }
