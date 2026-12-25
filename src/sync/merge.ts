/** One synced thing: a piece, a setting or a look. v is null once it was deleted. at 0 = edited before sync existed. */
export interface Entry { v: unknown; at: number }
export type Entries = Record<string, Entry>

/** JSON with sorted keys, so the same content always gives the same text. */
export function text(v: unknown): string {
  return JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))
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
    if (!a.at && !b.at) conflicts.push(k)
    merged[k] = a.at !== b.at ? (a.at > b.at ? a : b) : text(a.v) > text(b.v) ? a : b
  }
  return { merged, conflicts }
}

export const equal = (a: Entries, b: Entries) => text(a) === text(b)
