import type { ContextScore, Garment, Occasion, Outfit, PurchaseReport, Season, Weights } from '../types'
import { contextScores, coatNeed, differentOf, isHeavy, newOutfitsWith, openShirt, overLayers, similarity, totalOf, varied, withCoat } from '../engine/engine'
import { deltaE } from '../engine/color'
import type { Look } from '../tryon/looks'
import { IDEAS, ideaOf, type Idea } from './ideas'
import { colourIn, fabricOf, familyOf, inWords, loudness, styleOf, wordsOf, wordsOfOutfit, type Answers, type Taste } from './taste'

// What to buy next. The engine says what a piece does for the wardrobe, the taste says whether he would wear it, and
// this puts the two together: useful first while something basic is missing, new and different after that.

/** Every number to tune is here. */
export const ADVICE = {
  /** A kind of day this common (days a week) is basic */
  days: 2,
  /** Below this share of two weeks without a repeat, something basic is missing */
  gap: 0.7,
  /** More alike than this to a piece he owns: not worth showing */
  twin: 0.72,
  /** Two colours with the same name and closer than this are the same colour to him. Photos are never exact */
  shade: 16,
  /** A surprise stands out at least this much, and works in at least this many outfits */
  bold: 0.5,
  /** When nothing that bold suits him, the surprise gets milder in these steps: how bold, and how likely he likes it */
  milder: [[0.5, 0.45], [0.35, 0.4], [0.2, 0.35], [0, 0]] as const,
  reach: 4,
  /** What a piece for the other season is worth, next to one he can wear now */
  later: 0.65,
  cards: 25,
  /** From this many answers on, and this sure of a yes, his taste may turn a skip into a maybe */
  knows: 8,
  loves: 0.64,
}

export interface Advice {
  idea: Idea
  /** 0 to 1: how likely he likes it */
  like: number
  /** Points for the wardrobe, clearly different outfits, and outfits in all */
  gain: number
  different: number
  count: number
  /** 0 to 1: how unlike everything he owns */
  fresh: number
  outfits: Outfit[]
  reasons: string[]
}
export interface Advised {
  /** The kind of day that runs out of outfits first, when that is a problem */
  gap?: { occasion: Occasion; season: Season; has: number; needs: number }
  pick?: Advice
  surprise?: Advice
  more: Advice[]
  /** The same for any piece, such as one on his list */
  about: (idea: Idea) => Advice
}

const DAY: Record<Occasion, string> = { work: 'work days', casual: 'free days', evening: 'evenings', sport: 'sport days' }
const SEASON: Record<Season, string> = { warm: 'Warm', cold: 'Cold' }
const GROUP = (g: Garment) => (g.slot === 'shoes' ? 'shoes' : g.slot === 'bottom' ? 'bottom' : 'upper')
/** A kind of piece as he would say it: "shirt", "pair of smart shoes" */
const one = (g: Garment) => ({ 'smart shoes': 'smart shoes', boots: 'boots', sneakers: 'sneakers', jeans: 'jeans', trousers: 'trousers', shorts: 'shorts' }[familyOf(g)] ?? familyOf(g))
const FABRIC: Record<string, string> = { plain: 'plain cotton', cable: 'cable knit', rib: 'ribbed knit', brushed: 'brushed fabric', knit: 'fine knit', fleece: 'heavy sweatshirt cotton', poplin: 'poplin' }

/** Pieces he said yes to, or owns without having added them. They count as his for the next advice. */
export const planned = (answers: Answers): Idea[] =>
  Object.entries(answers).filter(([, a]) => !a.off && (a.want || a.why === 'own')).map(([k]) => ideaOf(k)).filter((i): i is Idea => !!i)

const creamy = (g: Garment) => /cream|ecru|ivory|off-white/.test(g.name.toLowerCase())
/**
 * Does he own this already? His pieces are named after a photo ("oxford shirt"), the catalogue has its own words
 * ("relaxed oxford shirt"), so this looks at what it is, its cloth and its colour, not at the exact words.
 */
export function owns(owned: Garment[], idea: Idea): boolean {
  // A crewneck is no roll neck
  const noun = new RegExp(/roll neck/.test(idea.kind) ? 'roll.?neck|turtle|polo neck' : `\\b${idea.kind.split(' ').pop()!.replace(/s$/, '')}`), cloth = (g: Garment) => { const f = fabricOf(g); return f === 'poplin' ? 'plain' : f }
  return owned.some(g => {
    if (g.slot !== idea.slot) return false
    if (similarity(g, idea) > ADVICE.twin) return true
    // Shoes often come without a word about the leather
    const same = cloth(g) === cloth(idea) || (g.slot === 'shoes' && cloth(g) === 'plain')
    return same && familyOf(g) === familyOf(idea) && noun.test(`${g.kind} ${g.name}`.toLowerCase()) && g.pattern === idea.pattern
      && colourIn(g) === colourIn(idea) && creamy(g) === creamy(idea) && deltaE(g.color, idea.color) < ADVICE.shade
  })
}

/** 0 to 1: another kind, fabric and colour than what he owns on that part of the body. */
export function freshness(idea: Garment, owned: Garment[]): number {
  const near = owned.filter(g => GROUP(g) === GROUP(idea)), has = (f: (g: Garment) => string) => near.some(g => f(g) === f(idea))
  const alike = Math.max(0, ...owned.map(g => similarity(g, idea)))
  return 0.3 * (1 - alike) + (has(fabricOf) || fabricOf(idea) === 'plain' || fabricOf(idea) === 'poplin' ? 0 : 0.25) + (has(colourIn) ? 0 : 0.2) + (has(familyOf) ? 0 : 0.15) + (has(styleOf) ? 0 : 0.1)
}

/** Three outfits that differ from each other, the ones he would like first. */
export function outfitsWith(owned: Garment[], idea: Garment, weights: Weights, taste: Taste, limit = 3): { outfits: Outfit[]; count: number } {
  const all = isHeavy(idea) ? coatNeed(owned, idea, weights).outfits.map(o => withCoat(o, idea)) : [...newOutfitsWith(owned, idea, weights), ...overLayers(owned, idea, weights).outfits]
  const judged = all.map(o => ({ items: o.items, quality: o.quality * (0.4 + taste.like(wordsOfOutfit(o.items))) }))
  return { outfits: varied(judged, limit), count: all.length }
}

const sentence = (l: string[]) => (l.length < 2 ? l[0] ?? '' : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`)

/** Up to two things about this piece that he said yes to himself, strongest first. Never a guess. */
export function saidYes(g: Garment, taste: Taste, answers: Answers): string[] {
  const mine = wordsOf(g), yes = Object.values(answers).filter(a => a.yes && !a.off)
  return taste.opinions.filter(o => o.value > 0.2 && mine[o.word] && /^(colour|fabric|piece|pattern)/.test(o.word) && yes.some(a => a.words[o.word] >= 1)).slice(0, 2).map(o => inWords(o.word))
}

/** The verdict with his taste. What he will like but hardly needs is a maybe, with the reason. Useful stays useful. */
export function withTaste(r: PurchaseReport, taste: Taste, answers: Answers): { verdict: PurchaseReport['verdict']; reasons: string[] } {
  const told = saidYes(r.candidate, taste, answers), loves = taste.n >= ADVICE.knows && told.length > 0 && taste.like(wordsOf(r.candidate)) >= ADVICE.loves
  if (!loves) return r
  const because = `You will probably like it: you said yes to ${sentence(told)}.`
  if (r.verdict !== 'skip' || (!r.newOutfits.length && !r.over?.outfits.length)) return { verdict: r.verdict, reasons: [because, ...r.reasons] }
  // The kind of day it helps most says little when it helps so little
  return { verdict: 'maybe', reasons: [because, ...r.reasons.map(s => s.replace(/^Adds /, 'It adds little: ')).filter(s => !/^Helps most/.test(s))] }
}

/** What to buy next, and one thing he would not have thought of. The season he shops for comes first. */
export function advise(owned: Garment[], weights: Weights, answers: Answers, taste: Taste, season: Season): Advised {
  const base = [...owned, ...planned(answers)], now = contextScores(base, weights), before = totalOf(now, weights), variety = differentOf(base, weights)
  const missing = now.filter(c => weights[c.occasion] >= ADVICE.days && c.coverage < ADVICE.gap).sort((a, b) => +(b.season === season) - +(a.season === season) || (1 - b.coverage) * weights[b.occasion] - (1 - a.coverage) * weights[a.occasion])[0]

  const judge = (idea: Idea, base: Garment[], before: number) => {
    const contexts = contextScores([...base, idea], weights), need = isHeavy(idea) ? coatNeed(base, idea, weights) : undefined
    const w = wordsOf(idea), like = taste.like(w), hope = Math.min(1, like + 0.12 * taste.doubt(w))
    // A heavy coat adds warmth, not variety, so it is judged by the winter outfits that lack one
    const gain = need ? (need.total ? (4 * need.fresh) / need.total : 0) : Math.max(0, totalOf(contexts, weights) - before)
    const at = missing ? now.indexOf(missing) : -1
    return { idea, like, hope, gain, need, fresh: freshness(idea, base), here: at < 0 ? 0 : contexts[at].effective - now[at].effective, contexts }
  }
  // On an empty wardrobe nothing can be judged yet
  const list = !newOutfitsPossible(owned) ? [] : IDEAS.filter(i => { const a = answers[i.id]; return !a || a.off || a.yes === null || (a.yes && a.want === undefined) })
    .filter(i => !owns(base, i))
    .map(i => judge(i, base, before))
  const top = Math.max(0.01, ...list.map(x => x.gain)), most = Math.max(0.01, ...list.map(x => x.here))
  const scored = list.map(x => ({
    ...x, score: (x.idea.seasons.includes(season) ? 1 : ADVICE.later) * x.like ** 1.8 * (missing ? 0.45 * (x.here / most) + 0.35 * (x.gain / top) + 0.2 * x.fresh : 0.4 * (x.gain / top) + 0.6 * x.fresh),
  })).filter(x => x.gain > 0.02).sort((a, b) => b.score - a.score)

  type Judged = ReturnType<typeof judge>
  const finish = (x: Judged, mine: Garment[] = base, was = now, all = variety): Advice => {
    const { idea } = x, { outfits, count } = outfitsWith(owned, idea, weights, taste)
    const different = x.need ? 0 : Math.max(0, differentOf([...mine, idea], weights) - all)
    return { idea, like: x.like, gain: x.gain, different, count, fresh: x.fresh, outfits, reasons: reasons(x, different, count, mine, was) }
  }

  function reasons({ idea, contexts, need, like }: Judged, different: number, count: number, base: Garment[], now: ContextScore[]): string[] {
    const out: string[] = [], near = base.filter(g => GROUP(g) === GROUP(idea)), kin = near.filter(g => familyOf(g) === familyOf(idea))
    if (need) out.push(`It goes over ${need.suits} of your ${need.total} winter outfits.${need.fresh ? ` You own no heavy coat yet for ${need.fresh === need.suits ? 'them' : `${need.fresh} of them`}.` : ''}`)
    else {
      // The kind of day that runs out first, or else the one it helps most
      const all = contexts.map((c, i) => ({ c, was: now[i], up: c.effective - now[i].effective, worth: (c.coverage - now[i].coverage) * weights[c.occasion] })).sort((a, b) => b.worth - a.worth)
      const lift = all.find(l => l.c.occasion === missing?.occasion && l.c.season === missing.season && l.up >= 0.6) ?? all[0], has = Math.round(lift.was.effective), needs = weights[lift.c.occasion] * 2
      if (lift.was.coverage < 0.8 && lift.up >= 0.6) out.push(`${SEASON[lift.c.season]} ${DAY[lift.c.occasion]}: ${has ? `about ${has} clearly different ${has === 1 ? 'outfit' : 'outfits'}` : 'no outfit yet'} for ${needs} days. This adds ${Math.round(lift.up)}.`)
      else out.push(`It works in ${count} ${count === 1 ? 'outfit' : 'outfits'} with your clothes${Math.round(different) > 1 ? `, about ${Math.round(different)} of them clearly different from what you wear now` : ''}.`)
    }
    if (!kin.length) out.push(`You own no ${one(idea)} yet.`)
    else if (!near.some(g => fabricOf(g) === fabricOf(idea)) && !['plain', 'poplin'].includes(idea.fabric)) out.push(`Your first ${GROUP(idea) === 'upper' ? `piece in ${FABRIC[idea.fabric] ?? idea.fabric}` : `${idea.fabric === 'nylon' ? 'mesh' : idea.fabric} ${one(idea)}`}.`)
    else if (!near.some(g => colourIn(g) === colourIn(idea))) out.push(`The first ${colourIn(idea) === 'white' ? 'cream' : colourIn(idea)} among your ${GROUP(idea) === 'upper' ? 'tops and layers' : GROUP(idea) === 'bottom' ? 'trousers' : 'shoes'}.`)
    // Only what he said yes to himself, never a guess
    const told = saidYes(idea, taste, answers)
    if (told.length && like > 0.55) out.push(`You said yes to ${sentence(told)}.`)
    return out
  }

  const pick = scored[0]
  // Not the same part of the body as the pick, unusual for him, and still easy to wear with what he has
  const wild = (bold: number, hope: number) => scored.filter(x => pick && x.idea.slot !== pick.idea.slot && familyOf(x.idea) !== familyOf(pick.idea) && loudness(x.idea) >= bold && x.hope > hope)
    .map(x => ({ x, v: (x.idea.seasons.includes(season) ? 1 : ADVICE.later) * x.hope * (0.5 * x.fresh + 0.3 * loudness(x.idea) + 0.2 * (x.gain / top)) })).sort((a, b) => b.v - a.v)
  let surprise: Advice | undefined
  for (const [bold, hope] of ADVICE.milder) if (!surprise) for (const { x } of wild(bold, hope).slice(0, 8)) { const a = finish(x); if (a.count >= ADVICE.reach) { surprise = a; break } }
  const more: typeof scored = [], taken = new Set([pick, ...scored.filter(x => x.idea === surprise?.idea)].filter(Boolean).map(x => familyOf(x.idea)))
  for (const x of scored) if (more.length < 5 && (taste.n < ADVICE.knows || x.like > 0.45) && !taken.has(familyOf(x.idea))) { more.push(x); taken.add(familyOf(x.idea)) }
  return {
    gap: missing && { occasion: missing.occasion, season: missing.season, has: Math.round(missing.effective), needs: weights[missing.occasion] * 2 },
    pick: pick && finish(pick), surprise, more: more.map(x => finish(x)),
    about: idea => {
      // On his list it already counts as owned, so it is judged without itself
      const mine = base.filter(g => g.id !== idea.id), was = contextScores(mine, weights)
      return finish(judge(idea, mine, totalOf(was, weights)), mine, was, differentOf(mine, weights))
    },
  }
}
const newOutfitsPossible = (owned: Garment[]) => (['top', 'bottom', 'shoes'] as const).filter(s => owned.some(g => g.slot === s)).length >= 2

/** The order he puts them on */
const ORDER = ['mid', 'outer', 'top', 'bottom', 'shoes']

export type Card = { id: string; idea: Idea; /** The piece with his own clothes */ outfit?: Outfit; look?: undefined } | { id: string; look: Look; items: Garment[]; idea?: undefined }

/** What an answer to this card would be about. */
export const wordsOfCard = (c: Card) => (c.idea ? wordsOf(c.idea) : wordsOfOutfit(c.items))

/** The card that teaches the most now: something the taste is unsure about, unlike the last few cards. */
export function nextCard(owned: Garment[], weights: Weights, looks: Look[], answers: Answers, taste: Taste, last: string[]): Card | undefined {
  const open = (id: string) => !answers[id] || answers[id].off, given = Object.entries(answers).filter(([, a]) => !a.off)
  const seen = last.map(id => ideaOf(id)).filter((i): i is Idea => !!i)
  // A second colour of something he already judged teaches little
  const asked = new Map<string, number>()
  for (const [k] of given) { const i = ideaOf(k); if (i) asked.set(i.kind, (asked.get(i.kind) ?? 0) + 1) }
  // About one of his own outfits after every two pieces
  const mine = looks.map(look => ({ look, items: look.ids.map(id => owned.find(g => g.id === id)).filter((g): g is Garment => !!g).sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot)) }))
    .map(l => { const shirt = openShirt(l.items); return shirt ? { ...l, items: [shirt, ...l.items.filter(g => g !== shirt)] } : l }).filter(l => l.items.length === l.look.ids.length && open(l.look.key))
  const pieces = given.filter(([k]) => k.startsWith('idea:')).length, own = given.length - pieces
  if (mine.length && pieces >= 2 * (own + 1)) {
    const best = mine.map(l => ({ l, v: taste.doubt(wordsOfOutfit(l.items)) - 0.5 * Math.max(0, ...last.filter(k => k.startsWith('look:')).map(k => looks.find(x => x.key === k)?.ids.filter(i => l.look.ids.includes(i)).length ?? 0)) / l.items.length })).sort((a, b) => b.v - a.v)[0].l
    return { id: best.look.key, ...best }
  }
  // What he owns he has said yes to already
  const ranked = IDEAS.filter(i => open(i.id) && !owns(owned, i)).map(idea => {
    const w = wordsOf(idea), p = taste.like(w)
    const again = seen.reduce((s, x, k) => s + (0.3 * +(familyOf(x) === familyOf(idea)) + 0.2 * +(colourIn(x) === colourIn(idea)) + 0.2 * +(x.fabric === idea.fabric) + 0.1 * +(x.slot === idea.slot)) / (seen.length - k), 0)
    return { idea, v: taste.doubt(w) * (0.4 + 2.4 * p * (1 - p)) - again - 0.6 * (asked.get(idea.kind) ?? 0) - (given.length < 4 ? loudness(idea) : 0) }
  }).sort((a, b) => b.v - a.v)
  for (const { idea } of ranked.slice(0, 12)) { const { outfits } = outfitsWith(owned, idea, weights, taste, 1); if (outfits.length) return { id: idea.id, idea, outfit: outfits[0] } }
  return ranked[0] && { id: ranked[0].idea.id, idea: ranked[0].idea }
}
