import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('../turn', () => ({ clipToLeg: async (b: Blob) => b }))
vi.mock('../vision/image', () => ({ shrink: async (b: Blob) => { if (b.size === 3) throw new Error('bad'); return b } }))
import type { Garment, Outfit, Settings } from '../types'
import { DEMO } from '../engine/demo'
import { DEFAULT_SETTINGS, store, wipe } from '../store/store'
import { addBatch, batchText, codeOf, libraryFiles, nextBatch } from './batch'
import { lookKey } from './looks'

const g = (id: string, slot: Garment['slot'], name = id): Garment => ({ ...DEMO[0], id, name, slot, kind: '', imageId: `img:${id}` })
const me: Settings = { ...DEFAULT_SETTINGS, personImageIds: ['a', 'b', 'c', 'd'], personRoles: { a: 'front', b: 'turned', c: 'face', d: 'back' } }
const jeans = g('j', 'bottom', 'Calças'), shoes = g('s', 'shoes', 'White sneakers')
const of = (top: Garment): Outfit => ({ quality: 1, items: [top, jeans, shoes] })
const list = [of(g('t1', 'top', 'Black tee')), of(g('t2', 'top', 'Black tee')), of(g('t3', 'top', 'Polo')), of({ ...g('t4', 'top'), imageId: undefined })]
const key = (o: Outfit) => lookKey('a', o.items.map(x => x.id))
const file = (name: string, body = 'picture') => new File([body], name, { type: 'image/jpeg' })
beforeEach(wipe)

it('puts every photo in the library once, with names that differ', () => {
  const names = libraryFiles(list, me).map(f => f.name)
  expect(names.slice(0, 3)).toEqual(['you-front', 'you-turned', 'you-face'])
  expect(names).toHaveLength(3 + 5); expect(new Set(names).size).toBe(8)
  expect(names.filter(n => n.startsWith('black-tee-'))).toHaveLength(2)
})
it('takes the next outfits without a photo, using names from the library', () => {
  const b = nextBatch(list, me, new Set([key(list[0])]), 10), names = libraryFiles(list, me).map(f => f.name)
  expect(b.map(x => x.key)).toEqual([key(list[1]), key(list[2])])
  expect(b[0].files).toHaveLength(6); expect(b[0].files.every(f => names.includes(f))).toBe(true)
  expect(nextBatch(list, me, new Set(), 1)).toHaveLength(1)
  expect(batchText(b)).toContain(`Name: ${codeOf(key(list[1]))}`)
  expect(nextBatch(list, DEFAULT_SETTINGS, new Set(), 10)).toEqual([])
})
it('matches pictures by code in any order, and keeps looks that exist', async () => {
  const [a, b, c] = list.map(key)
  await store.saveBlob(file('x', 'old'), c)
  const r = await addBatch([file(`${codeOf(b)} (1).jpg`, 'second'), file(`Look_${codeOf(a).slice(5).toUpperCase()}_2k.png`, 'first'), file(`${codeOf(c)}.jpg`), file('IMG_1.jpg')], list, me)
  expect(r).toEqual({ added: 2, there: 1, unknown: ['IMG_1.jpg'], failed: [] })
  expect(await (await store.blob(a))!.text()).toBe('first'); expect(await (await store.blob(b))!.text()).toBe('second'); expect(await (await store.blob(c))!.text()).toBe('old')
})
it('replaces a look only when the name says new', async () => {
  const a = key(list[0])
  await store.saveBlob(file('x', 'old'), a)
  expect(await addBatch([file(`${codeOf(a)}-new.jpg`, 'better')], list, me)).toMatchObject({ added: 1, there: 0 })
  expect(await (await store.blob(a))!.text()).toBe('better')
})
it('goes on after a picture it cannot read', async () => {
  const [a, b] = list.map(key)
  expect(await addBatch([file(`${codeOf(a)}.jpg`, 'bad'), file(`${codeOf(b)}.jpg`)], list, me)).toMatchObject({ added: 1, failed: [`${codeOf(a)}.jpg`] })
})
