/** One synced thing: a piece, a setting or a look. v is null once it was deleted. at 0 = edited before sync existed. */
export interface Entry { v: unknown; at: number }
export type Entries = Record<string, Entry>

/** JSON with sorted keys, so the same content always gives the same text. */
export function text(v: unknown): string {
  return JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))
}

/** Details the app read from the photo by itself. That is not an edit, so it never decides which version wins. */
type WithDetails = { g?: { details?: string } } | null
const detailsOf = (v: unknown) => (v as WithDetails)?.g?.details
const without = (v: unknown) => { const g = (v as WithDetails)?.g; return g ? text({ ...(v as object), g: { ...g, details: undefined } }) : text(v) }
const withDetails = (e: Entry, other: Entry): Entry => {
  const d = detailsOf(other.v), g = (e.v as WithDetails)?.g
  return g && g.details === undefined && d !== undefined ? { ...e, v: { ...(e.v as object), g: { ...g, details: d } } } : e
}

/**
 * The newest edit of each thing wins. A thing missing on one side is new to that side, never a deletion.
 * Two different versions without an edit time cannot be ranked: they come back as conflicts.
 */
export function merge(here: Entries, there: Entries): { merged: Entries; conflicts: string[] } {
  const merged: Entries = {}, conflicts: string[] = []
  for (const k of new Set([...Object.keys(there), ...Object.keys(here)])) {
    const a = here[k], b = there[k]
    if (!a || !b) { merged[k] = a ?? b; continue }
    if (text(a.v) === text(b.v)) { merged[k] = a.at >= b.at ? a : b; continue }
    if (!a.at && !b.at && without(a.v) !== without(b.v)) conflicts.push(k)
    const [win, lose] = (a.at !== b.at ? a.at > b.at : text(a.v) > text(b.v)) ? [a, b] : [b, a]
    merged[k] = withDetails(win, lose)
  }
  return { merged, conflicts }
}

export const equal = (a: Entries, b: Entries) => text(a) === text(b)
