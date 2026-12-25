import type { Occasion, Outfit, Season, Weights } from '../types'

export const seasonFor = (d: Date): Season => (d.getMonth() >= 4 && d.getMonth() <= 8 ? 'warm' : 'cold')

/** Work on weekdays, casual at the weekend, unless that occasion is switched off. */
export function occasionFor(d: Date, weights: Weights): Occasion {
  const first: Occasion = d.getDay() % 6 ? 'work' : 'casual'
  if (weights[first]) return first
  return (Object.keys(weights) as Occasion[]).sort((a, b) => weights[b] - weights[a])[0]
}

// Stable within a day, different the next, so equally good outfits take turns
function shuffle(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

const shared = (a: Outfit, b: Outfit) => a.items.filter(g => b.items.some(x => x.id === g.id)).length

/** The best outfits for the day, each changing at least two pieces from the ones above when possible. */
export function bestToday(outfits: Outfit[], day: string, limit = 3): Outfit[] {
  const sorted = outfits
    .map(o => ({ o, q: Math.round(o.quality * 20), h: shuffle(day + o.items.map(g => g.id).join()) }))
    .sort((a, b) => b.q - a.q || a.h - b.h)
    .map(x => x.o)
  const picked: Outfit[] = []
  for (const gap of [2, 1]) for (const o of sorted) {
    if (picked.length >= limit) return picked
    if (!picked.includes(o) && picked.every(p => Math.min(o.items.length, p.items.length) - shared(o, p) >= gap)) picked.push(o)
  }
  return picked
}

/** Outfits that differ from this one only in the piece at position i, best first. */
export function swaps(outfits: Outfit[], current: Outfit, i: number): Outfit[] {
  const keep = current.items.filter((_, j) => j !== i).map(g => g.id)
  return outfits
    .filter(o => o.items.length === current.items.length && keep.every(id => o.items.some(g => g.id === id))
      && !o.items.some(g => g.id === current.items[i].id))
    .sort((a, b) => b.quality - a.quality)
}
