import { afterEach, describe, expect, it, vi } from 'vitest'
import { TAG_PROMPT, TAG_SCHEMA, clean, parseCropBox, tagGarment, tagShopScreenshot } from './tag'

const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' })
const reply = (body: unknown, status = 200) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))

afterEach(() => vi.unstubAllGlobals())

describe('tagGarment and clean', () => {
  it('keeps the coat type for coats only', () => {
    expect(clean({ slot: 'outer', kind: 'wool jacket', coat: 'light' }).coat).toBe('light')
    expect(clean({ slot: 'outer', kind: 'parka', coat: 'warm' }).coat).toBeUndefined()
    expect(clean({ slot: 'mid', kind: 'crew sweater', coat: 'heavy' }).coat).toBeUndefined()
  })
  it('sends the prompt, schema and image, without the deprecated temperature', async () => {
    const raw = {
      name: 'Navy crew sweater',
      slot: 'mid',
      kind: 'crew sweater',
      color: '#232F46',
      pattern: 'solid',
      formality: 3,
      fit: 'regular',
      occasions: ['work', 'casual', 'evening'],
      seasons: ['cold'],
    }
    reply({ candidates: [{ content: { parts: [{ text: JSON.stringify(raw) }] } }] })

    const out = await tagGarment(jpeg(), 'test-key')
    expect(out).toEqual({ ...raw, color: '#232f46', price: undefined })

    const body = JSON.parse((fetch as any).mock.calls[0][1].body)
    expect(body.contents[0].parts[0].text).toBe(TAG_PROMPT)
    expect(body.generationConfig.responseSchema).toEqual(TAG_SCHEMA)
    expect(body.generationConfig).not.toHaveProperty('temperature')
  })

  it('tags shop screenshots with price and normalized crop box', async () => {
    const raw = {
      name: 'Olive overshirt',
      slot: 'mid',
      kind: 'overshirt',
      color: '#5d6146',
      pattern: 'solid',
      formality: 3,
      fit: 'regular',
      occasions: ['work', 'casual'],
      seasons: ['warm', 'cold'],
      price: 59.95,
      box_2d: [180, 220, 640, 780],
    }
    reply({ candidates: [{ content: { parts: [{ text: JSON.stringify(raw) }] } }] })

    const out = await tagShopScreenshot(jpeg(), 'test-key')
    expect(out.price).toBe(59.95)
    expect(out.cropBox).toEqual({ x: 0.22, y: 0.18, width: 0.56, height: 0.46 })

    const body = JSON.parse((fetch as any).mock.calls[0][1].body)
    expect(body.contents[0].parts[0].text).toContain('shop or product listing')
  })

  it('throws a clear error when Google returns empty content', async () => {
    reply({ candidates: [{ content: { parts: [] } }] })
    await expect(tagGarment(jpeg(), 'test-key')).rejects.toThrow('no description')
  })

  it('normalizes hex colours, prices, formality, and invalid fields', () => {
    expect(clean({ color: '232F46', price: '€39,95', formality: 2.6 })).toMatchObject({
      color: '#232f46',
      price: 39.95,
      formality: 2.5,
    })
    expect(clean({ color: '#abc', price: '$1,299.50', formality: 0 })).toMatchObject({
      color: '#aabbcc',
      price: 1299.5,
      formality: 3,
    })
    expect(clean({ color: 'navy blue', price: -5, slot: 'hat', pattern: 'loud', seasons: [] })).toMatchObject({
      color: '#888888',
      price: undefined,
      slot: 'top',
      pattern: 'solid',
      seasons: ['warm', 'cold'],
    })
  })

  it('parses and clamps crop boxes while rejecting degenerate boxes', () => {
    expect(parseCropBox([100, 200, 900, 800])).toEqual({ x: 0.2, y: 0.1, width: 0.6, height: 0.8 })
    expect(parseCropBox([0.1, 0.2, 0.9, 0.8])).toEqual({ x: 0.2, y: 0.1, width: 0.6, height: 0.8 })
    expect(parseCropBox([-50, 100, 1100, 950])).toEqual({ x: 0.1, y: 0, width: 0.85, height: 1 })
    expect(parseCropBox([500, 500, 510, 510])).toBeUndefined()
    expect(parseCropBox(undefined, { x: 0.1, y: 0.2, width: 0.5, height: 0.4 })).toEqual({
      x: 0.1,
      y: 0.2,
      width: 0.5,
      height: 0.4,
    })
  })

  it('maps model photo_issue values to one short plain instruction', () => {
    const blurry = clean({ photo_issue: 'blurry' })
    expect(blurry.issue).toBe('blurry')
    expect(blurry.instruction).toBe('Photo is blurry. Hold steady and take it again in good light.')

    const cutoff = clean({ photo_issue: 'cutoff' })
    expect(cutoff.issue).toBe('cutoff')
    expect(cutoff.instruction).toBe('Part of the piece is cut off. Step back so the whole item fits in frame.')

    const multiple = clean({ photo_issue: 'multiple' })
    expect(multiple.issue).toBe('multiple')
    expect(multiple.instruction).toBe('Several pieces are in this photo. Photograph one piece at a time.')

    const ok = clean({ photo_issue: 'ok' })
    expect(ok.issue).toBeUndefined()
    expect(ok.instruction).toBeUndefined()
  })
})

it('reads prices in European and English notation', () => {
  const price = (p: string) => clean({ price: p }).price
  expect([price('39,95 EUR'), price('1.299,00'), price('1,299.00'), price('25')]).toEqual([39.95, 1299, 1299, 25])
})

it('waits and tries again when the free limit is reached', async () => {
  vi.useFakeTimers()
  const ok = { candidates: [{ content: { parts: [{ text: '{"name":"Black tee"}' }] } }] }
  const f = vi.fn()
    .mockResolvedValueOnce(new Response('{"error":{"message":"quota"}}', { status: 429 }))
    .mockResolvedValueOnce(new Response(JSON.stringify(ok)))
  vi.stubGlobal('fetch', f)
  const done = tagGarment(jpeg(), 'k')
  await vi.advanceTimersByTimeAsync(16_000)
  expect((await done).name).toBe('Black tee')
  expect(f).toHaveBeenCalledTimes(2)
  vi.useRealTimers()
})

it('files sweatshirts and knits as layers, and leaves real tops alone', () => {
  const slot = (kind: string, given = 'top') => clean({ kind, slot: given }).slot
  expect(['crew sweatshirt', 'sweat shirt', 'hoodie', 'crew sweater', 'overshirt'].map(k => slot(k))).toEqual(Array(5).fill('mid'))
  expect(['long-sleeve tee', 't-shirt', 'oxford shirt', 'polo'].map(k => slot(k))).toEqual(Array(4).fill('top'))
  expect(slot('fleece jacket', 'outer')).toBe('outer')
})
