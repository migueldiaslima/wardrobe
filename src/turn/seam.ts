import type { Pack } from './pack'
import { greyBlur } from './pick'

// A generated clip often reaches its end pose, drifts a little to the side and only then lands on the end photo.
// Where two clips meet that shows as a hop. This leaves out the drift and slides the last frames onto the next clip.

const W = 180, H = 320
/** Frames at the end of a clip that may be left out */
const TAIL = 8
/** Frames that share the sideways slide */
const RAMP = 10
/** Below this difference two frames are the same picture. One step of a turn is about 4 */
const SAME = 1.5
/** Furthest slide, in small pixels: a tenth of the width */
const REACH = 18

/** Mean difference when `a` is moved `dx` to the right. The outer edge does not count, so every dx compares the same area. */
export function moved(a: Float32Array, b: Float32Array, dx: number, w = W, h = H, edge = REACH): number {
  let sum = 0
  for (let y = 0; y < h; y++) for (let x = edge; x < w - edge; x++) sum += Math.abs(a[y * w + x - dx] - b[y * w + x])
  return sum / (h * (w - 2 * edge))
}

/** How many of the last frames to leave out. gaps[i] = difference between tail frame i and the first frame of the next clip. */
export function cutAfter(gaps: number[]): number {
  let last = gaps.length - 1
  // Frames that already are the next photo would hide a hop just before them
  while (last > 0 && gaps[last] < SAME) last--
  const tail = gaps.slice(0, last + 1), best = tail.indexOf(Math.min(...tail))
  // Only for a clear gain: fewer frames also means bigger steps
  return gaps.length - 1 - (gaps[best] < 0.75 * gaps[last] ? best : last)
}

/** The slide that fits best, as a part of the width. Zero when it helps little. */
export function slideOf(a: Float32Array, b: Float32Array, w = W, h = H, edge = REACH): number {
  const all = Array.from({ length: 2 * edge + 1 }, (_, i) => moved(a, b, i - edge, w, h, edge))
  const i = all.indexOf(Math.min(...all)), dx = i - edge
  return Math.abs(dx) > 1 && all[i] < 0.85 * all[edge] ? dx / w : 0
}

export interface Joined {
  /** Per clip, in turning order */
  counts: number[]
  frames: Blob[]
  /** Per frame, as a part of the width. Positive = to the right */
  slide: number[]
}

export const plain = (packs: Pack[]): Joined => {
  const frames = packs.flatMap(p => p.frames)
  return { counts: packs.map(p => p.frames.length), frames, slide: frames.map(() => 0) }
}

/** All frames of a full turn with quiet seams. If anything fails, the frames as they are. */
export async function join(packs: Pack[]): Promise<Joined> {
  try {
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const ctx = c.getContext('2d', { alpha: false, willReadFrequently: true })!
    const small = async (f: Blob) => {
      const b = await createImageBitmap(f)
      ctx.drawImage(b, 0, 0, W, H)
      b.close()
      return greyBlur(ctx.getImageData(0, 0, W, H).data, W, H)
    }
    const heads: Float32Array[] = []
    for (const p of packs) heads.push(await small(p.frames[0]))
    const out: Joined = { counts: [], frames: [], slide: [] }
    for (const [i, { frames }] of packs.entries()) {
      const next = heads[(i + 1) % packs.length], tail: Float32Array[] = []
      for (const f of frames.slice(-Math.min(TAIL, frames.length >> 2) || frames.length)) tail.push(await small(f))
      const cut = cutAfter(tail.map(t => moved(t, next, 0)))
      const count = frames.length - cut, slide = slideOf(tail[tail.length - 1 - cut], next)
      out.counts.push(count)
      out.frames.push(...frames.slice(0, count))
      for (let f = 0; f < count; f++) out.slide.push(slide * Math.max(0, 1 - (count - 1 - f) / RAMP))
    }
    return out
  } catch (e) {
    console.warn('Turn:', e)
    return plain(packs)
  }
}

/** Draws a frame with its slide. The strip that comes free shows the same frame unmoved: plain wall. */
export function drawFrame(canvas: HTMLCanvasElement, b: ImageBitmap, slide: number): void {
  const ctx = canvas.getContext('2d', { alpha: false })!, { width: w, height: h } = canvas
  ctx.drawImage(b, 0, 0, w, h)
  if (slide) ctx.drawImage(b, slide * w, 0, w, h)
}
