// The frames of one stretch of a turn in one file. All numbers are little endian.
//
//   0  4 bytes  "WTRN"
//   4  1 byte   version, now 1
//   5  1 byte   picture type: 0 = webp, 1 = jpeg
//   6  2 bytes  number of frames
//   8  2 bytes  width of every frame
//  10  2 bytes  height of every frame
//  12  4 bytes  size of frame 0, then of frame 1, and so on
//      ...      the pictures, back to back, in turning order
//
// Reading takes slices of the blob, so the pictures stay on disk until one is shown.

export const PACK_TYPE = 'application/x-wardrobe-turn'
const VERSION = 1, HEAD = 12
const KINDS = ['image/webp', 'image/jpeg']

export interface Pack { width: number; height: number; frames: Blob[] }

export function packFrames({ width, height, frames }: Pack): Blob {
  const kind = KINDS.indexOf(frames[0]?.type)
  if (kind < 0 || frames.some(f => f.type !== frames[0].type)) throw new Error('A turn needs webp or jpeg frames, all of one type.')
  const head = new DataView(new ArrayBuffer(HEAD + 4 * frames.length))
  ;[...'WTRN'].forEach((c, i) => head.setUint8(i, c.charCodeAt(0)))
  head.setUint8(4, VERSION)
  head.setUint8(5, kind)
  head.setUint16(6, frames.length, true)
  head.setUint16(8, width, true)
  head.setUint16(10, height, true)
  frames.forEach((f, i) => head.setUint32(HEAD + 4 * i, f.size, true))
  return new Blob([head.buffer, ...frames], { type: PACK_TYPE })
}

/** Checks everything before it returns: whatever is not a complete pack ends in an error a person can read. */
export async function readPack(blob: Blob): Promise<Pack> {
  const head = new DataView(await blob.slice(0, HEAD).arrayBuffer())
  if (head.byteLength < HEAD || head.getUint32(0) !== 0x5754524e) throw new Error('This file is not a turn.')
  if (head.getUint8(4) !== VERSION) throw new Error('This turn was made by a newer version of the app. Reload the app.')
  const type = KINDS[head.getUint8(5)]
  const count = head.getUint16(6, true), width = head.getUint16(8, true), height = head.getUint16(10, true)
  const start = HEAD + 4 * count
  const sizes = new DataView(await blob.slice(HEAD, start).arrayBuffer())
  const damaged = () => new Error('This turn is damaged. Make it again.')
  if (!type || !count || !width || !height || sizes.byteLength !== 4 * count) throw damaged()
  const frames: Blob[] = []
  let at = start
  for (let i = 0; i < count; i++) {
    const size = sizes.getUint32(4 * i, true)
    if (!size) throw damaged()
    frames.push(blob.slice(at, at + size, type))
    at += size
  }
  if (at !== blob.size) throw damaged()
  return { width, height, frames }
}
