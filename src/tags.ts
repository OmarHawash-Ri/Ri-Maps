/** The genres ID3 files may give as a number. */
const NUMBERED =
  'Blues,Classic Rock,Country,Dance,Disco,Funk,Grunge,Hip-Hop,Jazz,Metal,New Age,Oldies,Other,Pop,R&B,Rap,Reggae,Rock,Techno,Industrial,Alternative,Ska,Death Metal,Pranks,Soundtrack,Euro-Techno,Ambient,Trip-Hop,Vocal,Jazz+Funk,Fusion,Trance,Classical,Instrumental,Acid,House,Game,Sound Clip,Gospel,Noise,Alternative Rock,Bass,Soul,Punk,Space,Meditative,Instrumental Pop,Instrumental Rock,Ethnic,Gothic'.split(',')

export interface Tags { title?: string; artist?: string; genre?: string }

const synchsafe = (d: DataView, at: number) =>
  (d.getUint8(at) << 21) | (d.getUint8(at + 1) << 14) | (d.getUint8(at + 2) << 7) | d.getUint8(at + 3)

/** Reads title, artist and genre from the ID3v2.3 or v2.4 tag at the start of an MP3. */
export function readTags(buffer: ArrayBuffer): Tags {
  const tags: Tags = {}
  if (buffer.byteLength < 10) return tags
  const data = new DataView(buffer)
  const version = data.getUint8(3)
  if (new TextDecoder('latin1').decode(buffer.slice(0, 3)) !== 'ID3' || version < 3 || version > 4) return tags
  const end = Math.min(buffer.byteLength, 10 + synchsafe(data, 6))
  let at = 10
  if (data.getUint8(5) & 0x40) at += version === 4 ? synchsafe(data, 10) : data.getUint32(10) + 4 // extended header
  while (at + 10 < end) {
    const id = new TextDecoder('latin1').decode(buffer.slice(at, at + 4))
    const size = version === 4 ? synchsafe(data, at + 4) : data.getUint32(at + 4)
    if (!/^[A-Z0-9]{4}$/.test(id) || size < 1 || at + 10 + size > end) break
    if (id === 'TIT2' || id === 'TPE1' || id === 'TCON') {
      const encoding = ['latin1', 'utf-16', 'utf-16be', 'utf-8'][data.getUint8(at + 10)] ?? 'utf-8'
      const text = new TextDecoder(encoding).decode(buffer.slice(at + 11, at + 10 + size)).split('\0')[0].trim()
      if (id === 'TIT2') tags.title = text || undefined
      else if (id === 'TPE1') tags.artist = text || undefined
      else tags.genre = genreName(text)
    }
    at += 10 + size
  }
  return tags
}

export function genreName(text: string): string | undefined {
  const [, number, rest] = /^\(?(\d+)?\)?(.*)$/.exec(text) ?? []
  return rest?.trim() || (number ? NUMBERED[Number(number)] : undefined) || undefined
}
