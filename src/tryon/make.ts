import type { Garment, Pose, SavedLook, Settings } from '../types'
import { GeminiError } from '../gemini/client'
import { store } from '../store/store'
import { shrink } from '../vision/image'
import { OVER, askClip, askPhoto, clipBody, photoBody, readClip, readPhoto, startClip, type Shot } from './google'
import { clipJobs, compact, dropTurn, keepPhoto, keysFor, loadLook, lookKey, saveLeg, setClipJob, type Names } from './looks'
import { TURNS, legKey, legsOf, photoKey } from './parts'
import { people, shotsFor } from './people'
import { PRICE, SECONDS, allow, lacking, pay, stops, type Lacking } from './spend'
import { POSES, clipText, photoText } from './texts'

// Makes looks through the API. Every paid call goes through pay(), which checks permission, key and limit.

const ids = (pieces: Garment[]) => pieces.map(g => g.id)
const namesOf = (pieces: Garment[]): Names => Object.fromEntries(pieces.map(g => [g.id, g.name]))

/** Finds what is saved for these pieces. Without an exact match, a look without the coat counts, and `without` names the coat. */
export async function findLook(pieces: Garment[], settings: Settings): Promise<(SavedLook & { without?: Garment }) | undefined> {
  const first = async (list: Garment[]) => {
    for (const key of await keysFor(ids(list), settings)) { const look = await loadLook(key, settings.turnPhotos); if (look) return look }
  }
  const exact = await first(pieces)
  if (exact) return exact
  const coat = pieces.find(g => g.slot === 'outer')
  if (!coat || pieces.length === 1) return
  const look = await first(pieces.filter(g => g !== coat))
  return look && { ...look, without: coat }
}

/** One paid step at a time, also when the app is open twice. */
let line: Promise<unknown> = Promise.resolve()
function oneByOne<T>(job: () => Promise<T>): Promise<T> {
  if (navigator.locks) return navigator.locks.request('wardrobe-make', job) as Promise<T>
  const next = line.then(job, job)
  line = next.catch(() => undefined)
  return next
}

function keyFor(pieces: Garment[], settings: Settings): string {
  const me = people(settings).front
  if (!me) throw new Error('Add a full-body photo of you from the front in Settings first.')
  if (!pieces.length) throw new Error('Pick pieces first.')
  return lookKey(me, ids(pieces))
}

async function photosOf(pieces: Garment[]): Promise<{ garment: Garment; image: Blob }[]> {
  return Promise.all(pieces.map(async garment => {
    const image = garment.imageId ? await store.blob(garment.imageId) : undefined
    if (!image) throw new Error(`No photo yet: ${garment.name}.`)
    return { garment, image }
  }))
}

async function photo(pieces: Garment[], pose: Pose, settings: Settings, note?: string): Promise<void> {
  await allow(settings, PRICE.photo)
  const key = keyFor(pieces, settings)
  const garments = await photosOf(pieces)
  const shots: Shot[] = []
  if (pose !== 'front') {
    const front = await store.blob(key)
    if (!front) throw new Error('Make the front photo first.')
    shots.push({ role: 'look', image: front })
  }
  for (const [role, id] of shotsFor(pose, settings)) { const image = await store.blob(id); if (image) shots.push({ role, image }) }
  if (!shots.length || (pose === 'front' && shots[0].role !== 'front')) throw new Error('Your front photo is not on this device. Add it again in Settings.')
  const body = await photoBody(photoText(pose, pieces, shots.some(s => s.role === pose), note), shots, garments)
  const made = readPhoto(await pay(settings, PRICE.photo, () => askPhoto(body, settings.geminiKey)))
  await keepPhoto(await compact(made).catch(() => made), key, pose, namesOf(pieces))
}

/** Makes one photo through the API and saves it. The front photo must exist before the others. */
export const makePhoto = (pieces: Garment[], pose: Pose, settings: Settings, note?: string): Promise<void> =>
  oneByOne(() => photo(pieces, pose, settings, note))

const EVERY = 8000
/** No clip is ready sooner, and every question may cost some mobile data */
const FIRST_WAIT = 20_000
/** Longest side of the photos sent for a clip. The clip itself is 1280 high */
const FRAME = 1920
/** How long to keep asking for one clip before giving the phone back. The clip is not lost, the next try asks again. */
const LONG = 12 * 60_000
/** Google sometimes says completed a moment before the video is there. */
const EXTRA = 6
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

const LATER = 'Google is still making this clip. It is paid for: try again later to collect it, at no extra cost.'
const LOST = 'The connection broke while Google makes this clip. It is paid for: try again to collect it, at no extra cost.'

/** Waits for a clip by its id. Undefined when Google does not know it any more, so it must be made again. */
async function collect(leg: string, id: string, key: string, wait = 0): Promise<Blob | undefined> {
  await sleep(wait)
  let empty = 0, misses = 0
  for (const until = Date.now() + LONG; Date.now() < until; await sleep(EVERY)) {
    let data: any, made: Blob | undefined
    try { data = await askClip(id, key); made = await readClip(data, key); misses = 0 } catch (e) {
      const status = e instanceof GeminiError ? e.status : undefined
      if (status === 404 && !data) { await setClipJob(leg); return }
      if (stops(e)) throw e
      // A short gap in the signal is normal on a phone
      if (++misses >= 12) throw new Error(LOST)
      continue
    }
    if (made) return made
    if (OVER.includes(data?.status) || (data?.status === 'completed' && ++empty >= EXTRA)) {
      await setClipJob(leg)
      throw new Error(`Google could not make this clip (${data?.error?.message ?? data?.status}). Try again.`)
    }
  }
  throw new Error(LATER)
}

async function clip(key: string, from: Pose, to: Pose, settings: Settings): Promise<void> {
  const leg = legKey(key, from, to)
  let id = (await clipJobs())[leg]?.id
  let made = id ? await collect(leg, id, settings.geminiKey) : undefined
  if (!made) {
    const seconds = SECONDS[legsOf(2).some(([a, b]) => a === from && b === to) ? 2 : 4]
    const [start, end] = await Promise.all([from, to].map(p => store.blob(photoKey(key, p))))
    if (!start || !end) throw new Error('A photo of this turn is missing.')
    const [first, last] = await Promise.all([start, end].map(b => shrink(b, FRAME).catch(() => b)))
    const body = await clipBody(clipText(from, to), first, last, seconds)
    const data = await pay(settings, seconds * PRICE.second, () => startClip(body, settings.geminiKey))
    id = data?.id
    // Written down before anything else can go wrong
    if (id) await setClipJob(leg, { id, at: Date.now() })
    made = (await readClip(data, settings.geminiKey).catch(() => undefined)) ?? (id ? await collect(leg, id, settings.geminiKey, FIRST_WAIT) : undefined)
    if (!made) throw new Error('Google returned no clip. Try again.')
  }
  // A photo replaced meanwhile also forgets the clip on its way, because it shows the old photo
  if (id && (await clipJobs())[leg]?.id !== id) throw new Error('A photo changed while the clip was made. Try again.')
  await saveLeg(made, key, [from, to])
}

/** What a full turn still needs and costs. Clips that are paid and not collected yet cost nothing. */
export async function estimateTurn(pieces: Garment[], settings: Settings): Promise<Lacking> {
  const me = people(settings).front
  return lacking(me ? lookKey(me, ids(pieces)) : '', settings.turnPhotos ?? 2, new Set(await store.looks()), new Set(Object.keys(await clipJobs())))
}

/**
 * Makes and saves everything a full turn still lacks. Each step is saved, so a second try goes on where the first stopped.
 * onStep runs before each step. If it throws, the work stops there.
 */
export async function makeTurn(pieces: Garment[], settings: Settings, onStep?: (text: string) => void): Promise<void> {
  const key = keyFor(pieces, settings), n = settings.turnPhotos ?? 2
  await photosOf(pieces)
  // Better no turn than half a turn. Collecting clips that are already paid needs no permission
  const { usd } = await estimateTurn(pieces, settings)
  if (usd) await allow(settings, usd)
  for (const [i, pose] of TURNS[n].entries()) {
    if (await store.blob(photoKey(key, pose))) continue
    onStep?.(`Step ${i + 1} of ${2 * n}: photo, ${POSES[pose]}`)
    // Another window may have made it while this one waited
    await oneByOne(async () => { if (!(await store.blob(photoKey(key, pose)))) await photo(pieces, pose, settings) })
  }
  for (const [i, [from, to]] of legsOf(n).entries()) {
    if (await store.blob(legKey(key, from, to))) continue
    onStep?.(`Step ${n + i + 1} of ${2 * n}: clip, ${POSES[from]} to ${POSES[to]}`)
    await oneByOne(async () => { if (!(await store.blob(legKey(key, from, to)))) await clip(key, from, to, settings) })
  }
}

/** Throws away the clips of a turn and makes them again from the same photos. */
export async function remakeTurn(pieces: Garment[], settings: Settings, onStep?: (text: string) => void): Promise<void> {
  const n = settings.turnPhotos ?? 2
  await allow(settings, n * SECONDS[n] * PRICE.second)
  await dropTurn(keyFor(pieces, settings))
  await makeTurn(pieces, settings, onStep)
}
