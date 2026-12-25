import type { Track } from './engine'
import { readTags } from './tags'

/** Audio files the traveller added, kept in this browser or app so they survive a restart. */
interface Stored extends Track { file: Blob }

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('ri-maps', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('songs', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('songs', mode)
      const req = work(tx.objectStore('songs'))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = tx.onabort = () => reject(tx.error ?? req.error)
    })
  } finally {
    db.close()
  }
}

export function parseName(fileName: string): { title: string; artist: string } {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^\d{1,3}[\s.-]+(?=\D)/, '').trim()
  const [artist, ...rest] = base.split(' - ')
  return rest.length ? { title: rest.join(' - ').trim(), artist: artist.trim() } : { title: base, artist: '' }
}

function readLength(file: File): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio()
    const url = URL.createObjectURL(file)
    const done = (ms: number) => {
      clearTimeout(timer)
      audio.removeAttribute('src')
      URL.revokeObjectURL(url)
      resolve(ms)
    }
    const timer = setTimeout(() => done(0), 10_000)
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration * 1000 : 0)
    audio.onerror = () => done(0)
    audio.src = url
  })
}

export async function listFiles(): Promise<Track[]> {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const out: Track[] = []
      const req = db.transaction('songs').objectStore('songs').openCursor()
      req.onsuccess = () => {
        const cursor = req.result
        if (!cursor) return resolve(out.sort((a, b) => a.title.localeCompare(b.title)))
        const { id, title, artist, ms, genre } = cursor.value as Stored
        out.push({ id, title, artist, ms, genre })
        cursor.continue()
      }
      req.onerror = () => reject(req.error)
    })
  } finally {
    db.close()
  }
}

/** Returns the names of files that could not be added. */
export async function addFiles(files: File[]): Promise<string[]> {
  const failed: string[] = []
  for (const file of files) {
    const ms = await readLength(file)
    if (!ms) {
      failed.push(file.name)
      continue
    }
    const named = parseName(file.name)
    const tags = readTags(await file.slice(0, 512 * 1024).arrayBuffer())
    const song: Stored = {
      id: `file:${file.name}:${file.size}`,
      title: tags.title ?? named.title,
      artist: tags.artist ?? named.artist,
      genre: tags.genre,
      ms,
      file,
    }
    try {
      await run('readwrite', (s) => s.put(song))
    } catch {
      throw new Error('There is no room left to store more songs here.')
    }
  }
  return failed
}

export const getFile = async (id: string): Promise<Blob | undefined> =>
  (await run<Stored | undefined>('readonly', (s) => s.get(id)))?.file
export const clearFiles = () => run('readwrite', (s) => s.clear())
