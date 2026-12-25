import { describe, expect, it } from 'vitest'
import { DETAILS_RULES, MAX_DETAILS, cleanDetails, detailsToSave } from './details'
import { TAG_PROMPT, clean } from './tag'

describe('cleanDetails', () => {
  it('keeps a normal answer as it is', () => {
    const text = 'Loose boxy fit, dropped shoulders, short placket with two buttons, five thin stripes, bright green over pale yellow. 60/40 cotton-linen knit, small "R" on the left side of the picture.'
    expect(cleanDetails(text)).toBe(text)
  })
  it('tells no answer from nothing to say', () => {
    expect([undefined, null, 4, {}, ['wide']].map(cleanDetails)).toEqual(Array(5).fill(undefined))
    expect(['', '  \n ', 'none', 'None.', 'N/A', 'null', 'Nothing visible.', 'No details'].map(cleanDetails)).toEqual(Array(8).fill(''))
    expect(cleanDetails('No contrast stitching')).toBe('No contrast stitching')
  })
  it('makes one plain line without markup, links, invisible characters or long dashes', () => {
    expect(cleanDetails('Details:\n- **Very wide**,\tbaggy <b>hem</b> , see https://shop.example/x?y=1 now'))
      .toBe('- Very wide, baggy b hem /b, see now')
    expect(cleanDetails('five stripes \u2014 green, 2\u20133 cm wide, soft\u00adknit\u200b\u202e'))
      .toBe('five stripes, green, 2-3 cm wide, softknit')
    expect(cleanDetails('a\u0000b\u0007c')).toBe('a b c')
  })
  it('cuts at 280 characters after a whole phrase, or a whole word', () => {
    const phrases = cleanDetails(Array(30).fill('very wide straight leg').join(', '))!
    expect(phrases.length).toBeLessThanOrEqual(MAX_DETAILS)
    expect(phrases.endsWith('very wide straight leg')).toBe(true)
    const words = cleanDetails(Array(90).fill('wide').join(' '))!
    expect(words.length).toBeLessThanOrEqual(MAX_DETAILS)
    expect(words.endsWith(' wide')).toBe(true)
    expect(cleanDetails('x'.repeat(500))).toHaveLength(MAX_DETAILS)
    expect(cleanDetails('x'.repeat(MAX_DETAILS))).toHaveLength(MAX_DETAILS)
  })
  it('is part of the photo reading', () => {
    expect(TAG_PROMPT).toContain(DETAILS_RULES)
    expect(clean({ details: ' Ribbed\nknit ' }).details).toBe('Ribbed knit')
    expect(clean({ details: 'none' }).details).toBe('')
    expect('details' in clean({ details: 7 })).toBe(false)
  })
})

describe('detailsToSave, the form rule', () => {
  it('keeps what was there when the field was not touched', () => {
    expect(detailsToSave(undefined, undefined)).toBeUndefined()
    expect(detailsToSave(undefined, '')).toBe('')
    expect(detailsToSave(undefined, 'Very wide')).toBe('Very wide')
  })
  it('an empty field on a piece never read stays unread', () => {
    expect(detailsToSave('', undefined)).toBeUndefined()
    expect(detailsToSave('  \n', undefined)).toBeUndefined()
  })
  it('saves typed text on one line, and an emptied field as empty', () => {
    expect(detailsToSave(' Very wide,\nno taper ', undefined)).toBe('Very wide, no taper')
    expect(detailsToSave('', 'Very wide')).toBe('')
    expect(detailsToSave('x'.repeat(400), 'Very wide')).toHaveLength(MAX_DETAILS)
  })
})
