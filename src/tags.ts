/** The genres ID3 files may give as a number. */
const NUMBERED =
  'Blues,Classic Rock,Country,Dance,Disco,Funk,Grunge,Hip-Hop,Jazz,Metal,New Age,Oldies,Other,Pop,R&B,Rap,Reggae,Rock,Techno,Industrial,Alternative,Ska,Death Metal,Pranks,Soundtrack,Euro-Techno,Ambient,Trip-Hop,Vocal,Jazz+Funk,Fusion,Trance,Classical,Instrumental,Acid,House,Game,Sound Clip,Gospel,Noise,Alternative Rock,Bass,Soul,Punk,Space,Meditative,Instrumental Pop,Instrumental Rock,Ethnic,Gothic'.split(',')

export interface Tags { title?: string; artist?: string; genre?: string }

const latin = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes)

/** The cover inside an MP3 or M4A file, from the part of the file given. */
export function readPicture(buffer: ArrayBuffer): Uint8Array<ArrayBuffer> | null {
  const bytes = new Uint8Array(buffer)
  const data = new DataView(buffer)
  const picture = (from: number, to: number) => {
    const isPicture = to <= bytes.length && ((bytes[from] === 0xff && bytes[from + 1] === 0xd8) || latin(bytes.subarray(from + 1, from + 4)) === 'PNG')
    return isPicture ? bytes.slice(from, to) : null
  }
  if (bytes.length > 10 && latin(bytes.subarray(0, 3)) === 'ID3') {
    for (const { id, start, size } of frames(data)) {
      if (id !== 'APIC') continue
      // The words before the picture vary in length and letters, so its own first bytes tell where it begins.
      for (let i = start + 1; i < Math.min(start + size, start + 600); i++) {
        const found = picture(i, start + size)
        if (found) return found
      }
    }
    return null
  }
  // M4A: a box named covr holds one named data, with its size in front and 8 bytes of notes behind.
  for (let i = 4; i < bytes.length - 24; i++) {
    if (bytes[i] !== 0x63 || latin(bytes.subarray(i, i + 4)) !== 'covr' || latin(bytes.subarray(i + 8, i + 12)) !== 'data') continue
    const found = picture(i + 20, i + 4 + data.getUint32(i + 4))
    if (found) return found
  }
  return null
}

const synchsafe = (d: DataView, at: number) =>
  (d.getUint8(at) << 21) | (d.getUint8(at + 1) << 14) | (d.getUint8(at + 2) << 7) | d.getUint8(at + 3)

/** What an ID3v2.3 or v2.4 tag holds, piece by piece. */
function* frames(data: DataView): Generator<{ id: string; start: number; size: number }> {
  const version = data.getUint8(3)
  if (version < 3 || version > 4) return
  const end = Math.min(data.byteLength, 10 + synchsafe(data, 6))
  let at = 10
  if (data.getUint8(5) & 0x40) at += version === 4 ? synchsafe(data, 10) : data.getUint32(10) + 4 // extended header
  while (at + 10 < end) {
    const id = latin(new Uint8Array(data.buffer, at, 4))
    const size = version === 4 ? synchsafe(data, at + 4) : data.getUint32(at + 4)
    if (!/^[A-Z0-9]{4}$/.test(id) || size < 1 || at + 10 + size > end) break
    yield { id, start: at + 10, size }
    at += 10 + size
  }
}

/** Reads title, artist and genre from the tag at the start of an MP3. */
export function readTags(buffer: ArrayBuffer): Tags {
  const tags: Tags = {}
  if (buffer.byteLength < 10 || latin(new Uint8Array(buffer, 0, 3)) !== 'ID3') return tags
  const data = new DataView(buffer)
  for (const { id, start, size } of frames(data)) {
    if (id !== 'TIT2' && id !== 'TPE1' && id !== 'TCON') continue
    const encoding = ['latin1', 'utf-16', 'utf-16be', 'utf-8'][data.getUint8(start)] ?? 'utf-8'
    const text = new TextDecoder(encoding).decode(buffer.slice(start + 1, start + size)).split('\0')[0].trim()
    if (id === 'TIT2') tags.title = text || undefined
    else if (id === 'TPE1') tags.artist = text || undefined
    else tags.genre = genreName(text)
  }
  return tags
}

export function genreName(text: string): string | undefined {
  const [, number, rest] = /^\(?(\d+)?\)?(.*)$/.exec(text) ?? []
  return rest?.trim() || (number ? NUMBERED[Number(number)] : undefined) || undefined
}
