import { describe, expect, it } from 'vitest'
import type { Garment } from '../types'
import { DEMO } from '../engine/demo'
import { backText, clipText, frontText, photoText, sideText } from './texts'

const g = (name: string, slot: Garment['slot'], kind: string, more: Partial<Garment> = {}): Garment => ({ ...DEMO[0], id: name, name, slot, kind, ...more })
const tee = g('White tee', 'top', 't-shirt', { fit: 'regular' })
const polo = g('Striped polo', 'mid', 'polo', { fit: 'loose', details: 'loose boxy fit, dropped shoulders, short placket with two buttons, five thin stripes in bright green and pale yellow.' })
const jeans = g('Brown jeans', 'bottom', 'wide jeans', { fit: 'loose', details: 'Very wide, baggy, straight from hip to hem, no taper. Hammer loop on the left leg. White contrast stitching.' })
const shoes = g('White sneakers', 'shoes', 'sneakers', { fit: 'regular' })
const fit = [jeans, tee, shoes, polo]
const lineOf = (text: string, name: string) => text.split('\n').find(l => l.startsWith(name))!

describe('front', () => {
  const t = frontText(fit)
  it('lists the pieces from the outside in, then down', () => {
    expect(['Striped polo:', 'White tee:', 'Brown jeans:', 'White sneakers:'].map(n => t.indexOf(n))).toEqual([...['Striped polo:', 'White tee:', 'Brown jeans:', 'White sneakers:'].map(n => t.indexOf(n))].sort((a, b) => a - b))
  })
  it('says where layers show, and uses fit and details', () => {
    expect(lineOf(t, 'Striped polo')).toBe('Striped polo: worn over the t-shirt. loose boxy fit, dropped shoulders, short placket with two buttons, five thin stripes in bright green and pale yellow.')
    expect(lineOf(t, 'White tee')).toBe('White tee: t-shirt, visible only at the neck, regular fit.')
    expect(lineOf(t, 'Brown jeans')).toContain('wide jeans, loose fit. Very wide, baggy')
    expect(lineOf(t, 'White sneakers')).toBe('White sneakers: as in the photo.')
  })
  it('opens cardigans, overshirts, blazers and coats, and nothing else', () => {
    const neck = (mid: Garment) => /only at the neck/.test(lineOf(frontText([tee, mid]), 'White tee'))
    for (const k of ['crew sweater', 'hoodie', 'sweatshirt', 'polo shirt', 'half-zip sweater']) expect([k, neck(g('X', 'mid', k))]).toEqual([k, true])
    for (const k of ['cardigan', 'overshirt', 'blazer', 'zip hoodie', 'flannel shirt']) expect([k, neck(g('X', 'mid', k))]).toEqual([k, false])
    const coat = frontText([...fit, g('Black puffer', 'outer', 'puffer jacket')])
    expect(lineOf(coat, 'Black puffer')).toContain('worn open over the polo')
    expect(lineOf(coat, 'White tee')).toContain('only at the neck')
    expect(lineOf(frontText([tee]), 'White tee')).not.toContain('visible')
  })
  it('says that a shirt over a t-shirt is open, also with a jacket on top', () => {
    const shirt = g('White oxford', 'top', 'oxford shirt'), t = frontText([shirt, jeans, tee, g('Red jacket', 'outer', 'denim jacket'), shoes])
    expect(lineOf(t, 'Red jacket')).toContain('worn open over the oxford shirt')
    expect(lineOf(t, 'White oxford')).toContain('worn open over the t-shirt')
    expect(lineOf(t, 'White tee')).toContain('visible at the neck and down the open front')
    expect(t.indexOf('White oxford:')).toBeLessThan(t.indexOf('White tee:'))
  })
  it('fits any person, and adds a correction once', () => {
    expect(t).not.toMatch(/\b(man|he|his|him|she|her)\b/i)
    const fixed = frontText(fit, '  the loop is on\n the other leg ')
    expect(fixed.match(/the loop is on the other leg\./g)).toHaveLength(1)
    expect(t).not.toContain('Important')
  })
  it('keeps every piece on one line, whatever the details contain', () =>
    expect(frontText([{ ...tee, details: 'a\nb\n\nc' }]).split('\n')).toHaveLength(3))
})
describe('back and sides', () => {
  it('keeps cut and pattern, and leaves out buttons, loops and logos', () => {
    const t = backText(fit, true)
    expect(t).toContain('exactly from behind')
    expect(lineOf(t, 'Brown jeans')).toBe('Brown jeans: same loose fit, length, colour and pattern as in the front photo. Very wide, baggy, straight from hip to hem, no taper, White contrast stitching.')
    expect(lineOf(t, 'Striped polo')).not.toMatch(/button/)
    expect(t).toContain('from behind in other clothes')
  })
  it('explains the photo of him only when there is one', () => expect(backText(fit, false)).not.toContain('other clothes'))
  it('names the edge he faces', () => {
    expect(sideText('left', fit, false)).toContain('facing the left edge')
    expect(photoText('right', fit, false)).toContain('facing the right edge')
  })
})
describe('clip', () => {
  it('turns by the left edge first, then the right edge', () => {
    expect(clipText('front', 'back')).toMatch(/half of a full turn: starts facing the camera, passes facing the left edge.*ends with the back to the camera/)
    expect(clipText('back', 'front')).toMatch(/passes facing the right edge.*ends facing the camera/)
    expect(clipText('left', 'back')).toMatch(/a quarter of a full turn: starts facing the left edge of the picture, and ends with the back/)
    expect(clipText('front', 'left')).toContain('Eyes open')
  })
})
it('has no long dashes', () => expect([frontText(fit, 'x'), backText(fit, true), clipText('front', 'back')].join()).not.toMatch(/[\u2013\u2014]/))
