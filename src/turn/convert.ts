import { packFrames } from './pack'
import { difference, greyBlur, pickFrames } from './pick'

// Clip to frames, with a hidden video element that jumps from frame to frame. Everything slow (decoding, webp) runs
// outside the page's own thread, so the page stays usable.

/** Generated clips have 24 frames per second. Another rate still works, only less exactly. */
const FPS = 24
/** Movement is measured between every second frame: as even as with all of them, in half the time */
const EVERY = 2
const WIDTH = 720
/** Bytes per frame that keep a half turn of 40 frames under 2 MB */
const BUDGET = 2_000_000 / 40
const QUALITIES = [0.9, 0.85, 0.8, 0.72, 0.64]
/** Size of the small pictures used to measure movement */
const SMALL = [90, 160] as const

export interface ClipOptions {
  /** Frames to keep. Default: 40 for a clip of 4 s (half a turn), 22 for one of 3 s (a quarter) */
  frames?: number
}

const canvas = (w: number, h: number, willReadFrequently = false) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { alpha: false, willReadFrequently })!
  ctx.imageSmoothingQuality = 'high'
  return { c, ctx }
}

const encode = (c: HTMLCanvasElement, quality: number, type = 'image/webp') => new Promise<Blob>((ok, no) =>
  c.toBlob(b => (b ? ok(b) : no(new Error('This browser could not save a frame.'))), type, quality))

/** Chrome may stop decoding in a tab nobody sees. Wait for the person to come back. */
const seen = () => new Promise<void>(ok => {
  if (!document.hidden) return ok()
  const back = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', back); ok() } }
  document.addEventListener('visibilitychange', back)
})

/** Runs `start` and waits for an event of the video. Rejects when the video fails or nothing happens for a while. */
const until = (video: HTMLVideoElement, event: string, start: () => void) => new Promise<void>((ok, no) => {
  const end = (e?: Error) => {
    clearTimeout(timer)
    video.removeEventListener(event, good)
    video.removeEventListener('error', bad)
    if (e) no(e); else ok()
  }
  const good = () => end(), bad = () => end(new Error('Could not read this clip. Use the mp4 file as it was made.'))
  const timer = setTimeout(() => end(new Error('The clip stopped loading. Try again.')), 15000)
  video.addEventListener(event, good)
  video.addEventListener('error', bad)
  start()
})

async function seek(video: HTMLVideoElement, time: number) {
  for (;;) {
    await seen()
    try { return await until(video, 'seeked', () => { video.currentTime = time }) }
    catch (e) { if (!document.hidden) throw e }
  }
}

/** Cuts a clip into evenly turning frames and packs them into one blob. The first frame matches the start photo. The end photo is the first frame of the next stretch. */
export async function clipToLeg(clip: Blob, onProgress?: (done: number) => void, options: ClipOptions = {}): Promise<Blob> {
  const url = URL.createObjectURL(clip)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  try {
    await until(video, 'loadedmetadata', () => { video.src = url })
    const { videoWidth: vw, videoHeight: vh, duration } = video
    if (!vw || !vh) throw new Error('This file has no picture. Use the mp4 file as it was made.')
    if (!(duration > 0.5 && duration < 30)) throw new Error('This clip has the wrong length. It should take 3 to 10 seconds.')

    // Half a frame further than its start, so rounding never shows the one before
    const go = (frame: number) => seek(video, Math.min((frame + 0.5) / FPS, duration))
    const all = Math.max(2, Math.floor(duration * FPS + 0.01))
    const wantedFrames = options.frames ?? (duration < 3.5 ? 22 : 40)
    const looks = [...Array(Math.ceil((all - 1) / EVERY)).keys()].map(i => i * EVERY).concat(all - 1)
    const jobs = looks.length + Math.min(wantedFrames, all - 1)
    let done = 0
    const step = () => onProgress?.(Math.min(1, ++done / jobs))
    onProgress?.(0)

    // 1. How much moves from frame to frame
    const small = canvas(...SMALL, true)
    const moves: number[] = []
    let before: Float32Array | undefined
    for (const [i, frame] of looks.entries()) {
      await go(frame)
      small.ctx.drawImage(video, 0, 0, ...SMALL)
      const now = greyBlur(small.ctx.getImageData(0, 0, ...SMALL).data, ...SMALL)
      const gap = frame - looks[i - 1]
      if (before) moves.push(...Array(gap).fill(difference(before, now) / gap))
      before = now
      step()
    }

    // 2. Save the chosen frames
    const picks = pickFrames(moves, wantedFrames)
    const width = Math.min(WIDTH, vw), height = Math.round((width * vh) / vw)
    const big = canvas(width, height)
    // One quality for the whole stretch, so the picture does not change its look while it turns
    await go(picks[picks.length >> 1])
    big.ctx.drawImage(video, 0, 0, width, height)
    const type = (await encode(big.c, 0.5)).type
    let quality = QUALITIES[0]
    for (quality of QUALITIES) if ((await encode(big.c, quality, type)).size <= BUDGET) break
    const frames: Blob[] = []
    // The webp of one frame is made while the video looks for the next
    let saving: Promise<unknown> = Promise.resolve()
    for (const [i, p] of picks.entries()) {
      await go(p)
      await saving
      big.ctx.drawImage(video, 0, 0, width, height)
      saving = encode(big.c, quality, type).then(b => { frames[i] = b; step() })
    }
    await saving
    return packFrames({ width, height, frames })
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}
