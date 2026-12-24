import { describe, expect, it } from 'vitest'
import { DEFAULT_WEIGHTS as W, DEMO, DEMO_CANDIDATES } from './demo'
import { ARCHETYPES } from './archetypes'
import { effectiveCount, evaluatePurchase, outfitsFor, rankOwned, scoreWardrobe, similarity, suggest } from './engine'
import { colorMatch, isNeutral } from './color'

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
  it('a clone adds combinations but no variety', () => {
    const base = DEMO.filter(g => g.id !== 'demo-1')
    const clone = { ...base[0], id: 'clone' }
    const a = outfitsFor(base, 'casual', 'warm'), b = outfitsFor([...base, clone], 'casual', 'warm')
    expect(b.length).toBeGreaterThan(a.length)
    expect(Math.abs(effectiveCount(b) / effectiveCount(a) - 1)).toBeLessThan(0.03)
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
