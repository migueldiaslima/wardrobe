import { describe, expect, it } from 'vitest'
import { deltaE } from '../src/engine/color'
import type { Tags } from '../src/vision/tag'
import { boxIoU, evaluateRow, formatTable, parseAnswers, seasonsMatch } from './eval-tags'

const sample: Tags = {
  name: 'Navy crew sweater',
  slot: 'mid',
  kind: 'crew sweater',
  color: '#232f46',
  pattern: 'solid',
  formality: 3,
  fit: 'regular',
  occasions: ['work', 'casual', 'evening'],
  seasons: ['cold'],
}

describe('eval-tags helpers', () => {
  it('parses both map and array answer formats', () => {
    expect(parseAnswers({ 'a.jpg': { slot: 'top' } })).toEqual({ 'a.jpg': { slot: 'top' } })
    expect(parseAnswers([{ file: 'a.jpg', slot: 'top' }])).toEqual({ 'a.jpg': { file: 'a.jpg', slot: 'top' } })
  })

  it('compares seasons independent of order', () => {
    expect(seasonsMatch(['cold', 'warm'], ['warm', 'cold'])).toBe(true)
    expect(seasonsMatch(['cold'], ['warm', 'cold'])).toBe(false)
  })

  it('grades rows and renders a Markdown summary table', () => {
    const r1 = evaluateRow(
      'sweater.jpg',
      { slot: 'mid', pattern: 'solid', seasons: ['cold'], color: '#243048' },
      sample,
      deltaE,
    )
    const r2 = evaluateRow(
      'shirt.jpg',
      { slot: 'top', pattern: 'subtle', seasons: ['warm', 'cold'], color: '#f4f4f0' },
      { ...sample, name: 'White oxford', slot: 'top', pattern: 'solid', seasons: ['warm', 'cold'], color: '#f2f1ed' },
      deltaE,
    )
    expect(r1.slotOk).toBe(true)
    expect(r1.colorOk).toBe(true)
    expect(r2.patternOk).toBe(false)

    const md = formatTable([r1, r2])
    expect(md).toContain('| File | Name | Slot | Pattern | Seasons | Colour | Price |')
    expect(md).toContain('sweater.jpg')
    expect(md).toContain('Summary: slot 2/2 (100%), pattern 1/2 (50%), seasons 2/2 (100%), colour (dE <= 18) 2/2 (100%)')
  })

  it('computes crop box IoU for shop screenshot evaluation', () => {
    const a = { x: 0.2, y: 0.2, width: 0.5, height: 0.5 }
    expect(boxIoU(a, a)).toBeCloseTo(1, 5)
    expect(boxIoU(a, { x: 0.8, y: 0.8, width: 0.2, height: 0.2 })).toBe(0)
    const row = evaluateRow(
      'shop.jpg',
      { price: 49.95, cropBox: a },
      { ...sample, price: 49.95, cropBox: { x: 0.22, y: 0.2, width: 0.48, height: 0.5 } },
      deltaE,
    )
    expect(row.priceOk).toBe(true)
    expect(row.cropOk).toBe(true)
    expect(row.cropIoU).toBeGreaterThan(0.9)
  })
})
