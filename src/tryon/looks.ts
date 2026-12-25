import { keys } from 'idb-keyval'
import { store } from '../store/store'
import { shrink } from '../vision/image'

/** Garment id to name, kept with the look so it still reads well after a piece is removed. */
export type Names = Record<string, string>

export interface Look { key: string; ids: string[]; names: Names; people: string; at: number }

/** The outfit sent to Gemini, kept while the phone is in the other app. Android may close this one meanwhile. */
export interface Waiting { key: string; ids: string[]; names: Names; at: number; clip?: boolean }

const INDEX = 'tryon:looks'
const WAITING = 'tryon:waiting'
/** After this, a shared picture is no longer taken for the try-on result. */
const PATIENCE = 30 * 60_000

export async function waitingLook(now = Date.now()): Promise<Waiting | undefined> {
  const b = await store.blob(WAITING)
  if (!b) return
  const w: Waiting = JSON.parse(await b.text())
  return now - w.at < PATIENCE ? w : undefined
}

export async function setWaiting(w?: Waiting): Promise<void> {
  if (w) await store.saveBlob(new Blob([JSON.stringify(w)], { type: 'application/json' }), WAITING)
  else await store.removeBlob(WAITING)
}

/** Reads the outfit out of a key made by lookKey. */
function parse(key: string): Pick<Look, 'key' | 'ids' | 'people'> | undefined {
  const m = /^look:v\d+:[12]K:(.*):([^:]*)$/.exec(key)
  return m && !key.endsWith(':turn') ? { key, people: m[1], ids: m[2].split('+') } : undefined
}

export type LookIndex = Record<string, { names: Names; at: number }>

export async function readIndex(): Promise<LookIndex> {
  const b = await store.blob(INDEX)
  return b ? JSON.parse(await b.text()) : {}
}

export const writeIndex = (index: LookIndex) =>
  store.saveBlob(new Blob([JSON.stringify(index)], { type: 'application/json' }), INDEX)

/** Every saved look, newest first. Looks saved before the index existed come last. */
export async function savedLooks(): Promise<Look[]> {
  const index = await readIndex()
  const stored = await keys().catch(() => [])
  return [...new Set([...Object.keys(index), ...stored.map(String)])]
    .flatMap(key => { const p = parse(key); return p ? [{ ...(index[key] ?? { names: {}, at: 0 }), ...p }] : [] })
    .sort((a, b) => b.at - a.at)
}

/** Looks of the same person that differ from this one by a single piece, one per outfit. */
export function rivals(look: Pick<Look, 'ids' | 'people'>, all: Look[]): { look: Look; mine: string; theirs: string }[] {
  const seen = new Set<string>()
  return all.flatMap(other => {
    const theirs = other.ids.filter(id => !look.ids.includes(id)), mine = look.ids.filter(id => !other.ids.includes(id))
    if (other.people !== look.people || theirs.length !== 1 || mine.length !== 1 || seen.has(theirs[0])) return []
    seen.add(theirs[0])
    return [{ look: other, mine: mine[0], theirs: theirs[0] }]
  })
}

/** Stores a finished still. The old clip goes, it shows the old still. */
export async function keepStill(still: Blob, key: string, names: Names): Promise<void> {
  await store.saveBlob(still, key)
  await store.removeBlob(key + ':turn')
  await writeIndex({ ...(await readIndex()), [key]: { names, at: Date.now() } })
}

export async function deleteLook(key: string): Promise<void> {
  const { [key]: _, ...rest } = await readIndex()
  await writeIndex(rest)
  await Promise.all([store.removeBlob(key), store.removeBlob(key + ':turn')])
}

/** Saves a picture made elsewhere as the still of a look. */
export async function saveStill(picture: Blob, key: string, names: Names): Promise<void> {
  const still = await shrink(picture, 2048).catch(() => { throw new Error('Could not read this picture.') })
  await keepStill(still, key, names)
  if ((await waitingLook())?.key === key) await setWaiting()
}

/** Saves a turning clip next to its still. */
export async function saveClip(clip: Blob, key: string): Promise<void> {
  if (clip.type && !clip.type.startsWith('video/')) throw new Error('This is not a video.')
  await store.saveBlob(clip, key + ':turn')
  const w = await waitingLook()
  if (w?.clip && w.key === key) await setWaiting()
}

/**
 * For the share target. Saves a shared picture or clip to the outfit last sent out and returns its garment ids,
 * so the app can open Try on with them. Returns undefined when nothing of that kind is waiting: treat it as a shop photo.
 */
export async function receiveLook(file: Blob): Promise<string[] | undefined> {
  const w = await waitingLook()
  if (!w || !!w.clip !== file.type.startsWith('video/')) return
  await (w.clip ? saveClip(file, w.key) : saveStill(file, w.key, w.names))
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
  throw new Error('No picture copied yet. Copy it in Gemini, or save it and choose it here.')
}
