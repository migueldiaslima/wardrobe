import { lab } from '../engine/color'
import { openShirt } from '../engine/engine'
import type { Garment } from '../types'
import { ideaOf, isIdea, type Fabric, type Style } from './ideas'

// What he likes, learned from his answers. A small logistic model over plain words such as "corduroy" or "burgundy", so it
// can say what it learned. It runs on the device and needs no more than a few dozen answers.

export type Why = 'colour' | 'fabric' | 'piece' | 'much' | 'plain' | 'own'
export interface Answer {
  /** null = not sure. That teaches nothing, but the card does not come back */
  yes: boolean | null
  /** Why not. 'own' = he has one like it, which says nothing about his taste */
  why?: Why
  /** Said to a recommendation: he wants to buy it. false = off his list again */
  want?: boolean
  /** Taken back: as if it was never answered. Kept, so that other devices hear of it */
  off?: boolean
  /** The words the thing had when he answered, with their weight */
  words: Record<string, number>
  at: number
}
/** Answers by what they are about: "idea:<slug>" or the key of a look. The newest answer counts. */
export type Answers = Record<string, Answer>

const said = (g: Garment) => `${g.kind} ${g.name} ${g.details ?? ''}`.toLowerCase()

export function colourOf(hex: string): string {
  const { L, C, h } = lab(hex)
  if (C < 9) return L < 26 ? 'black' : L > 84 ? 'white' : 'grey'
  if (h > 225 && h < 305) return L > 62 ? 'light blue' : L < 32 ? 'navy' : 'blue'
  if (h >= 305 || h < 24) return L > 65 ? 'pink' : 'burgundy'
  if (h >= 105) return 'green'
  if (h < 45 && C < 20 && L > 72) return 'pink'
  // Yellow to red: cream and beige are pale, brown is dark or dull, the rest is rust
  if (L > 84) return 'white'
  if (C > 38 && L < 60 && h < 62) return 'rust'
  if (L < 55) return h > 92 ? 'green' : 'brown'
  return 'beige'
}

const NAMES: [RegExp, string][] = [[/burgundy|wine|maroon/, 'burgundy'], [/rust|terracotta|orange/, 'rust'], [/light (blue|wash)|sky blue/, 'light blue'], [/navy|dark blue/, 'navy'], [/brown|chocolate|tobacco|\btan\b/, 'brown'], [/green|olive|sage|khaki/, 'green'],
  [/pink/, 'pink'], [/off-white|white|cream|ecru|ivory/, 'white'], [/beige|camel|stone|oatmeal|sand/, 'beige'], [/charcoal|gr[ea]y/, 'grey'], [/black/, 'black'], [/blue|indigo/, 'blue']]
/** The colour in its name is what he sees, so it goes before the measured one: a dark brown can measure as black. */
export const colourIn = (g: Garment): string => NAMES.find(([r]) => r.test(g.name.toLowerCase()))?.[1] ?? colourOf(g.color)

const FABRICS: [RegExp, Fabric][] = [[/corduroy|\bcord\b/, 'corduroy'], [/suede|nubuck/, 'suede'], [/cable/, 'cable'], [/mohair|brushed|fuzzy|alpaca|boucl/, 'brushed'], [/waffle|thermal/, 'waffle'], [/denim|jeans/, 'denim'],
  [/linen/, 'linen'], [/leather/, 'leather'], [/\bribbed|\brib\b/, 'rib'], [/wool|flannel|tweed|cashmere/, 'wool'], [/fleece|hoodie|sweatshirt/, 'fleece'], [/nylon|padded|puffer|parka/, 'nylon'], [/canvas|twill/, 'canvas'], [/knit|sweater|merino/, 'knit']]
export const fabricOf = (g: Garment): Fabric => (isIdea(g) ? g.fabric : FABRICS.find(([r]) => r.test(said(g)))?.[1] ?? 'plain')
export function styleOf(g: Garment): Style {
  if (isIdea(g)) return g.style
  return /hoodie|sweatshirt|cargo|varsity|graphic|boxy|skate|rugby|track/.test(said(g)) || g.formality <= 2 ? 'street' : g.formality >= 3.5 ? 'smart' : 'base'
}
const FAMILIES: [RegExp, string][] = [[/hoodie|sweatshirt/, 'hoodie'], [/overshirt|shacket/, 'overshirt'], [/t-shirt|\btee\b|long sleeve top/, 't-shirt'], [/polo|rugby/, 'polo'], [/blazer/, 'blazer'], [/loafer|derby|oxford shoe|dress shoe/, 'smart shoes'], [/boot/, 'boots'],
  [/overcoat|\bcoat|parka|puffer/, 'coat'], [/jacket|bomber/, 'jacket'], [/shirt/, 'shirt'], [/jeans/, 'jeans'], [/trousers|chinos|pants|slacks/, 'trousers'], [/short/, 'shorts'], [/sneaker|trainer|runner/, 'sneakers'], [/sweater|knit|cardigan|roll neck|zip|jumper/, 'knit']]
export const familyOf = (g: Garment): string => FAMILIES.find(([r]) => r.test(g.kind.toLowerCase()))?.[1] ?? { top: 't-shirt', mid: 'knit', outer: 'jacket', bottom: 'trousers', shoes: 'sneakers' }[g.slot]

const STRONG = new Set(['burgundy', 'rust', 'green', 'pink', 'light blue'])
/** 0 to 1: how much a piece asks for attention. */
export function loudness(g: Garment): number {
  const own = isIdea(g) ? g.loud : { corduroy: 0.5, suede: 0.4, cable: 0.5, brushed: 0.6 }[fabricOf(g) as string] ?? 0.2
  return Math.min(1, own + (STRONG.has(colourIn(g)) ? 0.25 : 0) + (g.pattern === 'bold' ? 0.3 : g.pattern === 'subtle' ? 0.12 : 0))
}

export type Words = Record<string, number>
export function wordsOf(g: Garment): Words {
  const loud = loudness(g)
  return { [`colour:${colourIn(g)}`]: 1, [`fabric:${fabricOf(g)}`]: 1, [`piece:${familyOf(g)}`]: 1, [`style:${styleOf(g)}`]: 1, ...(g.pattern !== 'solid' ? { [`pattern:${g.pattern}`]: 1 } : {}), loud: 2 * loud, plain: Math.max(0, 1 - 2.5 * loud) }
}

/** An outfit: how its pieces sit together, and its pieces at a lower weight. */
export function wordsOfOutfit(items: Garment[]): Words {
  const out: Words = {}, add = (k: string, v: number) => { out[k] = (out[k] ?? 0) + v }
  for (const g of items) for (const [k, v] of Object.entries(wordsOf(g))) if (k !== 'colour:white' && k !== 'loud' && k !== 'plain') add(k, 0.35 * v)
  // From the skin outwards, whatever order they came in. An open shirt lies over the t-shirt
  const shirt = openShirt(items), depth = (g: Garment) => (g.slot === 'outer' ? 3 : g.slot === 'mid' ? 2 : g === shirt ? 1 : 0)
  const upper = items.filter(g => g.slot !== 'bottom' && g.slot !== 'shoes').sort((a, b) => depth(a) - depth(b)), seen = upper[upper.length - 1], bottom = items.find(g => g.slot === 'bottom')
  if (seen && bottom) { const d = Math.abs(lab(seen.color).L - lab(bottom.color).L); add(d > 28 ? 'mix:light with dark' : d < 13 ? 'mix:one tone' : 'mix:soft contrast', 1) }
  if (upper.length > 1 && /polo|shirt/.test(familyOf(upper[0])) && familyOf(upper[0]) !== 't-shirt') add('mix:collar under a layer', 1)
  if (shirt) add('mix:open shirt over a t-shirt', 1)
  else if (upper.length > 1 && familyOf(upper[0]) === 't-shirt') add('mix:t-shirt under a layer', 0.6)
  const loud = items.reduce((n, g) => n + loudness(g), 0) / items.length
  add('loud', 2 * loud); add('plain', Math.max(0, 1 - 2.5 * loud))
  return out
}

/**
 * The answers with the words of today. What he answered about is still known in most cases, so a better name for a colour
 * or a mistake in the words does not stay in old answers.
 */
export function refreshed(answers: Answers, garments: Garment[]): Answers {
  const by = new Map(garments.map(g => [g.id, g]))
  return Object.fromEntries(Object.entries(answers).map(([k, a]) => {
    if (a.off || a.yes === null) return [k, a]
    const idea = ideaOf(k), items = k.startsWith('look:') ? k.split(':').pop()!.split('+').map(id => by.get(id)) : []
    const words = idea ? wordsOf(idea) : items.length && items.every(g => !!g) ? wordsOfOutfit(items as Garment[]) : a.words
    return [k, { ...a, words }]
  }))
}

/** How sure the model is before any answer, per group of words. Larger = learns faster. */
const SPREAD: Record<string, number> = { colour: 1, fabric: 0.9, piece: 0.8, style: 0.7, pattern: 0.8, mix: 0.9, loud: 0.6, plain: 0.6 }
const group = (w: string) => w.split(':')[0]
/** Before any answer most of the catalogue is fine: it holds no tight cut and nothing silly */
const START = 0.35

export interface Taste {
  /** How many answers it rests on */
  n: number
  /** 0 to 1: how likely he says yes */
  like: (w: Words) => number
  /** How unsure that is. 0 = knows, about 1 = no idea */
  doubt: (w: Words) => number
  /** Every word with an opinion, strongest first. value above 0 = likes it */
  opinions: { word: string; value: number }[]
}

/** What an answer says. A reason points at the words to blame, so the rest of the piece is not held against it. */
function lessons(a: Answer): { w: Words; y: number; weight: number }[] {
  const only = (f: (k: string) => boolean) => Object.fromEntries(Object.entries(a.words).filter(([k]) => f(k)))
  if (a.off || a.yes === null || a.why === 'own') return []
  if (a.yes || !a.why) return [{ w: a.words, y: a.yes ? 1 : 0, weight: a.want ? 1.6 : 1 }]
  if (a.why === 'much') return [{ w: { loud: Math.max(1, a.words.loud ?? 1) }, y: 0, weight: 1.4 }]
  if (a.why === 'plain') return [{ w: { plain: Math.max(1, a.words.plain ?? 1) }, y: 0, weight: 1.4 }]
  // In an outfit the colours are to blame together, and so is a piece over another
  const blamed = only(k => group(k) === a.why || (group(k) === 'mix' && (a.why === 'piece') === / (under|over) /.test(k) && a.why !== 'fabric'))
  return [{ w: Object.keys(blamed).length ? blamed : a.words, y: 0, weight: 1.6 }]
}

export function learn(answers: Answers): Taste {
  const given = Object.values(answers).filter(a => !a.off && a.yes !== null), data = given.flatMap(lessons)
  const names = [...new Set(data.flatMap(d => Object.keys(d.w)))], at = new Map(names.map((n, i) => [n, i])), n = names.length
  const vars = names.map(k => SPREAD[group(k)] ** 2 || 0.5), beta = new Float64Array(n)
  const rows = data.map(d => ({ y: d.y, weight: d.weight, x: Object.entries(d.w).map(([k, v]): [number, number] => [at.get(k)!, v]) }))
  // Newton steps towards the most likely opinions. H keeps how sure each of them is
  let L: Float64Array[] = []
  for (let step = 0; step < 12; step++) {
    const g = Float64Array.from(beta, (b, i) => -b / vars[i]), H = names.map((_, i) => { const r = new Float64Array(n); r[i] = 1 / vars[i]; return r })
    for (const r of rows) {
      const p = sig(START + r.x.reduce((s, [i, v]) => s + v * beta[i], 0)), k = r.weight * p * (1 - p)
      for (const [i, v] of r.x) { g[i] += r.weight * (r.y - p) * v; for (const [j, u] of r.x) H[i][j] += k * v * u }
    }
    L = cholesky(H)
    const d = solve(L, g)
    let move = 0
    d.forEach((v, i) => { beta[i] += v; move = Math.max(move, Math.abs(v)) })
    if (move < 1e-4) break
  }
  const score = (w: Words) => START + Object.entries(w).reduce((s, [k, v]) => s + v * (beta[at.get(k)!] ?? 0), 0)
  return {
    n: given.length,
    like: w => sig(score(w)),
    doubt: w => {
      const x = new Float64Array(n)
      let fresh = 0
      for (const [k, v] of Object.entries(w)) { const i = at.get(k); if (i === undefined) fresh += v * v * (SPREAD[group(k)] ** 2 || 0.5); else x[i] = v }
      const y = n ? forward(L, x) : x
      return Math.sqrt(fresh + y.reduce((s, v) => s + v * v, 0))
    },
    opinions: names.map((word, i) => ({ word, value: beta[i] })).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)),
  }
}
const sig = (x: number) => 1 / (1 + Math.exp(-x))
function cholesky(A: Float64Array[]): Float64Array[] {
  const n = A.length, L = A.map(() => new Float64Array(n))
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[i][j]
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]
    L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j][j]
  }
  return L
}
function forward(L: Float64Array[], b: Float64Array): Float64Array {
  const y = new Float64Array(b.length)
  for (let i = 0; i < b.length; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i] }
  return y
}
function solve(L: Float64Array[], b: Float64Array): Float64Array {
  const y = forward(L, b), n = b.length, x = new Float64Array(n)
  for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i] }
  return x
}

const PLURAL: Record<string, string> = { 'piece:t-shirt': 't-shirts', 'piece:polo': 'polos', 'piece:shirt': 'shirts', 'piece:knit': 'knits', 'piece:hoodie': 'hoodies', 'piece:overshirt': 'overshirts', 'piece:blazer': 'blazers', 'piece:jacket': 'jackets', 'piece:coat': 'coats',
  'style:smart': 'smart pieces', 'style:street': 'streetwear', 'style:base': 'everyday pieces', 'fabric:plain': 'plain cotton', 'fabric:cable': 'cable knit', 'fabric:rib': 'ribbed knit', 'fabric:brushed': 'brushed knits', 'fabric:knit': 'fine knits', 'fabric:fleece': 'heavy sweatshirt cotton', 'fabric:nylon': 'nylon and mesh',
  'pattern:subtle': 'fine stripes', 'pattern:bold': 'checks and wide stripes', 'colour:white': 'white and cream', loud: 'pieces that stand out', plain: 'very plain pieces' }
export const inWords = (w: string): string => PLURAL[w] ?? w.split(':').pop()!
