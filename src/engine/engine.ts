import type {
  ContextScore, Garment, Occasion, Outfit, PurchaseReport, Season, Slot, Suggestion, WardrobeScore, Weights,
} from '../types'
import { colorMatch, deltaE, lab } from './color'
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
    warm: { top: 0.9, mid: 0.85, outer: 0, bottom: 0.7, shoes: 0.4 },
    // The layer comes off indoors, so both pieces are seen about equally
    cold: { top: 0.85, mid: 0.85, outer: 0.85, bottom: 0.7, shoes: 0.4 },
  } as Record<Season, Record<Slot, number>>,
  /** What a thin t-shirt is worth at work, next to a dense one */
  thinAtWork: 0.4,
  /** A light jacket straight over a top, next to a sweater over it */
  jacketOverTop: 0.9,
  /** A light jacket over a sweater or an open shirt: seen outside, off indoors. 0 = the same outfit, 1 = another one */
  jacketOverLayer: 0.5,
  /** A shirt worn open over a t-shirt. Crisp ones look less natural open, and two of the same colour melt together */
  openCrisp: 0.85,
  openSame: 0.75,
  /** An open shirt is this much more casual than a closed one */
  openCasual: 1,
  /** Heavy coats: how many dress levels more casual than the outfit is still fine, and how many dressier */
  coatBelow: 1,
  coatAbove: 2,
  /** Heavy coats: share of winter outfits newly covered */
  coatBuy: 0.5,
  coatMaybe: 0.25,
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

function patternMatch(a: Garment, b: Garment): number {
  const pats = [a.pattern, b.pattern]
  return pats.every(p => p === 'bold') ? 0.35 : pats.includes('bold') && pats.includes('subtle') ? 0.7 : 1
}

/** Names from the app may hold signs that keep a word on one line */
const words = (g: Garment) => `${g.kind} ${g.name}`.toLowerCase().replace(/\u2060/g, '').replace(/[\u2010\u2011]/g, '-')
/** A polo worn as a layer. A polo neck is a turtleneck, so it does not count. */
const poloLayer = (g: Garment) => g.slot === 'mid' && /\bpolo\b(?![ -]?neck)|\brugby\b/.test(words(g))
const collaredTop = (g: Garment) => g.slot === 'top' && /\bpolo\b(?![ -]?neck)|(^| )shirt\b/.test(words(g).replace(/\bt[ -]shirt/g, 'tee'))
/** Two collars on top of each other. A blazer or an overshirt over a shirt is fine. */
const twoCollars = (a: Garment, b: Garment) => (poloLayer(a) && collaredTop(b)) || (poloLayer(b) && collaredTop(a))

/** A shirt with buttons all the way down, not too formal and not tight. Those can be worn open over a t-shirt. */
export const canOpen = (g: Garment) => g.slot === 'top' && g.fit !== 'slim' && g.formality < 4.5
  && /\bshirt\b|\bflannel\b/.test(words(g).replace(/\bt[ -]?shirt|polo[ -]?shirt|sweat[ -]?shirt|under[ -]?shirt|long[ -]sleeve shirt|rugby[ -]?shirt/g, '')) && !/\bpolo\b|\brugby\b|\bhenley\b/.test(words(g))
const underOpen = (g: Garment) => g.slot === 'top' && /\bt[ -]?shirt\b|\btee\b|\btank\b/.test(words(g)) && !/\bpolo\b/.test(words(g))
/** The shirt that is worn open in this outfit, if there is one. Then the t-shirt under it is the other top. */
export function openShirt(items: Garment[]): Garment | undefined {
  const tops = items.filter(g => g.slot === 'top')
  return tops.length > 1 && tops.some(underOpen) ? tops.find(canOpen) : undefined
}
/** Is there something over the top that is no jacket? */
export const layered = (items: Garment[]) => items.some(g => g.slot === 'mid') || !!openShirt(items)

/** The same shirt as a layer. `closed` leads back to the piece he owns. */
const opened = new WeakMap<Garment, Garment>(), closed = new WeakMap<Garment, Garment>()
function asLayer(g: Garment): Garment {
  let o = opened.get(g)
  if (!o) { opened.set(g, (o = { ...g, slot: 'mid', formality: Math.max(Math.min(2, g.formality), g.formality - TUNING.openCasual) })); closed.set(o, g) }
  return o
}
function openWorth(tee: Garment, shirt: Garment): number {
  const crisp = /oxford|poplin|dress|formal/.test(words(shirt)) ? TUNING.openCrisp : 1
  const same = deltaE(tee.color, shirt.color) < 14 || [tee, shirt].every(g => lab(g.color).L > 85 && lab(g.color).C < 10)
  return crisp * (same ? TUNING.openSame : 1)
}

/** 0 to 1. Do these two pieces work in the same outfit? */
export const pairScore = remember((a: Garment, b: Garment): number => {
  if (!overlap(a.occasions, b.occasions) || !overlap(a.seasons, b.seasons) || twoCollars(a, b)) return 0
  const d = Math.abs(a.formality - b.formality)
  const formal = d <= 1 ? 1 : d <= 2 ? 0.65 : 0.2
  return formal * patternMatch(a, b) * colorMatch(a.color, b.color)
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

/** Overcoats and padded coats are heavy, jackets are light, unless the piece says otherwise. */
export function isHeavy(g: Garment): boolean {
  if (g.slot !== 'outer') return false
  if (g.coat) return g.coat === 'heavy'
  return /coat|puffer|parka|(^| )down|padded|quilted|shearling/.test(g.kind) && !/raincoat|rain coat/.test(g.kind)
}

/**
 * axes: top, layer (sweater, open shirt or light jacket), bottom, shoes. outside: how many outfits each one is worth with
 * the light jackets that go over it, 1 = none. Those are no combinations of their own.
 */
interface Grid { axes: (Garment | null)[][]; quality: Float64Array; count: number; outside: Float64Array; /** 0.5 for an open shirt outfit that is worn in both seasons, so that it counts once in all */ share: Float64Array }

/** One outfit with these jackets over it, one at a time or none. A jacket makes it partly another outfit. */
function worthOutside(jackets: Garment[]): number {
  const s = TUNING.jacketOverLayer, all = [null, ...jackets]
  return all.reduce((sum, a) => sum + 1 / all.reduce((c, b) => c + 1 - s * (1 - (a === b ? 1 : a && b ? similarity(a, b) : 0)), 0), 0)
}

/**
 * Quality of every combination, 0 where it does not work.
 * Warm: top + bottom + shoes, with or without an open shirt. Cold: the same plus a sweater, an open shirt or a light jacket.
 * Heavy coats and a jacket over a sweater are no combinations of their own, so they are not in the list.
 */
function grid(items: Garment[], occasions: Occasion[], season: Season): Grid {
  const bits = (g: Garment) => occasions.reduce((m, o, i) => (g.occasions.includes(o) ? m | (1 << i) : m), 0)
  const pool = items.filter(g => bits(g) && g.seasons.includes(season) && !isHeavy(g))
  const by = (s: Slot) => pool.filter(g => g.slot === s)
  const tops = by('top'), bottoms = by('bottom'), shoes = by('shoes')
  const shirts = tops.some(underOpen) ? tops.filter(canOpen).map(asLayer) : []
  const layers: (Garment | null)[] = season === 'cold' ? [...by('mid'), ...by('outer'), ...shirts] : [null, ...shirts]
  const quality = new Float64Array(tops.length * layers.length * bottoms.length * shoes.length)
  const table = (a: (Garment | null)[], b: (Garment | null)[]) => a.map(x => b.map(y => {
    const v = x && y ? pairScore(x, y) : 1
    return v >= TUNING.minPair ? v : 0
  }))
  const tl = table(tops, layers).map((row, i) => row.map((v, j) => { const shirt = layers[j] && closed.get(layers[j]!); return shirt && !(underOpen(tops[i]) && shirt !== tops[i]) ? 0 : v })), tb = table(tops, bottoms), ts = table(tops, shoes)
  const lb = table(layers, bottoms), ls = table(layers, shoes), bs = table(bottoms, shoes)
  // All pieces must share at least one occasion
  const all = (1 << occasions.length) - 1
  const mt = tops.map(bits), ml = layers.map(l => (l ? bits(l) : all)), mb = bottoms.map(bits), ms = shoes.map(bits)
  const onlyWork = occasions.length === 1 && occasions[0] === 'work'
  // Which light jackets go over what, one bit per jacket
  const jackets = season === 'cold' ? by('outer').slice(0, 30) : [], outside = new Float64Array(quality.length).fill(1), known = new Map<number, number>()
  const goes = (list: (Garment | null)[]) => list.map(g => (g && g.slot !== 'outer' ? jackets.reduce((m, j, i) => (pairScore(j, g) >= TUNING.minPair ? m | (1 << i) : m), 0) : 0))
  const [jt, jl, jb, js] = [tops, layers, bottoms, shoes].map(goes), mj = jackets.map(bits)
  const worth = (mask: number, days: number) => {
    const on = jackets.filter((_, i) => mask & (1 << i) && mj[i] & days), key = on.reduce((m, j) => m | (1 << jackets.indexOf(j)), 0)
    let w = known.get(key)
    if (w === undefined) known.set(key, (w = worthOutside(on)))
    return w
  }
  const share = new Float64Array(quality.length).fill(1), always = (g: Garment) => g.seasons.length > 1
  let at = 0, count = 0
  tops.forEach((t, i) => layers.forEach((l, j) => {
    const shirt = l && closed.get(l)
    // Under an open shirt a thin t-shirt is fine: the shirt stays on
    const upper = tl[i][j] * (t.thin && onlyWork && !shirt ? TUNING.thinAtWork : 1) * (l?.slot === 'outer' ? TUNING.jacketOverTop : 1) * (shirt ? openWorth(t, shirt) : 1)
    for (let b = 0; b < bottoms.length; b++) for (let s = 0; s < shoes.length; s++) {
      const k = at++
      if (!tl[i][j] || !(mt[i] & ml[j] & mb[b] & ms[s])) continue
      const pairs = tl[i][j] * tb[i][b] * ts[i][s] * lb[j][b] * ls[j][s] * bs[b][s]
      if (!pairs) continue
      quality[k] = (upper / tl[i][j]) * pairs ** (l ? 1 / 6 : 1 / 3)
      const over = jt[i] & jl[j] & jb[b] & js[s]
      if (shirt && [t, l, bottoms[b]!, shoes[s]!].every(always)) share[k] = 0.5
      if (over) outside[k] = worth(over, mt[i] & ml[j] & mb[b] & ms[s])
      count++
    }
  }))
  return { axes: [tops, layers, bottoms, shoes], quality, count, outside, share }
}

function listOf({ axes: [tops, layers, bottoms, shoes], quality }: Grid): Outfit[] {
  const out: Outfit[] = []
  let i = 0
  for (const t of tops) for (const l of layers) for (const b of bottoms) for (const s of shoes) {
    const q = quality[i++]
    if (q) out.push({ items: [t, l && (closed.get(l) ?? l), b, s].filter((g): g is Garment => !!g), quality: q })
  }
  return out
}

export const outfitsFor = (items: Garment[], occasion: Occasion, season: Season): Outfit[] => listOf(grid(items, [occasion], season))

/**
 * Number of genuinely different outfits.
 * Each outfit counts as quality / (how crowded its neighbourhood is), so a second
 * black t-shirt adds combinations but almost no variety. How alike two outfits are is a
 * product over the slots, so the crowding is summed one slot at a time, not pair by pair.
 */
function effective({ axes, quality, count, outside, share }: Grid, season: Season, weigh = true): number {
  if (!count) return 0
  let crowd = Float64Array.from(quality, q => (q ? 1 : 0))
  let stride = crowd.length
  for (const axis of axes) {
    const n = axis.length, block = stride
    stride /= n
    if (n === 1) continue
    const seen = TUNING.visibility[season]
    const keep = axis.map(a => axis.map(b => (a === b ? 1 : 1 - seen[(a ?? b)!.slot] * (1 - (a && b ? similarity(a, b) : 0)))))
    const next = new Float64Array(crowd.length)
    for (let start = 0; start < crowd.length; start += block) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = keep[i][j], to = start + i * stride, from = start + j * stride
      for (let r = 0; r < stride; r++) next[to + r] += k * crowd[from + r]
    }
    crowd = next
  }
  let sum = 0
  for (let i = 0; i < quality.length; i++) if (quality[i]) sum += ((weigh ? quality[i] : share[i]) * outside[i]) / crowd[i]
  return sum
}

/** Every outfit of a season once, whatever the occasions it works for. */
const seasonGrid = (items: Garment[], weights: Weights, season: Season) => grid(items, OCCASIONS.filter(o => weights[o]), season)

/**
 * Does a heavy coat go over this finished outfit, for this occasion?
 * It may be dressier than the outfit, but not much more casual than its dressiest piece.
 */
export function coatSuits(coat: Garment, items: Garment[], occasion: Occasion): boolean {
  if (![coat, ...items].every(g => g.occasions.includes(occasion)) || !coat.seasons.includes('cold')) return false
  const dressiest = Math.max(...items.map(g => g.formality))
  if (dressiest - coat.formality > TUNING.coatBelow || coat.formality - dressiest > TUNING.coatAbove) return false
  return items.every(g => patternMatch(coat, g) * colorMatch(coat.color, g.color) >= TUNING.minPair)
}

/** How many winter outfits a heavy coat suits, and how many of those have no heavy coat yet. */
export function coatNeed(owned: Garment[], coat: Garment, weights: Weights): { suits: number; fresh: number; total: number; outfits: Outfit[] } {
  const mine = owned.filter(g => g.id !== coat.id && isHeavy(g)), days = OCCASIONS.filter(o => weights[o])
  // Over a sweater or another layer. A light jacket is already the coat of its outfit.
  const all = listOf(seasonGrid(owned, weights, 'cold')).filter(o => layered(o.items))
  const outfits: Outfit[] = []
  let fresh = 0
  for (const o of all) {
    const on = days.filter(d => coatSuits(coat, o.items, d))
    if (!on.length) continue
    outfits.push(o)
    if (on.some(d => !mine.some(c => coatSuits(c, o.items, d)))) fresh++
  }
  return { suits: outfits.length, fresh, total: all.length, outfits }
}

/** Coats and light jackets from this list that go over a finished winter outfit, best first. */
export function coatsOver(list: Garment[], o: Outfit): Garment[] {
  const days = OCCASIONS.filter(d => o.items.every(g => g.occasions.includes(d)))
  if (!layered(o.items)) return []
  const score = (c: Garment) => o.items.reduce((s, g) => s + colorMatch(c.color, g.color), 0) / o.items.length
    - 0.1 * Math.abs(c.formality - Math.max(...o.items.map(g => g.formality)))
  return list
    .filter(c => c.slot === 'outer' && !o.items.includes(c) && c.seasons.includes('cold')
      && (isHeavy(c) ? days.some(d => coatSuits(c, o.items, d)) : o.items.every(g => pairScore(c, g) >= TUNING.minPair)))
    .sort((a, b) => score(b) - score(a))
}

/** The finished winter outfits a light jacket goes over, with the jacket on. The best first. */
export function overLayers(owned: Garment[], jacket: Garment, weights: Weights): { outfits: Outfit[]; total: number } {
  if (jacket.slot !== 'outer' || isHeavy(jacket)) return { outfits: [], total: 0 }
  const all = listOf(seasonGrid(owned.filter(g => g.id !== jacket.id), weights, 'cold')).filter(o => layered(o.items))
  const pair = (o: Outfit) => o.items.reduce((s, g) => s + pairScore(jacket, g), 0) / o.items.length
  return { total: all.length, outfits: all.filter(o => coatsOver([jacket], o).length).map(o => ({ ...withCoat(o, jacket), quality: o.quality * pair(o) })).sort((a, b) => b.quality - a.quality) }
}

/** The outfit with a coat on, in the order you put things on. */
export function withCoat(o: Outfit, coat?: Garment): Outfit {
  if (!coat) return o
  const at = o.items.findIndex(g => g.slot === 'bottom')
  return { ...o, items: [...o.items.slice(0, at), coat, ...o.items.slice(at)] }
}

/** Winter outfits as you would leave the house: with the best coat you own on top. */
export const finished = (o: Outfit, owned: Garment[]): Outfit =>
  o.items.some(g => g.slot === 'outer') ? o : withCoat(o, coatsOver(owned, o)[0])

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

/**
 * Every outfit of the wardrobe once, in the order worth preparing: the best first, each as different
 * as possible from all the ones before it. Coats that only go on top are left out.
 */
export function everyOutfit(owned: Garment[], weights: Weights): Outfit[] {
  // An open shirt outfit may be in both seasons
  const left = [...new Map(SEASONS.flatMap(season => listOf(seasonGrid(owned, weights, season))).map(o => [key(o), o])).values()]
  // Sum of the likeness to everything picked so far, kept per outfit so each pick stays cheap
  const alike = new Float64Array(left.length), used = new Uint8Array(left.length), out: Outfit[] = []
  while (out.length < left.length) {
    let best = -1, top = -Infinity
    for (let i = 0; i < left.length; i++) if (!used[i]) {
      const v = left[i].quality - (out.length ? (0.5 * alike[i]) / out.length : 0)
      if (v > top) { top = v; best = i }
    }
    used[best] = 1
    const pick = left[best]
    out.push(pick)
    for (let i = 0; i < left.length; i++) if (!used[i]) {
      const items = left[i].items
      alike[i] += items.reduce((t, g) => t + Math.max(0, ...pick.items.map(x => similarity(g, x))), 0) / items.length
    }
  }
  return out
}

export function contextScores(items: Garment[], weights: Weights): ContextScore[] {
  return OCCASIONS.filter(o => weights[o]).flatMap(occasion => SEASONS.map(season => {
    const g = grid(items, [occasion], season)
    const eff = effective(g, season)
    // Reaches 0.8 when there are exactly enough different outfits
    const coverage = 1 - Math.exp((-1.61 * eff) / (weights[occasion] * TUNING.weeksNoRepeat))
    return { occasion, season, count: g.count, effective: eff, coverage }
  }))
}

export function totalOf(contexts: ContextScore[], weights: Weights): number {
  const days = OCCASIONS.reduce((s, o) => s + weights[o], 0) || 1
  return (100 * contexts.reduce((s, c) => s + c.coverage * weights[c.occasion], 0)) / days / SEASONS.length
}

export const differentOf = (items: Garment[], weights: Weights) =>
  SEASONS.reduce((sum, season) => sum + effective(seasonGrid(items, weights, season), season, false), 0)

export function scoreWardrobe(items: Garment[], weights: Weights): WardrobeScore {
  const contexts = contextScores(items, weights)
  return {
    total: totalOf(contexts, weights), contexts,
    outfitCount: SEASONS.reduce((n, season) => { const g = seasonGrid(items, weights, season); return n + g.quality.reduce((c, q, i) => (q ? c + g.share[i] : c), 0) }, 0),
    different: differentOf(items, weights),
  }
}

const key = (o: Outfit) => o.items.map(g => g.id).sort().join('+')

export function newOutfitsWith(owned: Garment[], c: Garment, weights: Weights): Outfit[] {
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
  const now = differentOf(owned, weights)
  const list: Suggestion[] = picked.map(({ candidate, contexts, gain }) => ({
    label: candidate.name,
    candidate,
    gain,
    different: Math.max(0, differentOf([...owned, candidate], weights) - now),
    helps: biggestLift(before, contexts, weights),
  }))
  // A coat adds no variety, so it gets its own line, and only when most winter outfits lack one
  const coats = ARCHETYPES.filter(isHeavy).map(candidate => ({ candidate, ...coatNeed(owned, candidate, weights) })).sort((x, y) => y.fresh - x.fresh)
  const top = coats[0]
  if (top?.total && top.fresh / top.total > TUNING.coatBuy) {
    list.push({ label: top.candidate.name, candidate: top.candidate, gain: 0, different: 0, helps: 'cold weather', need: { suits: top.suits, fresh: top.fresh, total: top.total } })
  }
  return list
}

function biggestLift(before: ContextScore[], after: ContextScore[], weights: Weights): string {
  let best = after[0], lift = -1
  after.forEach((c, i) => {
    const d = (c.coverage - before[i].coverage) * weights[c.occasion]
    if (d > lift) { lift = d; best = c }
  })
  return best ? `${best.occasion}, ${best.season} weather` : ''
}

/** The one way to say how many different outfits a piece adds, so no two places disagree. */
export const differentText = (n: number): string => {
  const r = Math.round(n)
  return r ? `about ${r} clearly different ${r === 1 ? 'outfit' : 'outfits'}` : 'no clearly different outfit'
}

function coatReasons({ suits, fresh, total }: { suits: number; fresh: number; total: number }, twin?: string): string[] {
  if (!total) return ['A heavy coat goes over a finished winter outfit. Add a top, a layer, a bottom and shoes first.']
  if (!suits) return [`Goes over none of your ${total} winter outfits.`]
  const out = [`Goes over ${suits} of your ${total} winter outfits.`]
  out.push(!fresh ? 'A heavy coat you own already covers all of them.'
    : fresh === suits ? 'You own no heavy coat for them yet.'
    : `You own no heavy coat yet for ${fresh} of them.`)
  if (twin) out.push(`Close to your ${twin}.`)
  return out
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
  const different = Math.max(0, after.different - before.different)
  if (isHeavy(candidate)) {
    const { outfits, ...need } = coatNeed(owned, candidate, weights)
    const share = need.total ? need.fresh / need.total : 0
    return {
      candidate, before, after, gain, efficiency: share, different, duplicates, need,
      verdict: share > TUNING.coatBuy ? 'buy' : share >= TUNING.coatMaybe ? 'maybe' : 'skip',
      newOutfits: outfits.map(o => withCoat(o, candidate)).sort((a, b) => b.quality - a.quality),
      reasons: coatReasons(need, duplicates[0]?.garment.name),
      costPerOutfit: candidate.price && need.fresh ? candidate.price / need.fresh : undefined,
    }
  }
  const verdict = !newOutfits.length && gain < 0.05 ? 'skip' : efficiency >= TUNING.buyAt ? 'buy' : efficiency >= TUNING.maybeAt ? 'maybe' : 'skip'

  const reasons: string[] = []
  if (!newOutfits.length) reasons.push('It completes no outfit with what you own.')
  else {
    reasons.push(`Adds ${differentText(different)}${gain >= 0.05 ? ` and ${gain.toFixed(1)} points` : ''}.`)
    reasons.push(gain < 0.5
      ? 'Those outfits look almost the same as ones you already have.'
      : `Helps most with ${biggestLift(before.contexts, after.contexts, weights)}.`)
  }
  const over = candidate.slot === 'outer' ? overLayers(owned, candidate, weights) : undefined
  if (over?.outfits.length) reasons.push(`Also goes over ${over.outfits.length === over.total ? `all ${over.total}` : `${over.outfits.length} of ${over.total}`} outfits with a sweater or an open shirt. Those count partly.`)
  if (duplicates.length) reasons.push(`Close to your ${duplicates[0].garment.name}.`)
  if (candidate.slot === 'top' && /t-shirt|tee\b/.test(candidate.kind) && weights.work) reasons.push(candidate.thin
    ? 'Thin fabric, so it counts for less at work.'
    : 'Feel the fabric first: a thin one is worth less at work.')
  return {
    candidate, verdict, before, after, gain, efficiency, different, newOutfits, duplicates, reasons, over,
    costPerOutfit: candidate.price && newOutfits.length ? candidate.price / Math.max(1, different) : undefined,
  }
}

/** Points lost if the piece left the wardrobe. Lowest first = least useful. */
export function rankOwned(owned: Garment[], weights: Weights): { garment: Garment; value: number }[] {
  const total = (items: Garment[]) => totalOf(contextScores(items, weights), weights)
  const full = total(owned)
  // Heavy coats are kept for warmth, not for variety
  return owned.filter(g => !isHeavy(g))
    .map(garment => ({ garment, value: Math.max(0, full - total(owned.filter(g => g.id !== garment.id))) }))
    .sort((a, b) => a.value - b.value)
}
