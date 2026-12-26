/** One synced thing: a piece, a setting or a look. v is null once it was deleted. at 0 = edited before sync existed. */
export interface Entry { v: unknown; at: number }
export type Entries = Record<string, Entry>

/** JSON with sorted keys, so the same content always gives the same text. */
export function text(v: unknown): string {
  return JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))
}

/** Details the app read from the photo by itself. That is not an edit, so it never decides which version wins. */
interface Value { g?: { details?: string; imageId?: string }; image?: string; ids?: string[]; images?: string[]; names?: object; still?: string; turn?: string; parts?: Record<string, string> }
const without = (v: unknown) => { const g = (v as Value | null)?.g; return g ? text({ ...(v as object), g: { ...g, details: undefined } }) : text(v) }

/**
 * Adds what only the other version knows: the details above, and the file of a photo this one should have but could not
 * find. A device that lost a photo, or could not read it for a moment, must never take it away from the others.
 */
export function complete(e: Entry, other: Entry): Entry {
  const v = e.v as Value | null, o = other.v as Value | null
  if (!v || !o) return e
  if (v.g && o.g) {
    const image = !v.image && v.g.imageId && v.g.imageId === o.g.imageId ? o.image : undefined, details = v.g.details === undefined ? o.g.details : undefined
    if (!image && details === undefined) return e
    return { ...e, v: { ...v, ...(image ? { image } : {}), g: details === undefined ? v.g : { ...v.g, details } } }
  }
  if (v.ids && o.ids && v.images?.some((r, i) => v.ids![i] && !r)) return { ...e, v: { ...v, images: v.images.map((r, i) => r || o.images?.[o.ids!.indexOf(v.ids![i])] || '') } }
  if (v.names && o.names && !v.still && o.still) return { ...e, v: { ...o, ...v, still: o.still, ...(o.parts || v.parts ? { parts: { ...o.parts, ...v.parts } } : {}) } }
  return e
}

/**
 * The newest edit of each thing wins. A thing missing on one side is new to that side, never a deletion.
 * Two different versions without an edit time cannot be ranked: they come back as conflicts.
 */
export function merge(here: Entries, there: Entries): { merged: Entries; conflicts: string[] } {
  const merged: Entries = {}, conflicts: string[] = []
  for (const k of new Set([...Object.keys(there), ...Object.keys(here)])) {
    if (!here[k] || !there[k]) { merged[k] = here[k] ?? there[k]; continue }
    const a = complete(here[k], there[k]), b = complete(there[k], here[k])
    if (text(a.v) === text(b.v)) { merged[k] = a.at >= b.at ? a : b; continue }
    if (!a.at && !b.at && without(a.v) !== without(b.v)) conflicts.push(k)
    merged[k] = (a.at !== b.at ? a.at > b.at : text(a.v) > text(b.v)) ? a : b
  }
  return { merged, conflicts }
}

export const equal = (a: Entries, b: Entries) => text(a) === text(b)
