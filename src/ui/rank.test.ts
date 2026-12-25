import { describe, expect, it } from 'vitest'
import type { PurchaseReport } from '../types'
import { rankReports } from './rank'

const r = (id: string, gain: number, costPerOutfit?: number) => ({ candidate: { id }, verdict: 'maybe', gain, costPerOutfit }) as PurchaseReport

describe('rankReports', () => {
  it('ranks by points, then by price per outfit, unknown price last', () => {
    const out = rankReports([r('weak', 1, 0.5), r('dear', 4, 9), r('unpriced', 4.01), r('cheap', 3.99, 2)])
    expect(out.map(x => x.candidate.id)).toEqual(['cheap', 'dear', 'unpriced', 'weak'])
  })
})
