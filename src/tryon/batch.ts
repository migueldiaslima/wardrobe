import type { Garment, Outfit, PersonRole, Settings } from '../types'
import { store } from '../store/store'
import { lookKey, savePhoto } from './looks'
import { people, shotsFor } from './people'
import { photoText, worn } from './texts'

// Front photos by hand, many at once. His photos and clothes go into one Flow project a single time, under fixed names.
// Every finished picture carries a code in its file name, so the app knows which outfit it is, in any order.

export interface LibraryFile { name: string; /** Store key */ key: string }
export interface BatchItem { code: string; key: string; pieces: Garment[]; /** Library names, in the order to add them */ files: string[]; text: string }

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '') || 'piece'
/** Short fingerprint, the same on every device (FNV-1a). */
function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0
  return h.toString(16).padStart(8, '0')
}
const youName = (role: PersonRole) => `you-${role}`
/** The end comes from the photo: two black tees stay apart, and a new photo of a piece gets a new name. */
export const pieceName = (g: Garment) => `${slug(g.name)}-${hash(g.imageId ?? '').slice(0, 4)}`
export const codeOf = (key: string) => `look-${hash(key)}`

/** Every file the Flow project needs for these outfits, once. */
export function libraryFiles(outfits: Outfit[], settings: Settings): LibraryFile[] {
  const out = new Map<string, LibraryFile>()
  for (const [role, id] of shotsFor('front', settings)) out.set(id, { name: youName(role), key: id })
  for (const o of outfits) if (o.items.every(g => g.imageId)) for (const g of worn(o.items)) out.set(g.imageId!, { name: pieceName(g), key: g.imageId! })
  return [...out.values()]
}

/** The next outfits without a front photo, best first. */
export function nextBatch(outfits: Outfit[], settings: Settings, has: Set<string>, count: number): BatchItem[] {
  const me = people(settings).front, out = new Map<string, BatchItem>()
  if (me) for (const { items } of outfits) {
    if (out.size >= count) break
    const key = lookKey(me, items.map(g => g.id))
    if (has.has(key) || out.has(key) || !items.every(g => g.imageId)) continue
    const files = [...shotsFor('front', settings).map(([r]) => youName(r)), ...worn(items).map(pieceName)]
    out.set(key, { code: codeOf(key), key, pieces: items, files, text: photoText('front', items, true) })
  }
  return [...out.values()]
}

/** The batch as plain text, for a person or an assistant to follow. */
export const batchText = (batch: BatchItem[]): string => batch.map((b, i) =>
  `=== ${i + 1} of ${batch.length} ===\nName: ${b.code}\nPhotos, in this order: ${b.files.join(', ')}\nText:\n${b.text}`).join('\n\n')

export interface Added { added: number; there: number; unknown: string[]; failed: string[] }

/**
 * Saves finished pictures by the code in their name. A look that exists stays, because a new front photo would remove its turn.
 * With "new" after the code, as in look-12345678-new.jpg, the picture replaces the old one.
 */
export async function addBatch(files: File[], outfits: Outfit[], settings: Settings): Promise<Added> {
  const me = people(settings).front, byCode = new Map<string, { key: string; items: Garment[] }>()
  if (me) for (const { items } of outfits) { const key = lookKey(me, items.map(g => g.id)); byCode.set(codeOf(key), { key, items }) }
  const out: Added = { added: 0, there: 0, unknown: [], failed: [] }
  for (const f of files) {
    const look = byCode.get(/look[-_ ]?([0-9a-f]{8})(?![0-9a-f])/i.exec(f.name)?.[1].toLowerCase().replace(/^/, 'look-') ?? '')
    if (!look) { out.unknown.push(f.name); continue }
    const replace = /look[-_ ]?[0-9a-f]{8}[-_ ]?new/i.test(f.name)
    if (!replace && await store.blob(look.key)) { out.there++; continue }
    try { await savePhoto(f, look.key, 'front', Object.fromEntries(look.items.map(g => [g.id, g.name]))); out.added++ } catch { out.failed.push(f.name) }
  }
  return out
}
