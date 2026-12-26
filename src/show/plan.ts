import type { ContextScore, Garment, Occasion, Outfit, Season, Settings, Weights } from '../types'
import { coatsOver, openShirt, outfitsFor } from '../engine/engine'
import { lookKey } from '../tryon/looks'
import { legKey, legsOf } from '../tryon/parts'
import { people } from '../tryon/people'
import { bestToday, occasionFor } from '../ui/today'

// Which looks stand in the showroom. No React, no pictures.

export interface Shown {
  /** Key of the front photo */
  key: string
  items: Garment[]
  /** The piece that names the look */
  main: Garment
  /** A heavy coat that goes over it, not in the photo */
  coat?: Garment
}

const OUTSIDE = ['outer', 'mid', 'top'] as const
/** The piece one sees first. */
export const mainOf = (items: Garment[]): Garment => { const shirt = openShirt(items); return items.find(g => g.slot === 'outer') ?? items.find(g => g.slot === 'mid') ?? shirt ?? items.find(g => g.slot === 'top') ?? items[0] }

/** Outfits for a day like this that have a photo of him, best first. Another order every day. `has` are all saved parts of looks. */
export function lineUp(owned: Garment[], settings: Settings, has: Set<string>, occasion: Occasion, season: Season, day: Date, limit = 9): Shown[] {
  const me = people(settings).front
  if (!me) return []
  const ready = outfitsFor(owned, occasion, season).filter(o => has.has(lookKey(me, o.items.map(g => g.id))))
  // Those that can turn come first, but they do not take the whole line-up
  const key = (o: Outfit) => lookKey(me, o.items.map(g => g.id)), turns = bestToday(ready.filter(o => canTurn(key(o), has)), day.toDateString(), TURNING), first = new Set(turns)
  return [...turns, ...bestToday(ready.filter(o => !first.has(o)), day.toDateString(), limit)].slice(0, limit).map(o => shown(o, me, owned))
}
const TURNING = 3
const canTurn = (key: string, has: Set<string>) => ([2, 4] as const).some(n => legsOf(n).every(([a, b]) => has.has(legKey(key, a, b))))
export const shown = (o: Outfit, me: string, owned: Garment[]): Shown =>
  ({ key: lookKey(me, o.items.map(g => g.id)), items: o.items, main: mainOf(o.items), coat: coatsOver(owned, o).find(c => c.coat === 'heavy' || /parka|overcoat|puffer|heavy/.test(c.kind)) })

export interface Day { date: Date; occasion: Occasion; season: Season; look?: Shown }

/**
 * Seven days from today. Today is what the line-up starts with. After that no look twice, and the piece that names a look
 * comes back as late as possible.
 */
export function week(owned: Garment[], settings: Settings, has: Set<string>, weights: Weights, today: Date, seasonOn: (d: Date) => Season, first?: Shown): Day[] {
  const used = new Map<string, number>(), taken = new Set<string>(), days: Day[] = []
  for (let i = 0; i < 7; i++) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i), occasion = occasionFor(date, weights), season = seasonOn(date)
    const list = i || !first ? lineUp(owned, settings, has, occasion, season, date, 30) : [first]
    const late = (s: Shown) => used.get(s.main.id) ?? -9
    const look = list.filter(s => !taken.has(s.key)).sort((a, b) => late(a) - late(b))[0] ?? list[0]
    if (look) { taken.add(look.key); used.set(look.main.id, i) }
    days.push({ date, occasion, season, look })
  }
  return days
}

const lower = (s: string) => s[0].toLowerCase() + s.slice(1)
export const and = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`)
/** The name of a piece in an outfit. An open shirt says so. */
export const nameIn = (g: Garment, items: Garment[]) => (openShirt(items) === g ? `${g.name}, open` : g.name)
/** "White crew t-shirt, black trousers and white sneakers. The black parka goes over it." */
export const rest = (s: Shown): string => {
  const others = s.items.filter(g => g !== s.main).map((g, i) => (i ? lower(g.name) : g.name))
  return whole(and(others) + (s.coat ? `. Your ${lower(s.coat.name)} goes over it.` : ''))
}
/** "Off-white" stays on one line. */
export const whole = (s: string) => s.replace(/(\w)-(?=\w)/g, '$1-\u2060')

export interface Pin { name: string; /** Height on the body, 0 = top of the head */ y: number; side: 1 | -1; /** Of the height, from the middle */ x: number }
/** Where the names of the pieces point to. The outermost one on the right, then in turns. */
export function pinsOf(items: Garment[]): Pin[] {
  const shirt = openShirt(items), upper = OUTSIDE.flatMap(s => items.filter(g => g.slot === s).sort((a, b) => +(b === shirt) - +(a === shirt))), n = upper.length
  const heights = n > 2 ? [0.41, 0.29, 0.16] : [n > 1 ? 0.33 : 0.3, 0.16]
  return [
    ...upper.map((g, i): Pin => ({ name: nameIn(g, items), y: heights[i] ?? 0.16, side: i % 2 ? -1 : 1, x: i === n - 1 && i ? (i % 2 ? -0.015 : 0.015) : i % 2 ? -0.03 : 0.05 })),
    ...items.filter(g => g.slot === 'bottom').map((g): Pin => ({ name: g.name, y: 0.66, side: -1, x: -0.055 })),
    ...items.filter(g => g.slot === 'shoes').map((g): Pin => ({ name: g.name, y: 0.965, side: 1, x: 0.05 })),
  ]
}

const DAYS: Record<Occasion, string> = { work: 'office days', casual: 'free days', evening: 'evenings', sport: 'sport days' }

/** The kind of day with the fewest outfits, counted by how often he has it. */
export function shortest(contexts: ContextScore[], weights: Record<Occasion, number>): string {
  const worst = contexts.filter(c => c.coverage < 0.9).sort((a, b) => (1 - b.coverage) * weights[b.occasion] - (1 - a.coverage) * weights[a.occasion])[0]
  return worst ? `${worst.season === 'warm' ? 'Warm' : 'Cold'} ${DAYS[worst.occasion]} run out first` : 'Every kind of day is covered'
}

