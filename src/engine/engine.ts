import type {
  ContextScore, Garment, Occasion, Outfit, PurchaseReport, Season, Slot, Suggestion, WardrobeScore, Weights,
} from '../types'
import { colorMatch, deltaE } from './color'
import { ARCHETYPES } from './archetypes'

export const OCCASIONS: Occasion[] = ['work', 'casual', 'evening', 'sport']
export const SEASONS: Season[] = ['warm', 'cold']

/** Every tunable number of the model lives here. */
export const TUNING = {
  /** A pair below this never appears in an outfit */
  minPair: 0.45,
  /** Enough variety = this many weeks without repeating an outfit */
  weeksNoRepeat: 2,
  /** How much each slot changes the look of an outfit, 0 to 1 */
  visibility: { top: 0.9, mid: 0.6, outer: 0.6, bottom: 0.7, shoes: 0.4 } as Record<Slot, number>,
  buyAt: 0.6,
  maybeAt: 0.3,
}

const overlap = <T,>(a: T[], b: T[]) => a.some(x => b.includes(x))

/** 0 to 1. Do these two pieces work in the same outfit? */
export function pairScore(a: Garment, b: Garment): number {
  if (!overlap(a.occasions, b.occasions) || !overlap(a.seasons, b.seasons)) return 0
  const d = Math.abs(a.formality - b.formality)
  const formal = d <= 1 ? 1 : d <= 2 ? 0.65 : 0.2
  const pats = [a.pattern, b.pattern]
  const pattern = pats.every(p => p === 'bold') ? 0.35 : pats.includes('bold') && pats.includes('subtle') ? 0.7 : 1
  return formal * pattern * colorMatch(a.color, b.color)
}

/** 0 to 1. Would one replace the other? Different slots never do. */
export function similarity(a: Garment, b: Garment): number {
  if (a.slot !== b.slot) return 0
  if (a.id === b.id) return 1
  const color = Math.exp(-((deltaE(a.color, b.color) / 22) ** 2))
  const formal = Math.max(0, 1 - Math.abs(a.formality - b.formality) / 2.5)
  const kind = a.kind.toLowerCase() === b.kind.toLowerCase() ? 1 : 0.65
  const pattern = a.pattern === b.pattern ? 1 : 0.7
  const season = overlap(a.seasons, b.seasons) ? 1 : 0.3
  return color * formal * kind * pattern * season
}

/** Warm: top + bottom + shoes. Cold: the same plus one layer (mid or outer). */
export function outfitsFor(items: Garment[], occasion: Occasion, season: Season): Outfit[] {
  const pool = items.filter(g => g.occasions.includes(occasion) && g.seasons.includes(season))
  const by = (s: Slot) => pool.filter(g => g.slot === s)
  const memo = new Map<string, number>()
  const pair = (a: Garment, b: Garment) => {
    const k = a.id + '|' + b.id
    let v = memo.get(k)
    if (v === undefined) memo.set(k, (v = pairScore(a, b)))
    return v
  }
  const layers: (Garment | null)[] = season === 'cold' ? [...by('mid'), ...by('outer')] : [null]
  const out: Outfit[] = []
  for (const t of by('top')) for (const b of by('bottom')) {
    const tb = pair(t, b)
    if (tb < TUNING.minPair) continue
    for (const s of by('shoes')) {
      const ts = pair(t, s), bs = pair(b, s)
      if (ts < TUNING.minPair || bs < TUNING.minPair) continue
      for (const l of layers) {
        if (!l) { out.push({ items: [t, b, s], quality: Math.cbrt(tb * ts * bs) }); continue }
        const lt = pair(l, t), lb = pair(l, b), ls = pair(l, s)
        if (Math.min(lt, lb, ls) < TUNING.minPair) continue
        out.push({ items: [t, l, b, s], quality: (tb * ts * bs * lt * lb * ls) ** (1 / 6) })
      }
    }
  }
  return out
}

/**
 * Number of genuinely different outfits.
 * Each outfit counts as quality / (how crowded its neighbourhood is), so a second
 * black t-shirt adds combinations but almost no variety.
 */
export function effectiveCount(outfits: Outfit[]): number {
  const n = outfits.length
  if (!n) return 0
  const items = [...new Map(outfits.flatMap(o => o.items).map(g => [g.id, g])).values()]
  const idx = new Map(items.map((g, i) => [g.id, i]))
  const m = items.length
  const keep = new Float64Array(m * m)
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {
    const v = TUNING.visibility[items[i].slot]
    keep[i * m + j] = 1 - v * (1 - similarity(items[i], items[j]))
  }
  const len = outfits[0].items.length
  const rows = new Int32Array(n * len)
  outfits.forEach((o, i) => o.items.forEach((g, k) => { rows[i * len + k] = idx.get(g.id)! }))
  const crowd = new Float64Array(n).fill(1)
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    let z = 1
    for (let k = 0; k < len; k++) z *= keep[rows[i * len + k] * m + rows[j * len + k]]
    crowd[i] += z
    crowd[j] += z
  }
  let sum = 0
  for (let i = 0; i < n; i++) sum += outfits[i].quality / crowd[i]
  return sum
}

export function scoreWardrobe(items: Garment[], weights: Weights): WardrobeScore {
  const totalDays = OCCASIONS.reduce((s, o) => s + weights[o], 0) || 1
  const contexts: ContextScore[] = []
  const seen = new Set<string>()
  let total = 0
  for (const occasion of OCCASIONS) {
    if (!weights[occasion]) continue
    const target = weights[occasion] * TUNING.weeksNoRepeat
    for (const season of SEASONS) {
      const list = outfitsFor(items, occasion, season)
      list.forEach(o => seen.add(key(o)))
      const effective = effectiveCount(list)
      // Reaches 0.8 when there are exactly enough different outfits
      const coverage = 1 - Math.exp((-1.61 * effective) / target)
      contexts.push({ occasion, season, count: list.length, effective, coverage })
      total += (coverage * weights[occasion]) / totalDays / SEASONS.length
    }
  }
  return { total: total * 100, contexts, outfitCount: seen.size }
}

const key = (o: Outfit) => o.items.map(g => g.id).sort().join('+')

function newOutfitsWith(owned: Garment[], c: Garment, weights: Weights): Outfit[] {
  const found = new Map<string, Outfit>()
  for (const occasion of OCCASIONS) if (weights[occasion]) for (const season of SEASONS)
    for (const o of outfitsFor([...owned, c], occasion, season))
      if (o.items.some(g => g.id === c.id)) found.set(key(o), o)
  return [...found.values()].sort((a, b) => b.quality - a.quality)
}

export function gainOf(owned: Garment[], c: Garment, weights: Weights, before = scoreWardrobe(owned, weights)): number {
  return Math.max(0, scoreWardrobe([...owned, c], weights).total - before.total)
}

/** What to look for next: every archetype scored against this wardrobe. */
export function suggest(owned: Garment[], weights: Weights, limit = 6): Suggestion[] {
  const before = scoreWardrobe(owned, weights)
  const all = ARCHETYPES.map(candidate => {
    const after = scoreWardrobe([...owned, candidate], weights)
    return { candidate, after, gain: Math.max(0, after.total - before.total) }
  }).sort((a, b) => b.gain - a.gain)
  const picked: typeof all = []
  for (const s of all) {
    if (s.gain < 0.05 || picked.length >= limit) break
    // Keep the list varied: at most two colours of the same kind
    if (picked.filter(p => p.candidate.kind === s.candidate.kind).length < 2) picked.push(s)
  }
  return picked.map(({ candidate, after, gain }) => ({
    label: candidate.name,
    candidate,
    gain,
    newOutfits: newOutfitsWith(owned, candidate, weights).length,
    helps: biggestLift(before, after, weights),
  }))
}

function biggestLift(before: WardrobeScore, after: WardrobeScore, weights: Weights): string {
  let best = after.contexts[0], lift = -1
  after.contexts.forEach((c, i) => {
    const d = (c.coverage - before.contexts[i].coverage) * weights[c.occasion]
    if (d > lift) { lift = d; best = c }
  })
  return best ? `${best.occasion}, ${best.season} weather` : ''
}

export function evaluatePurchase(owned: Garment[], candidate: Garment, weights: Weights): PurchaseReport {
  const before = scoreWardrobe(owned, weights)
  const after = scoreWardrobe([...owned, candidate], weights)
  const gain = Math.max(0, after.total - before.total)
  const best = Math.max(0.01, ...ARCHETYPES.map(a => gainOf(owned, a, weights, before)))
  const efficiency = gain / best
  const newOutfits = newOutfitsWith(owned, candidate, weights)
  const duplicates = owned
    .map(garment => ({ garment, similarity: similarity(garment, candidate) }))
    .filter(d => d.similarity > 0.55)
    .sort((a, b) => b.similarity - a.similarity)
  const verdict = !newOutfits.length ? 'skip' : efficiency >= TUNING.buyAt ? 'buy' : efficiency >= TUNING.maybeAt ? 'maybe' : 'skip'

  const reasons: string[] = []
  if (!newOutfits.length) reasons.push('It completes no outfit with what you own.')
  else {
    reasons.push(`Adds ${newOutfits.length} ${newOutfits.length === 1 ? 'outfit' : 'outfits'} and ${gain.toFixed(1)} points.`)
    reasons.push(gain < 0.5
      ? 'Those outfits look almost the same as ones you already have.'
      : `Helps most with ${biggestLift(before, after, weights)}.`)
  }
  if (duplicates.length) reasons.push(`Close to your ${duplicates[0].garment.name}.`)
  return {
    candidate, verdict, before, after, gain, efficiency, newOutfits, duplicates, reasons,
    costPerOutfit: candidate.price && newOutfits.length ? candidate.price / newOutfits.length : undefined,
  }
}

/** Points lost if the piece left the wardrobe. Lowest first = least useful. */
export function rankOwned(owned: Garment[], weights: Weights): { garment: Garment; value: number }[] {
  const full = scoreWardrobe(owned, weights).total
  return owned
    .map(garment => ({ garment, value: Math.max(0, full - scoreWardrobe(owned.filter(g => g.id !== garment.id), weights).total) }))
    .sort((a, b) => a.value - b.value)
}
