import type { Leg, Pose, SavedLook, Settings } from '../types'
import { store } from '../store/store'
import { clipToLeg } from '../turn'
import { shrink } from '../vision/image'
import { PARTS, TURNS, legKey, legsOf, photoKey } from './parts'
import { people } from './people'

// Every saved look: its name, its parts, and what goes when a part is replaced.

/** Garment id to name, kept with the look so it still reads well after a piece is removed. */
export type Names = Record<string, string>

/** people is the front photo id. Looks from version 1 list every photo of him, the front one first. */
export interface Look { key: string; ids: string[]; names: Names; people: string; at: number }

/** What was sent to another app, kept while the phone is there. Android may close this one meanwhile. */
export interface Waiting {
  key: string; ids: string[]; names: Names; at: number
  /** The photo that comes back. Missing = the front */
  pose?: Pose
  /** A clip comes back, for this stretch of the turn */
  clip?: boolean; leg?: [Pose, Pose]
}

const INDEX = 'tryon:looks'
const WAITING = 'tryon:waiting'
const CLIPS = 'tryon:clips'
/** After this, a shared picture is no longer taken for the try-on result. */
const PATIENCE = 30 * 60_000
/** Longest side of a saved photo. Google makes 2752 at 2K */
const SHARP = 2752

export async function readNote<T>(key: string): Promise<T | undefined> {
  // Often read to be changed and written back, so a storage that does not answer must not look like an empty list
  const b = await store.sure(key)
  return b ? JSON.parse(await b.text()) : undefined
}
export const writeNote = (key: string, v: unknown) => store.saveBlob(new Blob([JSON.stringify(v)], { type: 'application/json' }), key)

/** One look per front photo of him and set of pieces, whatever other photos he adds. */
export const lookKey = (frontId: string, ids: string[]): string => `look:v2:${frontId}:${[...ids].sort().join('+')}`

/** Reads the outfit out of a key. Parts of a look are not looks. */
function parse(key: string): Pick<Look, 'key' | 'ids' | 'people'> | undefined {
  const m = /^look:(?:v1:[12]K|v2):(.+):([^:]+)$/.exec(key)
  return m && !PARTS.includes(m[2]) ? { key, people: m[1], ids: m[2].split('+') } : undefined
}

export type LookIndex = Record<string, { names: Names; at: number }>
/** False when the list cannot be read any more. What it leaves out was not deleted then */
export const indexIsWhole = () => !store.damaged(INDEX)
export const readIndex = async (): Promise<LookIndex> => {
  const saved = await readNote<LookIndex>(INDEX)
  if (saved || indexIsWhole()) return saved ?? {}
  return Object.fromEntries((await store.looks()).filter(k => parse(k)).map(k => [k, { names: {}, at: 0 }]))
}
/** One change at a time, on the newest version: the preparation list and a sync may both be saving. */
let turnToWrite: Promise<unknown> = Promise.resolve()
export function changeIndex(f: (now: LookIndex) => LookIndex): Promise<void> {
  const next = turnToWrite.then(async () => { await writeNote(INDEX, f(await readIndex())) })
  turnToWrite = next.catch(() => undefined)
  return next
}

/** Every saved look, newest first. Looks saved before the index existed come last. */
export async function savedLooks(): Promise<Look[]> {
  const index = await readIndex()
  return [...new Set([...Object.keys(index), ...(await store.looks())])]
    .flatMap(key => { const p = parse(key); return p ? [{ ...(index[key] ?? { names: {}, at: 0 }), ...p }] : [] })
    .sort((a, b) => b.at - a.at)
}

const frontOf = (l: Pick<Look, 'people'>) => l.people.split(',')[0]

/** Looks of the same person that differ from this one by a single piece, one per outfit. */
export function rivals(look: Pick<Look, 'ids' | 'people'>, all: Look[]): { look: Look; mine: string; theirs: string }[] {
  const seen = new Set<string>()
  return all.flatMap(other => {
    const theirs = other.ids.filter(id => !look.ids.includes(id)), mine = look.ids.filter(id => !other.ids.includes(id))
    if (frontOf(other) !== frontOf(look) || theirs.length !== 1 || mine.length !== 1 || seen.has(theirs[0])) return []
    seen.add(theirs[0])
    return [{ look: other, mine: mine[0], theirs: theirs[0] }]
  })
}

/** Where these pieces may be saved, best first: this version, then looks from version 1 made with the same photo of him. */
export async function keysFor(ids: string[], s: Pick<Settings, 'personImageIds' | 'personRoles'>): Promise<string[]> {
  const me = people(s).front
  if (!me || !ids.length) return []
  const same = [...ids].sort().join('+')
  const old = (await savedLooks()).filter(l => l.key.startsWith('look:v1:') && l.people.split(',').includes(me) && [...l.ids].sort().join('+') === same)
  return [lookKey(me, ids), ...old.map(l => l.key)]
}

/** Everything saved under one key. The turn he chose first, else the other kind when that one is complete. */
export async function loadLook(key: string, turnPhotos: 2 | 4 = 2): Promise<SavedLook | undefined> {
  const front = await store.blob(key), found = parse(key)
  if (!front || !found) return
  const photos: SavedLook['photos'] = { front }
  for (const p of TURNS[4].slice(1)) { const b = await store.blob(photoKey(key, p)); if (b) photos[p] = b }
  let legs: Leg[] = []
  for (const n of [turnPhotos, turnPhotos === 2 ? 4 : 2] as const) {
    const all = await Promise.all(legsOf(n).map(async ([from, to]) => ({ from, to, frames: await store.blob(legKey(key, from, to)) })))
    if (all.every((l): l is Leg => !!l.frames)) { legs = all; break }
  }
  return { key, ids: found.ids, photos, legs, clip: await store.blob(key + ':turn') }
}

/** Clips Google is still making or has finished, by where their frames go. Asking again by id is free, making them again is not. */
export interface ClipJob { id: string; at: number }
export const clipJobs = async () => (await readNote<Record<string, ClipJob>>(CLIPS)) ?? {}
export async function setClipJob(leg: string, job?: ClipJob): Promise<void> {
  const { [leg]: _, ...rest } = await clipJobs()
  await writeNote(CLIPS, job ? { ...rest, [leg]: job } : rest)
}

/** Removes the parts of a look that `gone` picks, and forgets clips on their way for them. */
async function dropParts(key: string, gone: (part: string) => boolean): Promise<void> {
  const parts = PARTS.filter(gone).map(p => `${key}:${p}`)
  const jobs = Object.entries(await clipJobs())
  if (jobs.some(([k]) => parts.includes(k))) await writeNote(CLIPS, Object.fromEntries(jobs.filter(([k]) => !parts.includes(k))))
  await Promise.all(parts.map(p => store.removeBlob(p)))
}
export const dropTurn = (key: string) => dropParts(key, p => p === 'turn' || p.startsWith('leg-'))

/** Stores a finished front photo. Everything else of the look goes, it shows the old one. */
export async function keepStill(still: Blob, key: string, names: Names): Promise<void> {
  // The old parts go first: cut off halfway, the look is old but never mixed
  await dropParts(key, () => true)
  await store.saveBlob(still, key)
  await changeIndex(now => ({ ...now, [key]: { names, at: Date.now() } }))
}

/** Stores a finished photo of any pose. A new side removes the stretches of the turn that touch it. */
export async function keepPhoto(photo: Blob, key: string, pose: Pose, names: Names): Promise<void> {
  if (pose === 'front') return keepStill(photo, key, names)
  if (!(await store.blob(key))) throw new Error('Make the front photo first.')
  await dropParts(key, p => p === 'turn' || (p.startsWith('leg-') && p.split('-').includes(pose)))
  await store.saveBlob(photo, photoKey(key, pose))
}

export async function deleteLook(key: string): Promise<void> {
  await changeIndex(({ [key]: _, ...rest }) => rest)
  await dropParts(key, () => true)
  await store.removeBlob(key)
}

/** A smaller file of the same size in pixels: Google sends PNG. */
export const compact = (picture: Blob) => shrink(picture, SHARP).catch(() => { throw new Error('Could not read this picture.') })

async function arrived(key: string, what: (w: Waiting) => boolean): Promise<void> {
  const w = await waitingLook()
  if (w?.key === key && what(w)) await setWaiting()
}

/** Saves a picture made elsewhere as one photo of a look. */
export async function savePhoto(picture: Blob, key: string, pose: Pose, names: Names): Promise<void> {
  await keepPhoto(await compact(picture), key, pose, names)
  await arrived(key, w => !w.clip && (w.pose ?? 'front') === pose)
}

/** Cuts a clip made elsewhere into frames and saves those. The clip itself is not kept. */
export async function saveLeg(clip: Blob, key: string, [from, to]: [Pose, Pose], onProgress?: (done: number) => void): Promise<void> {
  if (clip.type && !clip.type.startsWith('video/')) throw new Error('This is not a video.')
  await store.saveBlob(await clipToLeg(clip, onProgress), legKey(key, from, to))
  await setClipJob(legKey(key, from, to))
  await arrived(key, w => !!w.clip && w.leg?.[0] === from && w.leg[1] === to)
}

/** Saves a whole clip next to a front photo, the way it was before turns could be dragged. */
export async function saveClip(clip: Blob, key: string): Promise<void> {
  if (clip.type && !clip.type.startsWith('video/')) throw new Error('This is not a video.')
  await store.saveBlob(clip, key + ':turn')
}

export async function waitingLook(now = Date.now()): Promise<Waiting | undefined> {
  const w = await readNote<Waiting>(WAITING)
  return w && now - w.at < PATIENCE ? w : undefined
}
export async function setWaiting(w?: Waiting): Promise<void> {
  if (w) await writeNote(WAITING, w)
  else await store.removeBlob(WAITING)
}

/**
 * For the share target. Saves a shared picture or clip to the outfit last sent out and returns its garment ids,
 * so the app can open Try on with them. Returns undefined when nothing of that kind is waiting: treat it as a shop photo.
 */
export async function receiveLook(file: Blob): Promise<string[] | undefined> {
  const w = await waitingLook()
  if (!w || !!w.clip !== file.type.startsWith('video/')) return
  if (!w.clip) await savePhoto(file, w.key, w.pose ?? 'front', w.names)
  else if (w.leg) await saveLeg(file, w.key, w.leg)
  else return
  return w.ids
}

/** The picture on the clipboard, after "Copy image" in another app. */
export async function pastedPicture(): Promise<Blob> {
  if (!navigator.clipboard?.read) throw new Error('This browser cannot paste pictures. Save it, then choose it here.')
  const items = await navigator.clipboard.read().catch(() => { throw new Error('Pasting is not allowed. Allow it for this site, or save the picture and choose it here.') })
  for (const item of items) {
    const type = item.types.find(t => t.startsWith('image/'))
    if (type) return item.getType(type)
  }
  throw new Error('No picture copied yet. Copy it in Gemini or Flow, or save it and choose it here.')
}
