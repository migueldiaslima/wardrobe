import { clear, createStore, del, get, keys, set, type UseStore } from 'idb-keyval'
import type { Garment, Settings } from '../types'
import type { Answers } from '../agent/taste'
import { DEFAULT_WEIGHTS } from '../engine/demo'
import { fromBase64, toBase64 } from '../gemini/client'

// Everything stays in this browser. Without storage, and for what could not be saved, there is memory until the app closes.
const mem = new Map<string, unknown>()
export const persistent = typeof indexedDB !== 'undefined'

const open = () => createStore('keyval-store', 'keyval')
let link = persistent ? open() : undefined
/** One more try on a new connection. The browser may close the old one, and then everything fails until a restart. */
async function tried<T>(job: (s: UseStore) => Promise<T>): Promise<T> {
  const first = link!
  try { return await job(first) } catch (e) {
    if ((e as Error)?.name === 'QuotaExceededError') throw e
    if (link === first) link = open()
    return job(link!)
  }
}

/** The storage does not answer. That is not the same as "nothing there", so nothing may be decided from it. */
export class StorageDown extends Error {
  constructor() { super('This device cannot read its storage right now. Close the app completely and open it again.') }
}
/** Things the browser lists but can no longer give back. Missing, yet never deleted by him. */
const damaged = new Set<string>()

const worried = new Set<(message: string) => void>()
/** Tells when something could not be saved. */
export const onTrouble = (f: (message: string) => void) => { worried.add(f); return () => { worried.delete(f) } }

/** Called with the key of anything saved or deleted. Sync listens here. */
const listeners = new Set<(key: string) => void>()
export const onStoreChange = (f: (key: string) => void) => { listeners.add(f); return () => { listeners.delete(f) } }
const changed = (key: string) => listeners.forEach(f => f(key))

/**
 * When each piece or setting was last edited on this device. Sync keeps the newest edit.
 * Things saved before sync existed have no entry, which counts as 0.
 */
export type Stamps = Record<string, number>
let stamps: Stamps = {}
let current: Garment[] | undefined
let currentSettings: Settings | undefined
export const WEIGHTS = 'set:weights', PEOPLE = 'set:people'
export const isSample = (id: string) => id.startsWith('demo-')
const onlyRead = (now: Garment, before?: Garment) => !!before && before.details === undefined && same({ ...now, details: undefined }, { ...before, details: undefined })
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

async function read<T>(k: string): Promise<T | undefined> {
  if (!link || mem.has(k)) return mem.get(k) as T
  try { const v = await tried(s => get<T>(k, s)); damaged.delete(k); return v } catch {
    try { await tried(s => keys(s)) } catch { throw new StorageDown() }
    damaged.add(k)
  }
}
async function write(k: string, v: unknown) {
  if (!k.startsWith('sync:')) changed(k)
  if (link) try { await tried(s => set(k, v, s)); mem.delete(k); damaged.delete(k); return } catch (e) {
    const full = (e as Error)?.name === 'QuotaExceededError'
    worried.forEach(f => f(full ? 'This device is full, so the last change is not saved. Free some space, then try again.' : 'The last change is not saved. Close the app completely and open it again.'))
  }
  mem.set(k, v)
}

/** crypto.randomUUID is missing on plain http, such as a laptop address opened on the phone. */
export const uid = (): string =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')

export const DEFAULT_SETTINGS: Settings = { geminiKey: '', weights: DEFAULT_WEIGHTS, personImageIds: [] }

export const store = {
  async garments() {
    stamps = (await read<Stamps>('sync:stamps')) ?? {}
    return (current = await read<Garment[]>('garments'))
  },
  /**
   * Details the app read by itself get no edit time: on another device this piece may have a newer edit that has
   * not arrived yet, and that one must win.
   */
  saveGarments(next: Garment[]) {
    const before = new Map((current ?? []).map(g => [g.id, g])), now = Date.now()
    for (const g of next) { if (!isSample(g.id) && !same(g, before.get(g.id)) && !onlyRead(g, before.get(g.id))) stamps[g.id] = now; before.delete(g.id) }
    for (const id of before.keys()) if (!isSample(id)) stamps[id] = now
    current = next
    return Promise.all([write('sync:stamps', { ...stamps }), write('garments', next)])
  },
  settings: async (): Promise<Settings> => (currentSettings = { ...DEFAULT_SETTINGS, ...(await read<Partial<Settings>>('settings')) }),
  saveSettings(s: Settings) {
    if (!same(s.weights, currentSettings?.weights)) stamps[WEIGHTS] = Date.now()
    if (!same([s.personImageIds, s.personRoles], [currentSettings?.personImageIds, currentSettings?.personRoles])) stamps[PEOPLE] = Date.now()
    currentSettings = s
    return Promise.all([write('sync:stamps', { ...stamps }), write('settings', s)])
  },
  /** What this device holds right now, for sync. */
  snapshot: () => ({ garments: current ?? [], settings: currentSettings ?? DEFAULT_SETTINGS, stamps: { ...stamps } }),
  /** Takes over a synced result with its own edit times. */
  async adopt(garments: Garment[] | undefined, settings: Settings, next: Stamps) {
    stamps = next; currentSettings = settings
    if (garments) current = garments
    await Promise.all([write('sync:stamps', { ...stamps }), write('settings', settings), garments && write('garments', garments)])
  },
  /** What he said about pieces and outfits. Each answer carries its own time, so it needs no stamp. */
  taste: async (): Promise<Answers> => (await read<Answers>('taste')) ?? {},
  saveTaste: (a: Answers) => write('taste', a),
  note: <T>(k: `sync:${string}`) => read<T>(k),
  saveNote: (k: `sync:${string}`, v: unknown) => write(k, v),
  /** Ids of imported pieces still waiting to be checked. */
  review: async () => (await read<string[]>('review')) ?? [],
  saveReview: (ids: string[]) => write('review', ids),
  /** Undefined when it is not there or cannot be read. Good for showing, not for deciding what changed */
  blob: (id: string) => read<Blob>(id).catch(() => undefined),
  /** Same, but throws StorageDown when the storage does not answer. For everything that is compared, sent or written back */
  sure: (id: string) => read<Blob>(id),
  damaged: (id: string) => damaged.has(id),
  /** Which of these are not on this device. Reads no photo, so it is quick */
  async absent(ids: string[]): Promise<string[]> {
    const there = new Set([...mem.keys(), ...(link ? (await tried(s => keys(s))).map(String) : [])])
    return ids.filter(id => !there.has(id))
  },
  /** Saved try-on pictures and clips ("look:" keys) and the list that names them ("tryon:looks"). */
  async looks(): Promise<string[]> {
    let saved: IDBValidKey[] = []
    if (link) try { saved = await tried(s => keys(s)) } catch { /* memory only */ }
    return [...new Set([...saved.map(String), ...mem.keys()])].filter(k => k.startsWith('look:') || k === 'tryon:looks')
  },
  async saveBlob(blob: Blob, id = `img:${uid()}`) { await write(id, blob); return id },
  async removeBlob(id: string) { changed(id); mem.delete(id); damaged.delete(id); if (link) try { await tried(s => del(id, s)) } catch { /* it stays, and does no harm */ } },
}

/** One JSON file with every garment, photo, try-on picture and clip. The API key is left out. */
export async function exportBackup(garments: Garment[], settings: Settings): Promise<Blob> {
  const images: Record<string, { type: string; data: string }> = {}
  for (const id of [...garments.flatMap(g => (g.imageId ? [g.imageId] : [])), ...settings.personImageIds, ...(await store.looks())]) {
    const b = await store.blob(id)
    if (b) images[id] = { type: b.type, data: await toBase64(b) }
  }
  return new Blob([JSON.stringify({ version: 1, garments, settings: { ...settings, geminiKey: '', allowPaid: undefined, monthlyLimit: undefined }, taste: await store.taste(), images })], { type: 'application/json' })
}

export async function importBackup(file: Blob, keepKey: string): Promise<{ garments: Garment[]; settings: Settings }> {
  const d = JSON.parse(await file.text())
  if (d.version !== 1 || !Array.isArray(d.garments)) throw new Error('This is not a wardrobe backup.')
  for (const [id, i] of Object.entries<{ type: string; data: string }>(d.images ?? {})) await store.saveBlob(fromBase64(i.data, i.type), id)
  // The key and everything about money belong to this device, not to the file
  const { allowPaid, monthlyLimit } = currentSettings ?? DEFAULT_SETTINGS
  const settings: Settings = { ...DEFAULT_SETTINGS, ...d.settings, geminiKey: keepKey, allowPaid, monthlyLimit }
  if (d.taste) await store.saveTaste(d.taste)
  await store.saveGarments(d.garments)
  await store.saveSettings(settings)
  return { garments: d.garments, settings }
}

export async function wipe() { mem.clear(); damaged.clear(); if (link) try { await clear() } catch { /* memory only */ } }
