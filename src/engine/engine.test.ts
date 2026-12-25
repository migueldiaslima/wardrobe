import { describe, expect, it } from 'vitest'
import { DEFAULT_WEIGHTS as W, DEMO, DEMO_CANDIDATES } from './demo'
import { ARCHETYPES } from './archetypes'
import { TUNING, coatsOver, differentText, evaluatePurchase, everyOutfit, finished, isHeavy, outfitsFor, pairScore, rankOwned, scoreWardrobe, similarity, suggest, varied } from './engine'
import type { Garment, Occasion, Outfit, Season } from '../types'
import { colorMatch, isNeutral } from './color'

/** The plain pair by pair definition. The engine must give the same number, only faster. */
function slowCount(outfits: Outfit[], season: Season): number {
  const alike = (a: Outfit, b: Outfit) => (['top', 'mid', 'outer', 'bottom', 'shoes'] as const).reduce((z, slot) => {
    const x = a.items.find(g => g.slot === slot), y = b.items.find(g => g.slot === slot)
    return z * (x === y ? 1 : 1 - TUNING.visibility[season][slot] * (1 - (x && y ? similarity(x, y) : 0)))
  }, 1)
  return outfits.reduce((s, o) => s + o.quality / outfits.reduce((c, x) => c + alike(o, x), 0), 0)
}
const count = (items: Garment[], occasion: Occasion, season: Season) =>
  scoreWardrobe(items, W).contexts.find(c => c.occasion === occasion && c.season === season)!.effective

const [chinos, tee, floral] = DEMO_CANDIDATES

describe('colour', () => {
  it('treats wardrobe basics as neutral', () => {
    for (const c of ['#1b1b1d', '#f4f4f0', '#232f46', '#2f3e57', '#c9b594', '#8f9092']) expect(isNeutral(c), c).toBe(true)
    for (const c of ['#c2503f', '#5e2430', '#2e7d4f']) expect(isNeutral(c), c).toBe(false)
  })
  it('is symmetric', () => expect(colorMatch('#c2503f', '#2e7d4f')).toBe(colorMatch('#2e7d4f', '#c2503f')))
})

describe('outfits', () => {
  it('needs top, bottom and shoes, plus a layer in the cold', () => {
    expect(outfitsFor(DEMO, 'casual', 'warm').every(o => o.items.length === 3)).toBe(true)
    expect(outfitsFor(DEMO, 'casual', 'cold').every(o => o.items.length === 4)).toBe(true)
    expect(outfitsFor(DEMO.filter(g => g.slot !== 'shoes'), 'casual', 'warm')).toHaveLength(0)
  })
  it('never puts a polo over another collar', () => {
    const p = (slot: Garment['slot'], kind: string, name = kind): Garment => ({ ...DEMO[7], id: `${slot}${name}`, slot, kind, name, formality: 3, color: '#1b1b1d' })
    const layer = p('mid', 'knit polo')
    for (const k of ['knit polo', 'polo shirt', 'oxford shirt', 'shirt']) expect(pairScore(p('top', k), layer), k).toBe(0)
    for (const k of ['t-shirt', 't shirt', 'crew t-shirt', 'tee', 'henley']) expect(pairScore(layer, p('top', k)), k).toBeGreaterThan(0.45)
    for (const k of ['crew sweater', 'overshirt', 'unstructured blazer', 'polo neck sweater']) expect(pairScore(p('top', 'polo shirt'), p('mid', k)), k).toBeGreaterThan(0.45)
    expect(pairScore(p('top', 'polo shirt'), p('outer', 'wool jacket'))).toBeGreaterThan(0.45)
  })
  it('lists every outfit once, the first ones clearly different', () => {
    const t = performance.now(), all = everyOutfit(DEMO, W)
    expect(all).toHaveLength(scoreWardrobe(DEMO, W).outfitCount)
    expect(new Set(all.map(o => o.items.map(g => g.id).join())).size).toBe(all.length)
    expect(new Set(all.slice(0, 4).map(o => o.items[0].id)).size).toBeGreaterThan(2)
    expect(performance.now() - t).toBeLessThan(400)
  })
  it('a clone adds combinations but no variety', () => {
    const base = DEMO.filter(g => g.id !== 'demo-1')
    const clone = { ...base[0], id: 'clone' }
    const a = outfitsFor(base, 'casual', 'warm'), b = outfitsFor([...base, clone], 'casual', 'warm')
    expect(b.length).toBeGreaterThan(a.length)
    expect(Math.abs(count([...base, clone], 'casual', 'warm') / count(base, 'casual', 'warm') - 1)).toBeLessThan(0.03)
  })
})

describe('purchases', () => {
  it('ranks the versatile piece over the duplicate', () => {
    const good = evaluatePurchase(DEMO, chinos, W), dup = evaluatePurchase(DEMO, tee, W)
    expect(good.gain).toBeGreaterThan(5 * dup.gain)
    expect(good.verdict).toBe('buy')
    expect(dup.verdict).toBe('skip')
    expect(dup.duplicates[0].similarity).toBeGreaterThan(0.9)
  })
  it('says the same number everywhere', () => {
    expect([0.3, 0.7, 1.4, 2.6].map(differentText)).toEqual(['no clearly different outfit', 'about 1 clearly different outfit', 'about 1 clearly different outfit', 'about 3 clearly different outfits'])
  })
  it('never reports a negative gain', () => {
    for (const a of [...ARCHETYPES, floral]) expect(evaluatePurchase(DEMO, a, W).gain).toBeGreaterThanOrEqual(0)
  })
  it('has diminishing returns', () => {
    const first = scoreWardrobe([...DEMO, chinos], W).total - scoreWardrobe(DEMO, W).total
    const more = { ...chinos, id: 'c2', color: '#5d6146' }, big = [...DEMO, more]
    expect(scoreWardrobe([...big, chinos], W).total - scoreWardrobe(big, W).total).toBeLessThan(first)
  })
  it('handles an empty wardrobe', () => {
    expect(scoreWardrobe([], W).total).toBe(0)
    expect(evaluatePurchase([], chinos, W).verdict).toBe('skip')
  })
  it('suggests a varied list and finds redundant pieces', () => {
    const s = suggest(DEMO, W)
    expect(s.length).toBeGreaterThan(3)
    expect(s[0].gain).toBeGreaterThanOrEqual(s[1].gain)
    expect(rankOwned(DEMO, W).slice(0, 3).map(r => r.garment.kind)).toContain('t-shirt')
  })
  it('similarity is 0 across slots', () => expect(similarity(DEMO[0], DEMO[9])).toBe(0))
})

describe('model', () => {
  const big = [...DEMO, ...ARCHETYPES.slice(0, 28).map((a, i): Garment => ({ ...a, id: `own-${i}`, status: 'owned' }))]
  it('matches the pair by pair definition', () => {
    for (const season of ['warm', 'cold'] as const) for (const o of ['work', 'casual'] as const)
      expect(count(DEMO, o, season)).toBeCloseTo(slowCount(outfitsFor(DEMO, o, season), season), 8)
  })
  it('stays fast with 40 pieces', () => {
    expect(big).toHaveLength(40)
    const t = performance.now()
    suggest(big, W); evaluatePurchase(big, chinos, W); rankOwned(big, W)
    const ms = performance.now() - t
    console.log(`40 pieces: ${Math.round(ms)} ms`)
    expect(ms).toBeLessThan(600)
  })
  it('counts a thin t-shirt less than a dense one at work, and the same elsewhere', () => {
    const olive = { ...tee, id: 'o', color: '#5d6146' }, thin = { ...olive, id: 't', thin: true }
    expect(count([...DEMO, thin], 'work', 'warm')).toBeLessThan(count([...DEMO, olive], 'work', 'warm'))
    expect(count([...DEMO, thin], 'casual', 'warm') / count([...DEMO, olive], 'casual', 'warm')).toBeCloseTo(1, 1)
  })
  it('never shows coverage going down', () => {
    for (const c of [tee, floral, ...ARCHETYPES]) { const r = evaluatePurchase(DEMO, c, W); expect(r.after.total).toBeGreaterThanOrEqual(r.before.total) }
  })
})

describe('coats', () => {
  const make = (p: Partial<Garment>): Garment => ({ ...DEMO[8], occasions: ['work', 'casual', 'evening'], status: 'owned', ...p })
  const overcoat = make({ id: 'coat', name: 'Black overcoat', kind: 'wool coat', formality: 4, color: '#1f1f21', status: 'candidate' })
  const puffer = make({ id: 'puffer', name: 'Black puffer', kind: 'puffer jacket', formality: 2, color: '#1a1a1c' })
  const jacket = make({ id: 'jacket', name: 'Brown wool jacket', kind: 'wool jacket', formality: 3, color: '#5a3d2c' })
  const pleated = make({ id: 'pleated', kind: 'pleated trousers', slot: 'bottom', formality: 3.5, color: '#73757a', seasons: ['warm', 'cold'] })
  const bare = DEMO.filter(g => g.slot !== 'outer'), full = [...bare, pleated]

  it('tells light from heavy, and your own choice wins', () => {
    expect([overcoat, puffer, jacket].map(isHeavy)).toEqual([true, true, false])
    expect(isHeavy({ ...jacket, kind: 'wool coat', coat: 'light' })).toBe(false)
    for (const kind of ['denim jacket', 'bomber jacket', 'button-down jacket']) expect(isHeavy({ ...jacket, kind }), kind).toBe(false)
  })
  it('a heavy coat never adds outfits or points', () => {
    const a = scoreWardrobe(bare, W), b = scoreWardrobe([...bare, overcoat, puffer], W)
    expect([b.outfitCount, b.different, b.total]).toEqual([a.outfitCount, a.different, a.total])
  })
  it('a light jacket makes outfits straight over a top, none over a sweater', () => {
    const list = outfitsFor([...bare, jacket], 'work', 'cold').filter(o => o.items.includes(jacket))
    expect(list.length).toBeGreaterThan(0)
    expect(list.every(o => !o.items.some(g => g.slot === 'mid'))).toBe(true)
    expect(scoreWardrobe([...bare, jacket], W).different).toBeGreaterThan(scoreWardrobe(bare, W).different)
  })
  it('shows the coat over a sweater, never over a bare top', () => {
    const all = outfitsFor([...bare, jacket, puffer], 'casual', 'cold')
    const sweater = all.find(o => o.items.some(g => g.slot === 'mid'))!, light = all.find(o => o.items.includes(jacket))!
    expect(finished(sweater, [puffer]).items.map(g => g.slot)).toEqual(['top', 'mid', 'outer', 'bottom', 'shoes'])
    expect(finished(sweater, [jacket]).items).toContain(jacket)
    expect(coatsOver([puffer, jacket], light)).toEqual([])
  })
  it('a puffer does not go over a smart outfit, an overcoat goes over a relaxed one', () => {
    const [tee, oxford, sweater, jeans, shoes] = [DEMO[0], DEMO[3], DEMO[7], DEMO[9], DEMO[11]]
    const over = (...items: Garment[]) => coatsOver([puffer, overcoat], { items, quality: 1 }).map(c => c.id).sort()
    expect(over(tee, sweater, jeans, shoes)).toEqual(['coat', 'puffer'])
    expect(over(oxford, sweater, pleated, shoes)).toEqual(['coat'])
    expect(over(tee, sweater, pleated, shoes)).toEqual(['coat'])
  })
  it('judges a heavy coat by the outfits without one', () => {
    const none = evaluatePurchase(full, overcoat, W), some = evaluatePurchase([...full, puffer], overcoat, W)
    const twin = evaluatePurchase([...full, { ...overcoat, id: 'twin', status: 'owned' as const }], overcoat, W)
    expect(none.verdict).toBe('buy')
    expect(none.need!.fresh).toBe(none.need!.suits)
    expect(some.need!.fresh).toBeGreaterThan(0)
    expect(some.need!.fresh).toBeLessThan(none.need!.fresh)
    expect([twin.verdict, twin.need!.fresh]).toEqual(['skip', 0])
    expect(none.newOutfits.every(o => o.items.includes(overcoat) && o.items.some(g => g.slot === 'mid'))).toBe(true)
  })
  it('suggests one heavy coat only when most winter outfits have none', () => {
    expect(suggest(full, W).filter(s => s.need)).toHaveLength(1)
    expect(suggest([...full, { ...overcoat, status: 'owned' as const }], W).filter(s => s.need)).toHaveLength(0)
  })
  it('shows different outfits, not the same one with other shoes', () => {
    const picks = varied(outfitsFor([...bare, jacket], 'casual', 'cold'), 4)
    expect(new Set(picks.map(o => o.items[0].id)).size).toBeGreaterThan(1)
  })
  it('clearly different is never more than the total', () => {
    const r = scoreWardrobe(DEMO, W)
    expect(r.different).toBeGreaterThan(1)
    expect(r.different).toBeLessThan(r.outfitCount)
  })
})
