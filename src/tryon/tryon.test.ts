import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEMO } from '../engine/demo'
import { clean } from '../vision/tag'
import { lookKey, lookKeys, tryOn, tryOnPrompt, turnaround } from './tryon'

const png = () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
const reply = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
afterEach(() => vi.unstubAllGlobals())

describe('try-on', () => {
  it('numbers garment images after the person images', () => {
    const p = tryOnPrompt(3, [DEMO[3], DEMO[9]])
    expect(p).toContain('Image 4: White oxford')
    expect(p).toContain('Image 5: Indigo jeans')
  })
  it('skips thought parts and returns the image', async () => {
    reply({ candidates: [{ content: { parts: [{ thought: true, inlineData: { data: 'AAAA' } }, { text: 'ok' }, { inlineData: { mimeType: 'image/png', data: 'AQID' } }] } }] })
    const out = await tryOn({ person: [png()], garments: [{ garment: DEMO[9], image: png() }, { garment: DEMO[3], image: png() }], size: '1K' }, 'k')
    expect(out.size).toBe(3)
    const body = JSON.parse((fetch as any).mock.calls[0][1].body)
    expect(body.contents[0].parts).toHaveLength(4)
    expect(body.contents[0].parts[0].text).toContain('Image 2: White oxford')
  })
  it('explains a blocked request', async () => {
    reply({ promptFeedback: { blockReason: 'SAFETY' } })
    await expect(tryOn({ person: [png()], garments: [], size: '1K' }, 'k')).rejects.toThrow('SAFETY')
  })
  it('reads the video out of the steps', async () => {
    reply({ steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'video', data: 'AQID', mime_type: 'video/mp4' }] }] })
    expect((await turnaround(png(), 'k')).type).toBe('video/mp4')
  })
  it('caches per outfit, whatever the order', () => expect(lookKey(['a', 'b'], ['p'], '1K')).toBe(lookKey(['b', 'a'], ['p'], '1K')))
  it('still finds looks made with an older prompt', () => {
    const old = lookKey(['a'], ['p'], '1K', 1)
    const keys = lookKeys(['a'], ['p'], '2K', 3)
    expect(keys[0]).toBe(lookKey(['a'], ['p'], '2K', 3))
    expect(keys).toContain(old)
  })
})

it('forces model tags into the contract', () => {
  const t = clean({ name: 'x', slot: 'hat', color: 'blue', formality: 9, occasions: ['gala'], seasons: [] })
  expect(t).toMatchObject({ slot: 'top', color: '#888888', formality: 5, occasions: ['casual'], seasons: ['warm', 'cold'] })
})
