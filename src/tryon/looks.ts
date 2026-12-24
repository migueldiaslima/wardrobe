import { store } from '../store/store'
import { shrink } from '../vision/image'

/** The outfit sent to Gemini, kept while the phone is in the other app. Android may close this one meanwhile. */
export interface Waiting { key: string; ids: string[]; at: number }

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

/** Saves a picture made elsewhere as the still of a look. The old clip goes, it shows the old still. */
export async function saveStill(picture: Blob, key: string): Promise<void> {
  const still = await shrink(picture, 2048).catch(() => { throw new Error('Could not read this picture.') })
  await store.saveBlob(still, key)
  await store.removeBlob(key + ':turn')
  if ((await waitingLook())?.key === key) await setWaiting()
}

/**
 * For the share target. Saves a shared picture to the outfit last sent to Gemini and returns its garment ids,
 * so the app can open Try on with them. Returns undefined when no outfit is waiting: treat it as a shop photo.
 */
export async function receiveLook(picture: Blob): Promise<string[] | undefined> {
  const w = await waitingLook()
  if (!w) return
  await saveStill(picture, w.key)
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
