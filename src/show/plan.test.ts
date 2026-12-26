import { describe, expect, it } from 'vitest'
import type { Garment, Settings } from '../types'
import { DEFAULT_WEIGHTS } from '../engine/demo'
import { lookKey } from '../tryon/looks'
import { accent } from './colour'
import { lineUp, pinsOf, rest, shortest, week, whole } from './plan'
import { seasonOn } from './weather'

const g = (id: string, slot: Garment['slot'], color: string, more: Partial<Garment> = {}): Garment =>
  ({ id, name: `${id} piece`, slot, kind: { top: 't-shirt', mid: 'crewneck sweater', outer: 'parka', bottom: 'trousers', shoes: 'leather sneakers' }[slot], color, pattern: 'solid', formality: 3, occasions: ['work', 'casual', 'evening'], seasons: slot === 'mid' || slot === 'outer' ? ['cold'] : ['warm', 'cold'], status: 'owned', createdAt: 0, ...more })
const owned = [g('white', 'top', '#f7f7f5'), g('grey', 'mid', '#8d9096'), g('green', 'mid', '#3c4a38'), g('black', 'bottom', '#181818'), g('blue', 'bottom', '#2b3a55'), g('shoes', 'shoes', '#f3f0e4'), g('parka', 'outer', '#1c1c1c', { coat: 'heavy' })]
const settings = { geminiKey: '', weights: DEFAULT_WEIGHTS, personImageIds: ['me'] } as Settings
const all = ['grey', 'green'].flatMap(m => ['black', 'blue'].map(b => lookKey('me', ['white', m, b, 'shoes']))), warm = ['black', 'blue'].map(b => lookKey('me', ['white', b, 'shoes']))
const day = new Date(2026, 11, 28)

describe('line-up', () => {
  it('shows only outfits that have a photo, and never cold and warm together', () => {
    const has = new Set([...all.slice(0, 2), ...warm])
    expect(new Set(lineUp(owned, settings, has, 'work', 'cold', day).map(s => s.key))).toEqual(new Set(all.slice(0, 2)))
    expect(new Set(lineUp(owned, settings, has, 'work', 'warm', day).map(s => s.key))).toEqual(new Set(warm))
    expect(lineUp(owned, { ...settings, personImageIds: [] }, has, 'work', 'cold', day)).toEqual([])
  })
  it('starts with a look that can turn', () => {
    for (const k of all) expect(lineUp(owned, settings, new Set([...all, `${k}:leg-front-back`, `${k}:leg-back-front`]), 'work', 'cold', day).map(s => s.key)).toHaveLength(4)
    for (const k of all) expect(lineUp(owned, settings, new Set([...all, `${k}:leg-front-back`, `${k}:leg-back-front`]), 'work', 'cold', day, 2)[0].key).toBe(k)
  })
  it('names the look by its layer and mentions the heavy coat apart', () => {
    const [s] = lineUp(owned, settings, new Set([all[0]]), 'work', 'cold', day)
    expect(s.main.id).toBe('grey')
    expect(rest(s)).toBe('white piece, black piece and shoes piece. Your parka piece goes over it.')
  })
})

describe('week', () => {
  it('starts with the look on screen and repeats as late as it can', () => {
    const has = new Set(all), first = lineUp(owned, settings, has, 'work', 'cold', day)[0], days = week(owned, settings, has, { ...DEFAULT_WEIGHTS, work: 5, casual: 2 }, day, () => 'cold', first)
    expect(days).toHaveLength(7)
    expect(days[0].look).toBe(first)
    expect(new Set(days.slice(0, 4).map(d => d.look?.key)).size).toBe(4)
    expect(days[0].look!.main.id).not.toBe(days[1].look!.main.id)
  })
})

it('names the kind of day that runs out first, by how often it comes', () => {
  const c = (occasion: 'work' | 'evening', season: 'warm' | 'cold', coverage: number) => ({ occasion, season, coverage, count: 0, effective: 0 })
  expect(shortest([c('work', 'warm', 0.4), c('evening', 'cold', 0.1), c('work', 'cold', 0.6)], { work: 5, casual: 0, evening: 1, sport: 0 })).toBe('Warm office days run out first')
  expect(shortest([c('work', 'warm', 0.95)], { work: 5, casual: 0, evening: 0, sport: 0 })).toBe('Every kind of day is covered')
})

describe('forecast', () => {
  it('decides by how warm it feels, else by the month', () => {
    const f = { lat: 0, lon: 0, at: 0, days: { '2026-12-28': 21, '2026-12-29': 12 } }
    expect([28, 29, 30].map(d => seasonOn(new Date(2026, 11, d), f))).toEqual(['warm', 'cold', 'cold'])
    expect(seasonOn(new Date(2026, 6, 1))).toBe('warm')
  })
})

it('keeps a hyphen on the line', () => { expect(whole('Off-white - new')).toBe('Off-\u2060white - new') })

it('points at every piece once', () => {
  expect(pinsOf(owned.slice(0, 2).concat(owned[3], owned[5])).map(p => p.name)).toEqual(['grey piece', 'white piece', 'black piece', 'shoes piece'])
})

it('gives black, white and colours an accent dark enough for a headline', () => {
  for (const c of ['#000000', '#ffffff', '#ece3d0', '#2b3c5a', '#3c4a38']) {
    const [r, g, b] = accent(c)
    expect(0.3 * r + 0.59 * g + 0.11 * b, c).toBeLessThan(170)
    expect(Math.max(r, g, b), c).toBeGreaterThan(90)
  }
})
