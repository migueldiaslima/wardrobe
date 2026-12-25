import type { Leg } from '../types'
import { readPack } from './pack'
import { drawFrame, join } from './seam'

// A finished turn as one ordinary video, to send to somebody or keep. The browser records it while it plays once.

/** Frames per second. A half turn has 40 frames, so a full turn takes about 7 seconds */
const FPS = 12
const BITS = 12_000_000
/** The first and the last frame stay a moment, so a recorder that starts late loses nothing */
const HOLD = 400
const TYPES = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

export async function legsToVideo(legs: Leg[], onProgress?: (done: number) => void): Promise<Blob> {
  const type = typeof MediaRecorder === 'undefined' ? undefined : TYPES.find(t => MediaRecorder.isTypeSupported(t))
  if (!type || !legs.length) throw new Error('This browser cannot make a video of the turn.')
  const packs = await Promise.all(legs.map(l => readPack(l.frames)))
  // Ends on the first frame, so the circle is closed
  const all = await join(packs)
  const frames = [...all.frames, all.frames[0]]
  const c = document.createElement('canvas')
  // Video needs even sizes
  c.width = packs[0].width & ~1
  c.height = packs[0].height & ~1
  const draw = (b: ImageBitmap, i: number) => { drawFrame(c, b, all.slide[i] ?? 0); b.close() }
  draw(await createImageBitmap(frames[0]), 0)

  const stream = c.captureStream(), parts: Blob[] = []
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: BITS })
  rec.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
  const ended = new Promise<void>((ok, no) => {
    rec.onstop = () => ok()
    rec.onerror = () => no(new Error('The video could not be recorded. Try again.'))
  })
  ended.catch(() => undefined)
  try {
    rec.start()
    await sleep(HOLD)
    let at = performance.now()
    for (const [i, f] of frames.entries()) {
      if (document.hidden) throw new Error('Keep the app open while it makes the video. Try again.')
      const next = await createImageBitmap(f)
      await sleep(Math.max(0, at - performance.now()))
      draw(next, i)
      // A slow phone makes a longer video, never one with frames missing
      at = Math.max(at, performance.now()) + 1000 / FPS
      onProgress?.((i + 1) / frames.length)
    }
    await sleep(HOLD)
  } finally {
    if (rec.state !== 'inactive') rec.stop()
    stream.getTracks().forEach(t => t.stop())
  }
  await ended
  const video = new Blob(parts, { type: type.split(';')[0] })
  if (!video.size) throw new Error('The video could not be recorded. Try again.')
  return video
}
