import { describe, expect, it } from 'vitest'
import { DEFAULT_WEIGHTS, DEMO } from '../engine/demo'
import { outfitsFor } from '../engine/engine'
import { bestToday, occasionFor, seasonFor, swaps } from './today'

const cold = outfitsFor(DEMO, 'work', 'cold')

describe('today', () => {
  it('picks occasion and season from the date', () => {
    expect(occasionFor(new Date(2026, 11, 24), DEFAULT_WEIGHTS)).toBe('work')
    expect(occasionFor(new Date(2026, 11, 26), DEFAULT_WEIGHTS)).toBe('casual')
    expect(occasionFor(new Date(2026, 11, 24), { work: 0, casual: 1, evening: 3, sport: 0 })).toBe('evening')
    expect(seasonFor(new Date(2026, 11, 24))).toBe('cold')
    expect(seasonFor(new Date(2026, 6, 1))).toBe('warm')
  })
  it('offers three outfits, the first two differing by two pieces', () => {
    const best = bestToday(cold, '2026-12-24')
    expect(best).toHaveLength(3)
    const apart = (a: typeof best[0], b: typeof best[0]) => a.items.filter(g => !b.items.includes(g)).length
    expect(apart(best[0], best[1])).toBeGreaterThan(1)
    for (const a of best) for (const b of best) if (a !== b) expect(apart(a, b) + apart(b, a)).toBeGreaterThan(0)
    expect(bestToday(cold, '2026-12-24')).toEqual(best)
  })
  it('swaps only the tapped piece', () => {
    const o = bestToday(cold, '2026-12-24')[0]
    const at = o.items.findIndex(g => g.slot === 'bottom')
    const other = swaps(cold, o, at)
    expect(other.length).toBeGreaterThan(0)
    for (const s of other) {
      expect(s.items.filter(g => !o.items.includes(g))).toHaveLength(1)
      expect(s.items).not.toContain(o.items[at])
    }
  })
})
