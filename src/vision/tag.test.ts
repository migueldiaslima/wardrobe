import { afterEach, describe, expect, it, vi } from 'vitest'
import { TAG_PROMPT, TAG_SCHEMA, clean, tagGarment } from './tag'

const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' })
const reply = (body: unknown, status = 200) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))

afterEach(() => vi.unstubAllGlobals())

describe('tagGarment and clean', () => {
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
})

it('reads prices in European and English notation', () => {
  const price = (p: string) => clean({ price: p }).price
  expect([price('39,95 EUR'), price('1.299,00'), price('1,299.00'), price('25')]).toEqual([39.95, 1299, 1299, 25])
})
