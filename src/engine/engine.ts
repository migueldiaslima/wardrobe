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
  visibility: {
    warm: { top: 0.9, mid: 0, outer: 0, bottom: 0.7, shoes: 0.4 },
    // The layer comes off indoors, so both pieces are seen about equally
    // The coat stays at the door, so it changes the look less
    cold: { top: 0.75, mid: 0.75, outer: 0.45, bottom: 0.7, shoes: 0.4 },
  } as Record<Season, Record<Slot, number>>,
  /** What a thin t-shirt is worth at work, next to a dense one */
  thinAtWork: 0.4,
  /** Cold weather without a coat: fine indoors, unfinished outside */
  noCoat: 0.85,
  /** A coat straight over a shirt or polo, or a casual jacket over anything */
  noLayer: 0.7,
  /** A dress coat straight over a t-shirt: possible, but bold */
  coatOverTee: 0.4,
  buyAt: 0.6,
  maybeAt: 0.3,
}

const overlap = <T,>(a: T[], b: T[]) => a.some(x => b.includes(x))

/** Garments are never changed in place, so a result per pair can be kept. */
function remember(f: (a: Garment, b: Garment) => number) {
  const known = new WeakMap<Garment, WeakMap<Garment, number>>()
  return (a: Garment, b: Garment): number => {
    let row = known.get(a)
    if (!row) known.set(a, (row = new WeakMap()))
    let v = row.get(b)
    if (v === undefined) row.set(b, (v = f(a, b)))
    return v
  }
}

/** 0 to 1. Do these two pieces work in the same outfit? */
export const pairScore = remember((a: Garment, b: Garment): number => {
  if (!overlap(a.occasions, b.occasions) || !overlap(a.seasons, b.seasons)) return 0
  const d = Math.abs(a.formality - b.formality)
  const formal = d <= 1 ? 1 : d <= 2 ? 0.65 : 0.2
  const pats = [a.pattern, b.pattern]
  const pattern = pats.every(p => p === 'bold') ? 0.35 : pats.includes('bold') && pats.includes('subtle') ? 0.7 : 1
  return formal * pattern * colorMatch(a.color, b.color)
})

/** 0 to 1. Would one replace the other? Different slots never do. */
export const similarity = remember((a: Garment, b: Garment): number => {
  if (a.slot !== b.slot) return 0
  if (a.id === b.id) return 1
  const color = Math.exp(-((deltaE(a.color, b.color) / 22) ** 2))
  const formal = Math.max(0, 1 - Math.abs(a.formality - b.formality) / 2.5)
  const kind = a.kind.toLowerCase() === b.kind.toLowerCase() ? 1 : 0.65
  const pattern = a.pattern === b.pattern ? 1 : 0.7
  const season = overlap(a.seasons, b.seasons) ? 1 : 0.3
  const fabric = !a.thin === !b.thin ? 1 : 0.7
  return color * formal * kind * pattern * season * fabric
})

interface Grid { axes: { slot: Slot; items: (Garment | null)[] }[]; quality: Float64Array; count: number }

const isTee = (g: Garment) => /t-shirt|tee\b|tank/.test(g.kind)

/** How complete the upper half is in cold weather. 0 = not dressed for it. */
export function layering(top: Garment, mid: Garment | null, coat: Garment | null): number {
  if (mid) return coat ? 1 : TUNING.noCoat
  if (!coat) return 0
  return isTee(top) && coat.formality >= 3 ? TUNING.coatOverTee : TUNING.noLayer
}

/**
 * Quality of every combination, 0 where it does not work.
 * Warm: top + bottom + shoes.
 * Cold: the same with a layer, a coat, or best of all the coat over the layer.
 */
function grid(items: Garment[], occasion: Occasion, season: Season): Grid {
  const pool = items.filter(g => g.occasions.includes(occasion) && g.seasons.includes(season))
  const by = (s: Slot) => pool.filter(g => g.slot === s)
  const cold = season === 'cold'
  const tops = by('top'), bottoms = by('bottom'), shoes = by('shoes')
  const mids = cold ? [null, ...by('mid')] : [null], coats = cold ? [null, ...by('outer')] : [null]
  const axes = [{ slot: 'top', items: tops }, { slot: 'mid', items: mids }, { slot: 'outer', items: coats }, { slot: 'bottom', items: bottoms }, { slot: 'shoes', items: shoes }] as Grid['axes']
  const quality = new Float64Array(tops.length * mids.length * coats.length * bottoms.length * shoes.length)
  // Log of each pair, so a combination is a sum. Pairs that clash are minus infinity.
  const table = (a: (Garment | null)[], b: (Garment | null)[]) => a.map(x => b.map(y => {
    const v = x && y ? pairScore(x, y) : 1
    return v >= TUNING.minPair ? Math.log(v) : -Infinity
  }))
  const tm = table(tops, mids), tc = table(tops, coats), tb = table(tops, bottoms), ts = table(tops, shoes)
  const mc = table(mids, coats), mb = table(mids, bottoms), ms = table(mids, shoes)
  const cb = table(coats, bottoms), cs = table(coats, shoes), bs = table(bottoms, shoes)
  let at = 0, count = 0
  tops.forEach((t, ti) => {
    const fabric = t.thin && occasion === 'work' ? TUNING.thinAtWork : 1
    mids.forEach((m, mi) => coats.forEach((c, ci) => {
      const upper = tm[ti][mi] + tc[ti][ci] + mc[mi][ci]
      const worn = cold ? layering(t, m, c) : 1
      const block = bottoms.length * shoes.length
      if (!worn || upper === -Infinity) { at += block; return }
      const n = 3 + (m ? 1 : 0) + (c ? 1 : 0), pairs = (n * (n - 1)) / 2
      for (let b = 0; b < bottoms.length; b++) {
        const half = upper + tb[ti][b] + mb[mi][b] + cb[ci][b]
        if (half === -Infinity) { at += shoes.length; continue }
        for (let s = 0; s < shoes.length; s++) {
          const sum = half + ts[ti][s] + ms[mi][s] + cs[ci][s] + bs[b][s]
          if (sum !== -Infinity) { quality[at] = fabric * worn * Math.exp(sum / pairs); count++ }
          at++
        }
      }
    }))
  })
  return { axes, quality, count }
}

export function outfitsFor(items: Garment[], occasion: Occasion, season: Season): Outfit[] {
  const { axes: [tops, mids, coats, bottoms, shoes], quality } = grid(items, occasion, season)
  const out: Outfit[] = []
  let i = 0
  for (const t of tops.items) for (const m of mids.items) for (const c of coats.items) for (const b of bottoms.items) for (const s of shoes.items) {
    const q = quality[i++]
    if (q) out.push({ items: [t, m, c, b, s].filter((g): g is Garment => !!g), quality: q })
  }
  return out
}

/**
 * Number of genuinely different outfits.
 * Each outfit counts as quality / (how crowded its neighbourhood is), so a second
 * black t-shirt adds combinations but almost no variety. How alike two outfits are is a
 * product over the slots, so the crowding is summed one slot at a time, not pair by pair.
 */
function effective({ axes, quality, count }: Grid, season: Season): number {
  if (!count) return 0
  let crowd = Float64Array.from(quality, q => (q ? 1 : 0))
  let stride = crowd.length
  for (const { slot, items } of axes) {
    const n = items.length, block = stride
    stride /= n
    if (n === 1) continue
    const seen = TUNING.visibility[season][slot]
    const keep = items.map(a => items.map(b => (a === b ? 1 : 1 - seen * (1 - (a && b ? similarity(a, b) : 0)))))
    const next = new Float64Array(crowd.length)
    for (let start = 0; start < crowd.length; start += block) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = keep[i][j], to = start + i * stride, from = start + j * stride
      for (let r = 0; r < stride; r++) next[to + r] += k * crowd[from + r]
    }
    crowd = next
  }
  let sum = 0
  for (let i = 0; i < quality.length; i++) if (quality[i]) sum += quality[i] / crowd[i]
  return sum
}

/** The best outfits first, each as different as possible from the ones before it. */
export function varied(outfits: Outfit[], limit: number): Outfit[] {
  const left = [...outfits].sort((a, b) => b.quality - a.quality).slice(0, 400), picked: Outfit[] = []
  while (left.length && picked.length < limit) {
    let best = 0, top = -1
    left.forEach((o, i) => {
      const repeats = picked.reduce((s, p) => s + o.items.reduce((t, g) => t + Math.max(0, ...p.items.map(x => similarity(g, x))), 0), 0) / (picked.length * o.items.length || 1)
      const v = o.quality - 0.5 * repeats
      if (v > top) { top = v; best = i }
    })
    const [o] = left.splice(best, 1)
    picked.push(o)
  }
  return picked
}

function contextScores(items: Garment[], weights: Weights): ContextScore[] {
  return OCCASIONS.filter(o => weights[o]).flatMap(occasion => SEASONS.map(season => {
    const g = grid(items, occasion, season)
    const eff = effective(g, season)
    // Reaches 0.8 when there are exactly enough different outfits
    const coverage = 1 - Math.exp((-1.61 * eff) / (weights[occasion] * TUNING.weeksNoRepeat))
    return { occasion, season, count: g.count, effective: eff, coverage }
  }))
}

function totalOf(contexts: ContextScore[], weights: Weights): number {
  const days = OCCASIONS.reduce((s, o) => s + weights[o], 0) || 1
  return (100 * contexts.reduce((s, c) => s + c.coverage * weights[c.occasion], 0)) / days / SEASONS.length
}

export function scoreWardrobe(items: Garment[], weights: Weights): WardrobeScore {
  const contexts = contextScores(items, weights)
  const seen = new Set<string>()
  for (const c of contexts) if (c.count) outfitsFor(items, c.occasion, c.season).forEach(o => seen.add(key(o)))
  return { total: totalOf(contexts, weights), contexts, outfitCount: seen.size }
}

const key = (o: Outfit) => o.items.map(g => g.id).sort().join('+')

function newOutfitsWith(owned: Garment[], c: Garment, weights: Weights): Outfit[] {
  const found = new Map<string, Outfit>()
  for (const occasion of OCCASIONS) if (weights[occasion]) for (const season of SEASONS)
    for (const o of outfitsFor([...owned, c], occasion, season))
      if (o.items.some(g => g.id === c.id)) found.set(key(o), o)
  return [...found.values()].sort((a, b) => b.quality - a.quality)
}

interface Option { candidate: Garment; contexts: ContextScore[]; gain: number }
const optionCache = new WeakMap<Garment[], { weights: string; options: Option[] }>()

/** Every archetype scored against this wardrobe, best first. Shared by the verdict, Compare and the suggestions. */
function options(owned: Garment[], weights: Weights): Option[] {
  const w = JSON.stringify(weights), hit = optionCache.get(owned)
  if (hit?.weights === w) return hit.options
  const before = totalOf(contextScores(owned, weights), weights)
  const list = ARCHETYPES.map(candidate => {
    const contexts = contextScores([...owned, candidate], weights)
    return { candidate, contexts, gain: Math.max(0, totalOf(contexts, weights) - before) }
  }).sort((a, b) => b.gain - a.gain)
  optionCache.set(owned, { weights: w, options: list })
  return list
}

/** What to look for next. */
export function suggest(owned: Garment[], weights: Weights, limit = 6): Suggestion[] {
  const before = contextScores(owned, weights)
  const all = options(owned, weights)
  const picked: typeof all = []
  for (const s of all) {
    if (s.gain < 0.05 || picked.length >= limit) break
    // Keep the list varied: at most two colours of the same kind
    if (picked.filter(p => p.candidate.kind === s.candidate.kind).length < 2) picked.push(s)
  }
  return picked.map(({ candidate, contexts, gain }) => ({
    label: candidate.name,
    candidate,
    gain,
    newOutfits: newOutfitsWith(owned, candidate, weights).length,
    helps: biggestLift(before, contexts, weights),
  }))
}

function biggestLift(before: ContextScore[], after: ContextScore[], weights: Weights): string {
  let best = after[0], lift = -1
  after.forEach((c, i) => {
    const d = (c.coverage - before[i].coverage) * weights[c.occasion]
    if (d > lift) { lift = d; best = c }
  })
  return best ? `${best.occasion}, ${best.season} weather` : ''
}

export function evaluatePurchase(owned: Garment[], candidate: Garment, weights: Weights): PurchaseReport {
  const before = scoreWardrobe(owned, weights)
  const after = scoreWardrobe([...owned, candidate], weights)
  // A near duplicate can shift the variety by a hair. Owning more never makes a wardrobe worse.
  after.total = Math.max(after.total, before.total)
  const gain = after.total - before.total
  const best = Math.max(0.01, options(owned, weights)[0]?.gain ?? 0)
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
      : `Helps most with ${biggestLift(before.contexts, after.contexts, weights)}.`)
  }
  if (duplicates.length) reasons.push(`Close to your ${duplicates[0].garment.name}.`)
  if (candidate.slot === 'top' && /t-shirt|tee\b/.test(candidate.kind) && weights.work) reasons.push(candidate.thin
    ? 'Thin fabric, so it counts for less at work.'
    : 'Feel the fabric first: a thin one is worth less at work.')
  return {
    candidate, verdict, before, after, gain, efficiency, newOutfits, duplicates, reasons,
    costPerOutfit: candidate.price && newOutfits.length ? candidate.price / newOutfits.length : undefined,
  }
}

/** Points lost if the piece left the wardrobe. Lowest first = least useful. */
export function rankOwned(owned: Garment[], weights: Weights): { garment: Garment; value: number }[] {
  const total = (items: Garment[]) => totalOf(contextScores(items, weights), weights)
  const full = total(owned)
  return owned
    .map(garment => ({ garment, value: Math.max(0, full - total(owned.filter(g => g.id !== garment.id))) }))
    .sort((a, b) => a.value - b.value)
}
