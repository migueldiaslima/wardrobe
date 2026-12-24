import { clear, del, get, keys, set } from 'idb-keyval'
import type { Garment, Settings } from '../types'
import { DEFAULT_WEIGHTS } from '../engine/demo'
import { fromBase64, toBase64 } from '../gemini/client'

// Everything stays in this browser. If storage is blocked, fall back to memory.
const mem = new Map<string, unknown>()
export let persistent = true

async function read<T>(k: string): Promise<T | undefined> {
  if (mem.has(k)) return mem.get(k) as T
  try { return await get<T>(k) } catch { persistent = false; return undefined }
}
async function write(k: string, v: unknown) {
  if (persistent) try { await set(k, v); return } catch { persistent = false }
  mem.set(k, v)
}

/** crypto.randomUUID is missing on plain http, such as a laptop address opened on the phone. */
export const uid = (): string =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')

export const DEFAULT_SETTINGS: Settings = { geminiKey: '', weights: DEFAULT_WEIGHTS, personImageIds: [] }

export const store = {
  garments: () => read<Garment[]>('garments'),
  saveGarments: (g: Garment[]) => write('garments', g),
  settings: async (): Promise<Settings> => ({ ...DEFAULT_SETTINGS, ...(await read<Partial<Settings>>('settings')) }),
  saveSettings: (s: Settings) => write('settings', s),
  /** Ids of imported pieces still waiting to be checked. */
  review: async () => (await read<string[]>('review')) ?? [],
  saveReview: (ids: string[]) => write('review', ids),
  blob: (id: string) => read<Blob>(id),
  /** Saved try-on pictures and clips ("look:" keys) and the list that names them ("tryon:looks"). */
  async looks(): Promise<string[]> {
    let saved: IDBValidKey[] = []
    try { saved = await keys() } catch { /* memory only */ }
    return [...new Set([...saved.map(String), ...mem.keys()])].filter(k => k.startsWith('look:') || k === 'tryon:looks')
  },
  async saveBlob(blob: Blob, id = `img:${uid()}`) { await write(id, blob); return id },
  async removeBlob(id: string) { mem.delete(id); try { await del(id) } catch { /* memory only */ } },
}

/** One JSON file with every garment, photo, try-on picture and clip. The API key is left out. */
export async function exportBackup(garments: Garment[], settings: Settings): Promise<Blob> {
  const images: Record<string, { type: string; data: string }> = {}
  for (const id of [...garments.flatMap(g => (g.imageId ? [g.imageId] : [])), ...settings.personImageIds, ...(await store.looks())]) {
    const b = await store.blob(id)
    if (b) images[id] = { type: b.type, data: await toBase64(b) }
  }
  return new Blob([JSON.stringify({ version: 1, garments, settings: { ...settings, geminiKey: '' }, images })], { type: 'application/json' })
}

export async function importBackup(file: Blob, keepKey: string): Promise<{ garments: Garment[]; settings: Settings }> {
  const d = JSON.parse(await file.text())
  if (d.version !== 1 || !Array.isArray(d.garments)) throw new Error('This is not a wardrobe backup.')
  for (const [id, i] of Object.entries<{ type: string; data: string }>(d.images ?? {})) await store.saveBlob(fromBase64(i.data, i.type), id)
  const settings = { ...DEFAULT_SETTINGS, ...d.settings, geminiKey: keepKey }
  await store.saveGarments(d.garments)
  await store.saveSettings(settings)
  return { garments: d.garments, settings }
}

export async function wipe() { mem.clear(); try { await clear() } catch { /* memory only */ } }
