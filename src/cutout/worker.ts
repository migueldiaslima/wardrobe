import * as ort from 'onnxruntime-web/webgpu'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import { boxOf, centre, finish, lay, mainParts, median3, resample, type Plane, type Rect } from './mask'

// Cuts him or a piece out of a photo. Runs in a worker, so the page stays smooth. Nothing leaves the device.
// The model is U2-Net small (Qin et al., Apache 2.0). It sees 320 by 320 pixels, so it looks several times: at the whole
// photo, at the body, and at each foot. Light shoes on a light floor are lost otherwise.

export type Job = { id: number; model: string } & (
  | { kind: 'person' | 'piece' | 'shoes'; photo: Blob }
  /** Frames that follow each other, from one clip. Gives rough masks */
  | { kind: 'masks'; frames: Blob[] }
  /** All masks of a turn in order. Gives calm ones and where to cut every frame */
  | { kind: 'calm'; masks: Uint8Array[]; w: number; h: number }
  /** Some frames of a turn, with their calm masks and where to cut */
  | { kind: 'frames'; frames: Blob[]; masks: Uint8Array[]; parts: Rect[]; w: number })
export interface Done { blobs: Blob[]; masks: Uint8Array[]; parts: Rect[]; w: number; h: number }
export type Answer = { id: number } & ({ done: Done; with?: string } | { progress: 1 } | { error: string })

/** Every picture of him has this shape: feet at the same height, body in the middle, the same size. */
export const STILL = { w: 800, h: 1776 }, FRAME = { w: 540, h: 1200 }
/** Of the height of the picture: how tall he is, and how far his soles are from the lower edge */
const TALL = 0.982, SOLE = 0.007, TURN_TALL = 0.945
/** Below this there is no hair any more, of the height of the picture */
const HAIR = 0.17
const PIECE = 720
const N = 320

ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href }
ort.env.wasm.numThreads = 1
type Model = { s: ort.InferenceSession; fast: boolean; with: string }
let model: Promise<Model> | undefined

async function run(s: ort.InferenceSession, t: Float32Array): Promise<Float32Array> {
  const input = new ort.Tensor('float32', t, [1, 3, N, N]), out = await s.run({ [s.inputNames[0]]: input }, [s.outputNames[0]])
  const y = Float32Array.from(out[s.outputNames[0]].data as Float32Array)
  input.dispose()
  return y
}

/** Points of a test picture, a dark oval on white, that must come out as 1 and as 0. Some graphics chips calculate wrong. */
const OVAL: [number, number, 0 | 1][] = [[160, 60, 1], [160, 100, 1], [160, 170, 1], [160, 240, 1], [160, 284, 1], [118, 170, 1], [202, 170, 1], [130, 90, 1], [105, 170, 0], [215, 170, 0], [20, 20, 0], [300, 300, 0], [60, 170, 0], [260, 170, 0]]
async function error(s: ort.InferenceSession): Promise<number> {
  const t = Float32Array.from({ length: 3 * N * N }, (_, i) => { const x = i % N, y = Math.floor(i / N) % N; return ((x - 160) / 50) ** 2 + ((y - 170) / 120) ** 2 < 1 ? -1.5 : 1.5 })
  const y = await run(s, t)
  return Math.max(...OVAL.map(([a, b, v]) => { const e = Math.abs(y[b * N + a] - v); return Number.isFinite(e) ? e : 9 }))
}

/** On the graphics chip where that works, up to 50 times faster. Else on the processor, and it says why. */
const load = (url: string, slow = ''): Promise<Model> => (model ??= (async () => {
  let why = slow
  const start = performance.now()
  if (!why) try {
    if (!('gpu' in navigator)) throw new Error('this browser does not offer it')
    const s = await ort.InferenceSession.create(url, { executionProviders: ['webgpu'], graphOptimizationLevel: 'all' }), off = await error(s)
    if (off < 0.1) return { s, fast: true, with: 'Uses the graphics chip' }
    why = `wrong by ${off.toFixed(2)} in the test`
    await s.release()
  } catch (e) { why = (e as Error).message.slice(0, 160) }
  console.warn(`Cutouts without the graphics chip after ${Math.round(performance.now() - start)} ms: ${why}`)
  return { s: await ort.InferenceSession.create(url, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }), fast: false, with: `Uses the processor, not the graphics chip: ${why}` }
})().catch(e => { model = undefined; throw e }))

const canvas = (w: number, h: number) => {
  const c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true })!
  x.imageSmoothingQuality = 'high'
  return { c, x }
}
const eye = canvas(N, N)

/** What the model finds in one part of the picture. */
async function see(s: ort.InferenceSession, im: ImageBitmap, r: Rect): Promise<Plane> {
  eye.x.fillStyle = '#fff'
  eye.x.fillRect(0, 0, N, N)
  eye.x.drawImage(im, r.x, r.y, r.w, r.h, 0, 0, N, N)
  const d = eye.x.getImageData(0, 0, N, N).data, t = new Float32Array(3 * N * N)
  let top = 1
  for (let i = 0; i < d.length; i++) if ((i & 3) < 3 && d[i] > top) top = d[i]
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) t[c * N * N + i] = (d[4 * i + c] / top - [0.485, 0.456, 0.406][c]) / [0.229, 0.224, 0.225][c]
  const y = await run(s, t)
  let lo = Infinity, hi = -Infinity
  for (const v of y) { if (v < lo) lo = v; if (v > hi) hi = v }
  return y.map(v => (v - lo) / (hi - lo || 1))
}

const clip = (r: Rect, w: number, h: number): Rect => {
  const x = Math.max(0, r.x), y = Math.max(0, r.y)
  return { x, y, w: Math.min(w, r.x + r.w) - x, h: Math.min(h, r.y + r.h) - y }
}

/** The rough mask of a whole photo, `k` times smaller than it. `near` is where he was a moment ago. */
async function rough(s: ort.InferenceSession, im: ImageBitmap, k: number, feet: boolean, near?: Rect): Promise<{ m: Plane; w: number; h: number; box: Rect }> {
  const w = Math.round(im.width * k), h = Math.round(im.height * k), all: Rect = { x: 0, y: 0, w: im.width, h: im.height }
  const small = (r: Rect): Rect => ({ x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k })
  let part = near
  if (!part) {
    const b = boxOf(await see(s, im, all), N, N, 0.3)
    if (!b) throw new Error('Nothing found in this photo.')
    const x = (b.x0 / N) * im.width, y = (b.y0 / N) * im.height, bw = ((b.x1 - b.x0) / N) * im.width, bh = ((b.y1 - b.y0) / N) * im.height, p = 0.06 * Math.max(bw, bh)
    part = clip({ x: x - p, y: y - p, w: bw + 2 * p, h: bh + 2 * p }, im.width, im.height)
  }
  const m = new Float32Array(w * h)
  lay(m, w, h, await see(s, im, part), N, N, small(part))
  if (feet) {
    const b = boxOf(m, w, h)
    if (b) {
      const tall = (b.y1 - b.y0) / k, sole = b.y1 / k, l = boxOf(m, w, h, 0.5, Math.max(0, Math.round(b.y1 - 0.12 * (b.y1 - b.y0)))), mid = l ? (l.x0 + l.x1) / 2 / k : im.width / 2
      for (const [from, to, dx, wide] of [[-0.17, 0.1, 0, 0.36], [-0.1, 0.08, -0.09, 0.22], [-0.1, 0.08, 0.09, 0.22]]) {
        const r = clip({ x: mid + (dx - wide / 2) * tall, y: sole + from * tall, w: wide * tall, h: (to - from) * tall }, im.width, im.height)
        if (r.w > 8 && r.h > 8) lay(m, w, h, await see(s, im, r), N, N, small(r), true)
      }
    }
  }
  return { m, w, h, box: part }
}

const NONE = { blobs: [], masks: [], parts: [] }
const webp = async (c: OffscreenCanvas, quality: number) => c.convertToBlob({ type: 'image/webp', quality })

/** Draws a part of a photo at its final size and gives it the finished edge. */
async function cut(im: ImageBitmap, m: Plane, mw: number, mh: number, part: Rect, w: number, h: number, r: number, quality: number, crisp?: number): Promise<Blob> {
  const { c, x } = canvas(w, h), f = w / part.w
  x.drawImage(im, -part.x * f, -part.y * f, im.width * f, im.height * f)
  const k = mw / im.width, img = x.getImageData(0, 0, w, h)
  finish(img.data, w, h, resample(m, mw, mh, { x: part.x * k, y: part.y * k, w: part.w * k, h: part.h * k }, w, h), r, crisp)
  x.putImageData(img, 0, 0)
  return webp(c, quality)
}

async function person(s: ort.InferenceSession, im: ImageBitmap): Promise<Done> {
  const k = 480 / im.width, r = await rough(s, im, k, true), m = mainParts(r.m, r.w, r.h), b = boxOf(m, r.w, r.h)
  if (!b) throw new Error('No person found in this photo.')
  const { w, h } = STILL, high = (b.y1 - b.y0) / k / TALL, wide = (high * w) / h
  const part = { x: centre(m, r.w, r.h) / k - wide / 2, y: b.y1 / k - high * (1 - SOLE), w: wide, h: high }
  return { ...NONE, blobs: [await cut(im, m, r.w, r.h, part, w, h, 16, 0.86, HAIR * h)], w, h }
}

/** A piece fills its picture. A soft shadow is painted in, so nothing has to be filtered while he scrolls. */
async function piece(s: ort.InferenceSession, im: ImageBitmap, shoes: boolean): Promise<Done> {
  const k = 400 / Math.max(im.width, im.height), r = await rough(s, im, k, false), m = mainParts(r.m, r.w, r.h, 0.06, !shoes), b = boxOf(m, r.w, r.h)
  if (!b) throw new Error('No piece found in this photo.')
  const pad = 0.02 * Math.max(b.x1 - b.x0, b.y1 - b.y0), part = { x: (b.x0 - pad) / k, y: (b.y0 - pad) / k, w: (b.x1 - b.x0 + 2 * pad) / k, h: (b.y1 - b.y0 + 2 * pad) / k }
  const f = Math.min(2, PIECE / Math.max(part.w, part.h)), w = 2 * Math.round((part.w * f) / 2), h = 2 * Math.round((part.h * f) / 2)
  const clean = await createImageBitmap(await cut(im, m, r.w, r.h, part, w, h, Math.max(6, Math.round(h / 90)), 0.95))
  const edge = Math.round(0.07 * Math.max(w, h)), { c, x } = canvas(w + 2 * edge, h + 2 * edge)
  x.filter = `blur(${Math.round(edge * 0.34)}px) brightness(0)`
  x.globalAlpha = 0.34
  x.drawImage(clean, edge + edge * 0.18, edge + edge * 0.42)
  x.filter = 'none'
  x.globalAlpha = 1
  x.drawImage(clean, edge, edge)
  clean.close()
  return { ...NONE, blobs: [await webp(c, 0.86)], w: c.width, h: c.height }
}

/** Rough masks of frames that follow each other. The first one is looked at afresh, after that he is close to where he was. */
async function masks(s: ort.InferenceSession, blobs: Blob[], tell: () => void): Promise<Done> {
  const masks: Uint8Array[] = []
  let near: Rect | undefined, w = 0, h = 0
  for (const f of blobs) {
    const im = await createImageBitmap(f), k = 360 / im.width, r = await rough(s, im, k, true, near), b = boxOf(r.m, r.w, r.h)
    ;({ w, h } = r)
    if (b) { const p = 0.07 * (b.y1 - b.y0); near = clip({ x: (b.x0 - p) / k, y: (b.y0 - p) / k, w: (b.x1 - b.x0 + 2 * p) / k, h: (b.y1 - b.y0 + 2 * p) / k }, im.width, im.height) }
    masks.push(Uint8Array.from(r.m, a => a * 255))
    im.close()
    tell()
  }
  return { ...NONE, masks, w, h }
}

/** One frame of flicker goes, and every frame is cut the same size, standing on one spot, his body in the middle. */
function calm({ masks, w, h }: Extract<Job, { kind: 'calm' }>): Done {
  const n = masks.length, next = masks.map((m, i) => mainParts(Float32Array.from(median3(masks[(i + n - 1) % n], m, masks[(i + 1) % n]), a => a / 255), w, h))
  const mids = next.map(m => centre(m, w, h)), first = boxOf(next[0], w, h)
  if (!first) throw new Error('No person found in this turn.')
  const high = (first.y1 - first.y0) / TURN_TALL, wide = (high * FRAME.w) / FRAME.h
  const parts = next.map((_, i) => ({ x: [-2, -1, 0, 1, 2].reduce((sum, d) => sum + mids[(i + d + n) % n], 0) / 5 - wide / 2, y: first.y1 - high * (1 - SOLE), w: wide, h: high }))
  return { ...NONE, masks: next.map(m => Uint8Array.from(m, a => a * 255)), parts, w, h }
}

/** Cuts frames of a turn. `parts` is counted in pixels of the masks. */
async function frames({ frames, masks, parts, w }: Extract<Job, { kind: 'frames' }>, tell: () => void): Promise<Done> {
  const blobs: Blob[] = []
  for (const [i, f] of frames.entries()) {
    const im = await createImageBitmap(f), k = w / im.width, p = parts[i], m = Float32Array.from(masks[i], a => a / 255)
    blobs.push(await cut(im, m, w, m.length / w, { x: p.x / k, y: p.y / k, w: p.w / k, h: p.h / k }, FRAME.w, FRAME.h, 10, 0.8, HAIR * FRAME.h))
    im.close()
    tell()
  }
  return { ...NONE, blobs, w: FRAME.w, h: FRAME.h }
}

const reply = (a: Answer) => (self as unknown as { postMessage(a: Answer): void }).postMessage(a)
let line: Promise<unknown> = Promise.resolve()
self.onmessage = (e: MessageEvent<Job>) => {
  const j = e.data
  line = line.then(async () => {
    const tell = () => reply({ id: j.id, progress: 1 })
    try {
      if (j.kind === 'calm') return reply({ id: j.id, done: calm(j) })
      if (j.kind === 'frames') return reply({ id: j.id, done: await frames(j, tell) })
      const work = async ({ s }: Model): Promise<Done> => {
        if (j.kind === 'masks') return masks(s, j.frames, tell)
        const im = await createImageBitmap(j.photo)
        try { return await (j.kind === 'person' ? person(s, im) : piece(s, im, j.kind === 'shoes')) } finally { im.close() }
      }
      const m = await load(j.model)
      let done: Done
      try { done = await work(m) } catch (e) {
        // The chip may stop halfway, when the phone needs it for something else. Once more without it
        if (!m.fast || /found in this/.test((e as Error).message)) throw e
        model = undefined
        done = await work(await load(j.model, `stopped, ${(e as Error).message.slice(0, 160)}`))
      }
      reply({ id: j.id, done, with: (await load(j.model)).with })
    } catch (err) { reply({ id: j.id, error: (err as Error).message || 'This photo could not be cut out.' }) }
  })
}
