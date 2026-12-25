import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const cut = vi.hoisted(() => ({ fail: false }))
vi.mock('../vision/image', () => ({ shrink: async (b: Blob) => b }))
vi.mock('../turn', () => ({ clipToLeg: async (b: Blob) => { if (cut.fail) throw new Error('No frames.'); return new Blob(['frames of ' + await b.text()]) } }))
import type { Garment, Settings } from '../types'
import { DEMO } from '../engine/demo'
import { DEFAULT_SETTINGS, store, wipe } from '../store/store'
import { clipJobs, keepPhoto, keepStill, lookKey, setClipJob } from './looks'
import { estimateTurn, findLook, makePhoto, makeTurn, remakeTurn } from './make'
import { PRICE, spent } from './spend'

const b64 = (s: string) => btoa(s), pic = (s: string) => new Blob([s], { type: 'image/jpeg' })
const piece = (id: string, slot: Garment['slot'], kind: string): Garment => ({ ...DEMO[0], id, name: id, slot, kind, imageId: `img:${id}` })
const tee = piece('tee', 'top', 't-shirt'), jeans = piece('jeans', 'bottom', 'jeans'), shoes = piece('shoes', 'shoes', 'sneakers'), parka = piece('parka', 'outer', 'parka')
const outfit = [tee, jeans, shoes], key = lookKey('img:me', outfit.map(g => g.id))
const settings: Settings = { ...DEFAULT_SETTINGS, geminiKey: 'k', allowPaid: true, personImageIds: ['img:me', 'img:turned', 'img:face', 'img:back'], personRoles: { 'img:me': 'front', 'img:turned': 'turned', 'img:face': 'face', 'img:back': 'back' } }

type Call = { method: string; path: string; body?: any }
let calls: Call[] = [], n = 0
/** Replaces parts of the pretend Google */
let odd: (c: Call) => Response | Promise<Response> | undefined = () => undefined
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status })
const video = (s: string) => ({ status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'video', data: b64(s), mime_type: 'video/mp4' }] }] })
async function google(url: string, init: RequestInit = {}): Promise<Response> {
  expect((init.headers as any)['x-goog-api-key']).toBe('k')
  const c = { method: init.method ?? 'GET', path: new URL(url).pathname.replace('/v1beta/', ''), body: init.body && JSON.parse(init.body as string) }
  calls.push(c)
  const other = await odd(c)
  if (other) return other
  if (c.path.endsWith(':generateContent')) return json({ candidates: [{ content: { parts: [{ thought: true, inlineData: { data: b64('no') } }, { inlineData: { mimeType: 'image/png', data: b64(`photo ${++n}`) } }] } }] })
  if (c.method === 'POST') return json({ id: `v${++n}`, status: 'in_progress' })
  return json(video(c.path.split('/')[1]))
}
const paid = () => calls.filter(c => c.method === 'POST')
const images = (c: Call) => c.body.contents[0].parts.filter((p: any) => p.inline_data).map((p: any) => atob(p.inline_data.data))
const words = (c: Call) => c.body.contents[0].parts.filter((p: any) => p.text).map((p: any) => p.text)
const text = async (k: string) => (await store.blob(k))?.text()
/** Waiting between two questions takes no time here */
async function quick<T>(job: Promise<T>): Promise<T> {
  let over = false
  const end = job.finally(() => { over = true })
  end.catch(() => undefined)
  while (!over) await vi.advanceTimersByTimeAsync(5000)
  return end
}

beforeEach(async () => {
  await wipe(); calls = []; n = 0; odd = () => undefined; cut.fail = false
  vi.useFakeTimers({ now: Date.parse('2026-12-10') }); vi.stubGlobal('fetch', google); vi.stubGlobal('navigator', {})
  for (const id of ['me', 'turned', 'face', 'back', 'tee', 'jeans', 'shoes', 'parka']) await store.saveBlob(pic(id), `img:${id}`)
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('photos', () => {
  it('sends the photos of him for that pose, then the clothes, each with its name', async () => {
    await makePhoto(outfit, 'front', settings)
    expect(images(calls[0])).toEqual(['me', 'turned', 'face', 'tee', 'jeans', 'shoes'])
    expect(words(calls[0]).slice(-3)).toEqual(['tee:', 'jeans:', 'shoes:'])
    expect(calls[0].body.generationConfig.imageConfig).toEqual({ aspectRatio: '9:16', imageSize: '2K' })
    expect(await text(key)).toBe('photo 1')
    await makePhoto(outfit, 'back', settings, 'longer hair')
    expect(images(calls[1])).toEqual(['photo 1', 'back', 'tee', 'jeans', 'shoes'])
    expect(words(calls[1])[0]).toContain('longer hair.')
    await makePhoto(outfit, 'left', settings)
    expect(images(calls[2])).toEqual(['photo 1', 'tee', 'jeans', 'shoes'])
    expect(await spent()).toBeCloseTo(3 * PRICE.photo)
  })
  it('needs the front before the back, a photo of him, and a photo of every piece, and pays for none of these', async () => {
    await expect(makePhoto(outfit, 'back', settings)).rejects.toThrow('front photo first')
    await expect(makePhoto(outfit, 'front', { ...settings, personImageIds: [] })).rejects.toThrow('photo of you from the front')
    await expect(makePhoto([{ ...tee, imageId: undefined }], 'front', settings)).rejects.toThrow('No photo yet: tee')
    expect(calls).toHaveLength(0)
  })
  it('never calls Google without permission or past the limit', async () => {
    for (const s of [{ ...settings, allowPaid: false }, { ...settings, allowPaid: undefined }, { ...settings, monthlyLimit: 0.03 }]) {
      await expect(makePhoto(outfit, 'front', s)).rejects.toThrow()
      await expect(makeTurn(outfit, s)).rejects.toThrow()
      await expect(remakeTurn(outfit, s)).rejects.toThrow()
    }
    expect(calls).toHaveLength(0)
  })
  it('says why there is no picture, and counts it, because Google accepted it', async () => {
    odd = () => json({ promptFeedback: { blockReason: 'SAFETY' } })
    await expect(makePhoto(outfit, 'front', settings)).rejects.toThrow('SAFETY')
    expect(await spent()).toBeCloseTo(PRICE.photo)
  })
  it('explains used up credit and does not count it', async () => {
    odd = () => json({ error: { message: 'x' } }, 402)
    await expect(makePhoto(outfit, 'front', settings)).rejects.toThrow('credit is used up')
    expect(await spent()).toBe(0)
  })
})

describe('turn', () => {
  it('makes 2 photos and 2 clips of 4 s, and keeps frames instead of clips', async () => {
    const steps: string[] = []
    await quick(makeTurn(outfit, settings, s => steps.push(s)))
    expect(steps).toEqual(['Step 1 of 4: photo, front', 'Step 2 of 4: photo, back', 'Step 3 of 4: clip, front to back', 'Step 4 of 4: clip, back to front'])
    const clip = paid()[2].body
    expect(clip).toMatchObject({ background: true, store: true, response_format: { type: 'video', aspect_ratio: '9:16', resolution: '720p', duration: '4s' } })
    expect(clip.input.map((x: any) => (x.type === 'image' ? atob(x.data) : 'text'))).toEqual(['photo 1', 'photo 2', 'text'])
    expect(await text(`${key}:leg-front-back`)).toBe('frames of v3')
    expect(await clipJobs()).toEqual({})
    expect(await store.blob(`${key}:turn`)).toBeUndefined()
    expect(await spent()).toBeCloseTo(2 * PRICE.photo + 8 * PRICE.second)
    expect((await findLook(outfit, settings))?.legs).toHaveLength(2)
    // Nothing left to do
    calls = []; await quick(makeTurn(outfit, settings)); expect(calls).toHaveLength(0)
  })
  it('makes 4 clips of 3 s with 4 photos', async () => {
    await quick(makeTurn(outfit, { ...settings, turnPhotos: 4 }))
    expect(paid()).toHaveLength(8)
    expect(paid().slice(4).map(c => c.body.response_format.duration)).toEqual(['3s', '3s', '3s', '3s'])
  })
  it('goes on where it stopped, and never pays twice for a finished clip', async () => {
    odd = c => { if (c.method === 'GET') throw new Error('offline') }
    await expect(quick(makeTurn(outfit, settings))).rejects.toThrow('It is paid for')
    expect(paid()).toHaveLength(3)
    expect(Object.keys(await clipJobs())).toEqual([`${key}:leg-front-back`])
    expect((await estimateTurn(outfit, settings)).usd).toBeCloseTo(4 * PRICE.second)
    odd = () => undefined; calls = []
    await quick(makeTurn(outfit, settings))
    expect(calls[0]).toMatchObject({ method: 'GET', path: 'interactions/v3' })
    expect(paid()).toHaveLength(1)
    expect(await text(`${key}:leg-front-back`)).toBe('frames of v3')
    expect(await spent()).toBeCloseTo(2 * PRICE.photo + 8 * PRICE.second)
  })
  it('collects paid clips even when paid calls are off again', async () => {
    await keepStill(pic('f'), key, {}); await keepPhoto(pic('b'), key, 'back', {})
    await store.saveBlob(pic('leg'), `${key}:leg-back-front`); await setClipJob(`${key}:leg-front-back`, { id: 'v9', at: 0 })
    await quick(makeTurn(outfit, { ...settings, allowPaid: false }))
    expect(paid()).toHaveLength(0)
    expect(await text(`${key}:leg-front-back`)).toBe('frames of v9')
  })
  it('keeps the clip at Google until its frames are saved', async () => {
    cut.fail = true
    await expect(quick(makeTurn(outfit, settings))).rejects.toThrow('No frames.')
    cut.fail = false; calls = []
    await quick(makeTurn(outfit, settings))
    expect(paid()).toHaveLength(1)
  })
  it('waits while Google works, and forgives short gaps', async () => {
    let asked = 0
    odd = c => { if (c.method === 'GET' && ++asked < 9) { if (asked % 3 === 0) throw new Error('gap'); return json({ id: 'x', status: 'in_progress' }) } }
    await quick(makeTurn(outfit, settings))
    expect(await text(`${key}:leg-back-front`)).toBe('frames of v4')
  })
  it('makes a clip again when Google failed or forgot it', async () => {
    odd = c => (c.method === 'GET' ? json({ status: 'failed', error: { message: 'too busy' } }) : undefined)
    await expect(quick(makeTurn(outfit, settings))).rejects.toThrow('too busy')
    expect(await clipJobs()).toEqual({})
    await setClipJob(`${key}:leg-front-back`, { id: 'gone', at: 0 })
    odd = c => (c.path.endsWith('gone') ? json({ error: { message: 'not found' } }, 404) : undefined)
    calls = []; await quick(makeTurn(outfit, settings))
    expect(paid()).toHaveLength(2)
  })
  it('throws away a clip of a photo that was replaced meanwhile', async () => {
    odd = async c => { if (c.method === 'GET') await keepPhoto(pic('better'), key, 'back', {}); return undefined as any }
    await expect(quick(makeTurn(outfit, settings))).rejects.toThrow('photo changed')
    expect(await store.blob(`${key}:leg-front-back`)).toBeUndefined()
  })
  it('makes the clip while waiting when it cannot run in the background', async () => {
    odd = c => (c.path !== 'interactions' ? undefined : c.body.background ? json({ error: { message: 'background is not supported for this model' } }, 400) : json({ id: 'now', ...video('direct') }))
    await quick(makeTurn(outfit, settings))
    expect(await text(`${key}:leg-front-back`)).toBe('frames of direct')
    expect(await spent()).toBeCloseTo(2 * PRICE.photo + 8 * PRICE.second)
  })
  it('does not start a turn that would not fit in the limit', async () => {
    await expect(makeTurn(outfit, { ...settings, monthlyLimit: 0.5 })).rejects.toThrow('This costs $0.66')
    expect(calls).toHaveLength(0)
  })
  it('stops before the next step when onStep throws', async () => {
    await expect(quick(makeTurn(outfit, settings, s => { if (s.startsWith('Step 2')) throw new Error('paused') }))).rejects.toThrow('paused')
    expect(paid()).toHaveLength(1)
  })
  it('makes only the clips again on request', async () => {
    await quick(makeTurn(outfit, settings)); calls = []
    await quick(remakeTurn(outfit, settings))
    expect(paid().map(c => c.path)).toEqual(['interactions', 'interactions'])
  })
})

describe('findLook', () => {
  it('shows the look without the coat, and names the coat, until there is one with it', async () => {
    await keepStill(pic('plain'), key, {})
    expect(await findLook(outfit, settings)).not.toHaveProperty('without')
    const look = await findLook([...outfit, parka], settings)
    expect(look).toMatchObject({ key, ids: ['jeans', 'shoes', 'tee'], without: parka })
    await keepStill(pic('coat'), lookKey('img:me', [...outfit, parka].map(g => g.id)), {})
    expect(await (await findLook([...outfit, parka], settings))!.photos.front!.text()).toBe('coat')
    expect(await findLook([tee, jeans], settings)).toBeUndefined()
  })
  it('uses a look from version 1 only when there is no new one', async () => {
    const old = 'look:v1:1K:img:me,img:turned:jeans+shoes+tee'
    await store.saveBlob(pic('old'), old)
    expect((await findLook(outfit, settings))?.key).toBe(old)
    await keepStill(pic('new'), key, {})
    expect((await findLook(outfit, settings))?.key).toBe(key)
  })
})
