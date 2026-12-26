import type { SavedLook } from '../types'
import { onStoreChange, store } from '../store/store'
import { join } from '../turn/seam'
import { packFrames, readPack } from '../turn/pack'
import type { Answer, Done, Job } from './worker'

// Cutouts of him and of his clothes, made on this device and kept next to the photos. Devices share finished ones through
// Drive, see sync/cuts.ts. They are never in a backup: they can be made again.

const INDEX = 'cut:index', VERSION = 1
export const CUT_VERSION = VERSION
/** What a cutout was made from. Another size means another photo. */
interface Entry { v: number; src: number; w: number; h: number; bad?: string }
type Index = Record<string, Entry>
export type Kind = 'person' | 'piece' | 'shoes' | 'turn'
export interface Cut { blob: Blob; w: number; h: number }

type Without<T> = T extends unknown ? Omit<T, 'id' | 'model'> : never
type Work = Without<Job>
interface Order { work: Work; ok: (d: Done) => void; no: (e: Error) => void; tell?: () => void }
interface Hand { w: Worker; id: number; order?: Order }

/**
 * Workers side by side. Each has its own copy of the model, about 150 MB. With the graphics chip two keep it busy, without it
 * three share the work.
 */
export const HANDS = Math.max(1, Math.min('gpu' in navigator || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 8 ? 2 : 3, Math.floor((navigator.hardwareConcurrency || 2) / 2)))
/** Graphics chip or processor, in words. Known after the first cutout */
export let madeWith: string | undefined
const REST = 30_000
const hands: Hand[] = [], orders: Order[] = []
let last = 0, rest: ReturnType<typeof setTimeout> | undefined

function hire(): Hand {
  const hand: Hand = { w: new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), id: 0 }
  hand.w.onmessage = (e: MessageEvent<Answer>) => {
    const a = e.data, o = hand.order
    if (!o || a.id !== hand.id) return
    if ('progress' in a) return o.tell?.()
    hand.order = undefined
    if ('done' in a) { if (a.with) madeWith = a.with; o.ok(a.done) } else o.no(new Error(a.error))
    next()
  }
  // It did not load, or ran out of memory. Its job fails, the next one gets a new worker
  hand.w.onerror = e => {
    e.preventDefault()
    hand.w.terminate()
    hands.splice(hands.indexOf(hand), 1)
    hand.order?.no(new Error('Cutting out stopped. Try again.'))
    next()
  }
  hands.push(hand)
  return hand
}
function next() {
  clearTimeout(rest)
  while (orders.length) {
    const hand = hands.find(h => !h.order) ?? (hands.length < HANDS ? hire() : undefined)
    if (!hand) return
    const o = hand.order = orders.shift()!
    hand.w.postMessage({ ...o.work, id: hand.id = ++last, model: new URL('./models/u2netp.onnx', document.baseURI).href } as Job)
  }
  // Nothing left to do: the memory goes back
  if (hands.every(h => !h.order)) rest = setTimeout(() => hands.splice(0).forEach(h => h.w.terminate()), REST)
}
const ask = (work: Work, tell?: () => void) => new Promise<Done>((ok, no) => { orders.push({ work, ok, no, tell }); next() })

/** One cutout, not saved. */
export const cutOut = async (kind: Exclude<Kind, 'turn'>, photo: Blob): Promise<Cut> => { const { blobs, w, h } = await ask({ kind, photo }); return { blob: blobs[0], w, h } }

let index: Promise<Index> | undefined
const read = () => (index ??= store.blob(INDEX).then(async b => (b ? JSON.parse(await b.text()) : {})).catch(() => ({})))
/** Several cutouts may finish at once: the list lives in memory and every save writes all of it. */
async function note(key: string, e?: Entry): Promise<void> {
  const all = await read()
  if (e) all[key] = e; else delete all[key]
  await store.saveBlob(new Blob([JSON.stringify(all)], { type: 'application/json' }), INDEX)
}

const at = (key: string) => `cut:${key}`
const told = new Set<(key: string) => void>()
/** Tells when a cutout is ready to use, whoever made it. */
export const onCut = (f: (key: string) => void) => { told.add(f); return () => { told.delete(f) } }
// A new photo or clip under the same key: its cutout no longer counts
onStoreChange(k => {
  if (!/^(look|img):/.test(k)) return
  const turn = k.replace(/:leg-[a-z]+-[a-z]+$/, ':spin')
  void read().then(async all => { for (const x of new Set([k, turn])) if (all[x]) await note(x) })
})
/** Sizes of the two clips tell whether a turn is still the same one. */
const sizeOf = (look: SavedLook) => look.legs.reduce((n, l) => n + l.frames.size, 0)

const fresh = async (key: string, src: number) => { const e = (await read())[key]; return e && e.v === VERSION && e.src === src ? e : undefined }
async function saved(key: string, src: number): Promise<Cut | undefined> {
  const e = await fresh(key, src)
  if (!e || e.bad) return
  const blob = await store.blob(at(key))
  return blob && { blob, w: e.w, h: e.h }
}

/** The cutout under this key, if it was made from something of this size. */
export const savedCut = saved
/** Takes over a cutout another device made. */
export async function adoptCut(key: string, src: number, { blob, w, h }: Cut): Promise<void> {
  await store.saveBlob(blob, at(key))
  await note(key, { v: VERSION, src, w, h })
  told.forEach(f => f(key))
}

/** The saved cutout of a photo, if there is one. */
export async function cutOf(key: string): Promise<Cut | undefined> {
  const photo = await store.blob(key)
  return photo && saved(key, photo.size)
}
export const turnOf = (look: SavedLook): Promise<Cut | undefined> => saved(`${look.key}:spin`, sizeOf(look))

async function keep(key: string, src: number, job: () => Promise<Cut>): Promise<Cut | undefined> {
  const have = await fresh(key, src)
  if (have) return have.bad ? undefined : saved(key, src)
  try {
    const made = await job()
    await store.saveBlob(made.blob, at(key))
    await note(key, { v: VERSION, src, w: made.w, h: made.h })
    told.forEach(f => f(key))
    return made
  } catch (e) {
    // A photo it cannot read is not tried again at every start. A worker that stopped is
    const why = (e as Error).message
    if (/found in this|could not be cut/.test(why)) { await note(key, { v: VERSION, src, w: 0, h: 0, bad: why }); return }
    throw e
  }
}

/** Makes and saves the cutout of a photo, unless it is there. Undefined when nothing was found in it. */
export async function makeCut(key: string, kind: Exclude<Kind, 'turn'>): Promise<Cut | undefined> {
  const photo = await store.blob(key)
  return photo && keep(key, photo.size, () => cutOut(kind, photo))
}

/** The frames of a turn as one pack, standing on one spot, without background. */
export async function makeTurnCut(look: SavedLook, tell?: (p: number) => void): Promise<Cut | undefined> {
  if (!look.legs.length) return
  return keep(`${look.key}:spin`, sizeOf(look), async () => {
    // The end of a clip often drifts. Those frames go first, see turn/seam.ts
    const { frames, counts } = await join(await Promise.all(look.legs.map(l => readPack(l.frames)))), n = frames.length
    let done = 0
    // Finding him takes about four times as long as cutting
    const step = (by: number) => () => tell?.((done += by) / n)
    // Every clip is looked at afresh, and shared out so that all workers have something to do
    let start = 0
    const parts = counts.flatMap(count => {
      const pieces = Math.max(1, Math.round((HANDS * count) / n)), from = start
      start += count
      return Array.from({ length: pieces }, (_, i) => frames.slice(from + Math.round((i * count) / pieces), from + Math.round(((i + 1) * count) / pieces)))
    })
    const found = await Promise.all(parts.map(frames => ask({ kind: 'masks', frames }, step(0.8))))
    const calm = await ask({ kind: 'calm', masks: found.flatMap(f => f.masks), w: found[0].w, h: found[0].h }), size = Math.ceil(n / HANDS)
    const made = await Promise.all(Array.from({ length: HANDS }, (_, i) => [i * size, (i + 1) * size]).map(([a, b]) =>
      ask({ kind: 'frames', frames: frames.slice(a, b), masks: calm.masks.slice(a, b), parts: calm.parts.slice(a, b), w: calm.w }, step(0.2))))
    const { w, h } = made[0]
    return { blob: packFrames({ width: w, height: h, frames: made.flatMap(m => m.blobs) }), w, h }
  })
}

/** Cutouts of photos that are gone go too. */
export async function sweep(alive: Set<string>): Promise<void> {
  for (const key of Object.keys(await read())) if (!alive.has(key.replace(/:spin$/, ''))) { await store.removeBlob(at(key)); await note(key) }
}

