import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cropImage, shrink } from './image'
import { intake, readDetails, readDetailsOf } from './intake'

// A small stand-in for the browser: photos have a size and canvases remember what was drawn on them
type Drawn = { file: Blob; args: number[]; width: number; height: number }
const sizes = new Map<Blob, [number, number]>()
let drawn: Drawn[], open: number, mostOpen: number, broken: Set<Blob>

const photo = (width: number, height: number) => {
  const b = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
  sizes.set(b, [width, height])
  return b
}
const answer = (tags: object, status = 200) => vi.stubGlobal('fetch', vi.fn(async () =>
  new Response(JSON.stringify(status === 200 ? { candidates: [{ content: { parts: [{ text: JSON.stringify(tags) }] } }] } : { error: { message: 'no' } }), { status })))
const sent = (i = 0) => JSON.parse((fetch as any).mock.calls[i][1].body).contents[0].parts[0].text as string

beforeEach(() => {
  drawn = []; open = 0; mostOpen = 0; broken = new Set()
  vi.stubGlobal('createImageBitmap', async (file: Blob, options: object) => {
    expect(options).toEqual({ imageOrientation: 'from-image' })
    mostOpen = Math.max(mostOpen, ++open)
    await new Promise(r => setTimeout(r))
    const size = sizes.get(file)
    if (!size || broken.has(file)) { open--; throw new Error('bad file') }
    return { file, width: size[0], height: size[1], close: () => { open-- } }
  })
  vi.stubGlobal('document', { createElement: () => {
    const c = {
      width: 0, height: 0,
      getContext: () => ({ drawImage: (bmp: any, ...args: number[]) => { drawn.push({ file: bmp.file, args, width: c.width, height: c.height }) } }),
      toBlob: (done: (b: Blob) => void) => done(photo(c.width, c.height)),
    }
    return c
  } })
})
afterEach(() => vi.unstubAllGlobals())

const jeans = { name: 'Dark jeans', slot: 'bottom', kind: 'wide jeans', details: 'Very wide, no taper', box_2d: [200, 100, 700, 900] }

describe('intake', () => {
  it('crops a shop piece from the full size file, not from the shrunk copy', async () => {
    const file = photo(1080, 2400)
    answer(jeans)
    const { photo: kept, tags, failure } = await intake(file, 'k', 'shop')
    expect(failure).toBeUndefined()
    expect(tags).toMatchObject({ kind: 'wide jeans', details: 'Very wide, no taper' })
    expect(drawn[0]).toMatchObject({ file, width: 720, height: 1600 })
    // 80% of 1080 and 50% of 2400, with 4% of air on each side
    expect(drawn[1]).toEqual({ file, args: [73, 432, 934, 1296, 0, 0, 934, 1296], width: 934, height: 1296 })
    expect(sizes.get(kept)).toEqual([934, 1296])
    expect(mostOpen).toBe(1)
    expect(open).toBe(0)
  })
  it('keeps at most 1600 pixels of a large photo', async () => {
    answer(jeans)
    const { photo: kept } = await intake(photo(3000, 4000), 'k', 'shop')
    expect(drawn[1].args.slice(0, 4)).toEqual([204, 720, 2592, 2160])
    expect(sizes.get(kept)).toEqual([1600, 1333])
  })
  it('keeps the whole photo in wardrobe mode, and shop photos without a box', async () => {
    answer(jeans)
    expect(sizes.get((await intake(photo(3000, 4000), 'k', 'wardrobe')).photo)).toEqual([1200, 1600])
    answer({ ...jeans, box_2d: undefined })
    expect(sizes.get((await intake(photo(375, 500), 'k', 'shop')).photo)).toEqual([375, 500])
    expect(drawn).toHaveLength(2)
  })
  it('returns the photo and the reason when Google could not read it', async () => {
    answer({}, 400)
    const r = await intake(photo(1080, 2400), 'k', 'shop')
    expect(sizes.get(r.photo)).toEqual([720, 1600])
    expect(r.tags).toBeUndefined()
    expect(r.failure?.message).toContain('400')
  })
  it('crops the shrunk copy when the file no longer opens', async () => {
    const file = photo(1080, 2400)
    answer(jeans)
    const reply = fetch
    vi.stubGlobal('fetch', async (...a: Parameters<typeof fetch>) => { broken.add(file); return reply(...a) })
    const r = await intake(file, 'k', 'shop')
    expect(r.tags?.kind).toBe('wide jeans')
    expect(sizes.get(r.photo)).toEqual([624, 864])
  })
  it('throws only when the file is not a picture', async () => {
    answer(jeans)
    await expect(intake(new Blob(['text']), 'k', 'shop')).rejects.toThrow('Could not read this photo')
    expect(fetch).not.toHaveBeenCalled()
  })
})

it('opens one photo at a time, also when several are asked for together, and after a bad one', async () => {
  const jobs = await Promise.allSettled([shrink(photo(4000, 3000)), shrink(new Blob(['x'])), cropImage(photo(4000, 3000), { x: 0, y: 0, width: 1, height: 1 }), shrink(photo(800, 600))])
  expect(jobs.map(j => j.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled'])
  expect(mostOpen).toBe(1)
  expect(drawn.map(d => d.width)).toEqual([1280, 1280, 800])
})

describe('readDetails', () => {
  it('asks only for the details, once, and cleans them', async () => {
    answer({ details: 'Ribbed\nknit' })
    expect(await readDetails(photo(400, 500), 'k')).toBe('Ribbed knit')
    const body = JSON.parse((fetch as any).mock.calls[0][1].body)
    expect(Object.keys(body.generationConfig.responseSchema.properties)).toEqual(['details'])
    expect(body.generationConfig).not.toHaveProperty('temperature')
  })
  it('gives an empty text when there is nothing to say', async () => {
    answer({ details: 'none' })
    expect(await readDetails(photo(400, 500), 'k')).toBe('')
    answer({})
    expect(await readDetails(photo(400, 500), 'k')).toBe('')
  })
  it('names the piece when it is known', async () => {
    answer({ details: 'Very wide' })
    await readDetailsOf({ name: 'Dark "wide" jeans', kind: 'wide jeans' }, photo(400, 500), 'k')
    expect(sent()).toContain('"Dark \\"wide\\" jeans (wide jeans)"')
  })
  it('does not wait by itself when the free limit is reached', async () => {
    answer({}, 429)
    await expect(readDetails(photo(400, 500), 'k')).rejects.toMatchObject({ status: 429 })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
