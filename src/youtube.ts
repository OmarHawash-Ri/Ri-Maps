/**
 * Public YouTube playlists, read with the app's own free YouTube Data API key: nobody using the app signs in.
 * Unlike a pasted link's title, this gives every song's length, so a trip can be counted exactly.
 */
import type { Track } from './engine'

const KEY: string = import.meta.env.VITE_YOUTUBE_KEY ?? ''
export const canRead = KEY !== ''
const MAX_SONGS = 200
/** YouTube takes at most this many videos in one made-up playlist. */
const MAX_PLAY = 50

/** "PT1H2M3S" in milliseconds. Live streams say "P0D", which is nothing. */
export function isoMs(text: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(text)
  if (!m) return 0
  const [d, h, min, s] = m.slice(1).map((n) => Number(n ?? 0))
  return (((d * 24 + h) * 60 + min) * 60 + s) * 1000
}

export const listIdOf = (url: string) => new URL(url).searchParams.get('list') ?? ''

/** A link that opens YouTube playing exactly these songs, with nothing to sign in to. */
export const tripUrl = (songs: { id: string }[]) =>
  `https://www.youtube.com/watch_videos?video_ids=${songs.slice(0, MAX_PLAY).map((s) => s.id).join(',')}`

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key: KEY })}`)
  if (res.status === 404) throw new Error('YouTube couldn’t open that playlist. Check that it isn’t private')
  if (!res.ok) {
    const why = await res.json().then((e) => String(e?.error?.errors?.[0]?.reason ?? ''), () => '')
    if (/quota|limit/i.test(why)) throw new Error('Too many YouTube playlists were read today. Try again tomorrow')
    throw new Error('YouTube isn’t answering right now. Try again later')
  }
  return res.json() as Promise<T>
}

type Thumbs = { thumbnails?: { medium?: { url: string } } }
interface Page<T> { items?: T[]; nextPageToken?: string }

/** Its name and cover. YouTube's link previews refuse to tell these for some public playlists, so they aren't used here. */
export async function playlistAbout(listId: string): Promise<{ name?: string; image?: string }> {
  const { items } = await get<Page<{ snippet: Thumbs & { title: string } }>>('playlists', { part: 'snippet', id: listId })
  return { name: items?.[0]?.snippet.title, image: items?.[0]?.snippet.thumbnails?.medium?.url }
}

export async function playlistTracks(listId: string): Promise<Track[]> {
  const ids: string[] = []
  let pageToken = ''
  do {
    const page = await get<Page<{ contentDetails: { videoId: string } }>>('playlistItems', { part: 'contentDetails', playlistId: listId, maxResults: '50', pageToken })
    ids.push(...(page.items ?? []).map((i) => i.contentDetails.videoId))
    pageToken = page.nextPageToken ?? ''
  } while (pageToken && ids.length < MAX_SONGS)
  const tracks: Track[] = []
  for (let i = 0; i < ids.length; i += 50) {
    const page = await get<Page<{ id: string; snippet: Thumbs & { title: string; channelTitle: string }; contentDetails: { duration: string }; status?: { embeddable?: boolean } }>>('videos', { part: 'snippet,contentDetails,status', id: ids.slice(i, i + 50).join(',') })
    for (const v of page.items ?? []) {
      const ms = isoMs(v.contentDetails.duration)
      if (!ms) continue
      const song: Track = { id: v.id, title: v.snippet.title, artist: v.snippet.channelTitle.replace(/ - Topic$/, ''), ms, url: `https://www.youtube.com/watch?v=${v.id}`, image: v.snippet.thumbnails?.medium?.url }
      tracks.push(v.status?.embeddable === false ? { ...song, away: true } : song)
    }
  }
  return tracks
}

export interface ChannelList { id: string; name: string; count: number; image?: string }

/** The handle or channel ID in a channel link or "@name", else null. */
export function channelOf(text: string): { forHandle: string } | { id: string } | null {
  const t = text.trim()
  const handle = /^(?:https:\/\/(?:www\.|m\.|music\.)?youtube\.com\/)?@([\w.-]{3,})\/?(?:[?/]\S*)?$/.exec(t)?.[1]
  if (handle) return { forHandle: handle }
  const id = /youtube\.com\/channel\/(UC[\w-]{20,})/.exec(t)?.[1]
  return id ? { id } : null
}

export async function channelPlaylists(channel: { forHandle: string } | { id: string }): Promise<ChannelList[]> {
  let id = 'id' in channel ? channel.id : ''
  if ('forHandle' in channel) id = (await get<Page<{ id: string }>>('channels', { part: 'id', forHandle: channel.forHandle })).items?.[0]?.id ?? ''
  if (!id) throw new Error('No YouTube channel has that name')
  const page = await get<Page<{ id: string; snippet: Thumbs & { title: string }; contentDetails: { itemCount: number } }>>('playlists', { part: 'snippet,contentDetails', channelId: id, maxResults: '50' })
  return (page.items ?? []).map((p) => ({ id: p.id, name: p.snippet.title, count: p.contentDetails.itemCount, image: p.snippet.thumbnails?.medium?.url }))
}
