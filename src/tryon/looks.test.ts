import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('../vision/image', () => ({ shrink: async (b: Blob) => b }))
vi.mock('../turn', () => ({ clipToLeg: async (b: Blob) => new Blob(['frames of ' + await b.text()], { type: 'application/x-turn' }) }))
import type { Settings } from '../types'
import { DEFAULT_SETTINGS, store, wipe } from '../store/store'
import {
  clipJobs, deleteLook, keepPhoto, keepStill, keysFor, loadLook, lookKey, pastedPicture, receiveLook, rivals, saveClip, savePhoto,
  savedLooks, setClipJob, setWaiting, waitingLook,
} from './looks'
import { PARTS, legsOf, legKey } from './parts'

const pic = (s = 'x') => new Blob([s], { type: 'image/png' })
const text = async (key: string) => (await store.blob(key))?.text()
const me = (...ids: string[]): Settings => ({ ...DEFAULT_SETTINGS, personImageIds: ids })
const key = lookKey('img:me', ['b', 'a'])
const fill = async (k: string, parts: string[]) => { for (const p of parts) await store.saveBlob(pic(p), `${k}:${p}`) }
beforeEach(async () => { await wipe(); vi.unstubAllGlobals() })

it('names a look by the front photo and the pieces, in any order', () => {
  expect(key).toBe('look:v2:img:me:a+b')
  expect(lookKey('img:me', ['a', 'b'])).toBe(key)
})
it('still finds a look after a side photo of him is added, and not after a new front photo', async () => {
  await keepStill(pic(), key, {})
  const more: Settings = { ...me('img:me', 'img:side'), personRoles: { 'img:me': 'front', 'img:side': 'left' } }
  expect(await keysFor(['a', 'b'], me('img:me'))).toEqual([key])
  expect(await keysFor(['a', 'b'], more)).toEqual([key])
  expect(await keysFor(['a', 'b'], me('img:new'))).toEqual([lookKey('img:new', ['a', 'b'])])
})
it('falls back to looks from version 1 with the same front photo, and lists them', async () => {
  const old = 'look:v1:1K:img:me,img:face:a+b'
  await store.saveBlob(pic(), old); await store.saveBlob(pic(), old + ':turn'); await store.saveBlob(pic(), 'look:v1:2K:img:other:a+b')
  expect(await keysFor(['b', 'a'], me('img:me', 'img:face', 'img:third'))).toEqual([key, old])
  expect((await loadLook(old))?.clip).toBeDefined()
  expect((await savedLooks()).map(l => l.key).sort()).toEqual([old, 'look:v1:2K:img:other:a+b'])
})
it('lists looks newest first, and never a part as a look', async () => {
  const old = 'look:v1:1K:img:me:a+c'
  await store.saveBlob(pic(), old)
  await keepStill(pic(), key, { a: 'Tee' }); await fill(key, PARTS)
  const all = await savedLooks()
  expect(all.map(l => l.key)).toEqual([key, old])
  expect(all[0]).toMatchObject({ ids: ['a', 'b'], names: { a: 'Tee' }, people: 'img:me' })
})
it('removes every part with the look', async () => {
  await keepStill(pic(), key, {}); await fill(key, PARTS); await setClipJob(`${key}:leg-front-back`, { id: '1', at: 0 })
  await deleteLook(key)
  expect(await store.looks()).toEqual(['tryon:looks'])
  expect(await savedLooks()).toEqual([])
  expect(await clipJobs()).toEqual({})
})
it('drops everything else with a new front photo', async () => {
  await keepStill(pic('old'), key, {}); await fill(key, PARTS)
  await savePhoto(pic('new'), key, 'front', {})
  expect((await store.looks()).filter(k => k !== 'tryon:looks')).toEqual([key])
  expect(await text(key)).toBe('new')
})
it('drops only the stretches a new side photo touches, and their clips on the way', async () => {
  await keepStill(pic(), key, {}); await fill(key, PARTS)
  await setClipJob(`${key}:leg-left-back`, { id: '1', at: 0 }); await setClipJob(`${key}:leg-back-right`, { id: '2', at: 0 })
  await keepPhoto(pic('better'), key, 'left', {})
  const left = (await store.looks()).filter(k => k.startsWith(key + ':')).map(k => k.slice(key.length + 1)).sort()
  expect(left).toEqual(['back', 'left', 'leg-back-front', 'leg-back-right', 'leg-front-back', 'leg-right-front', 'right'])
  expect(Object.keys(await clipJobs())).toEqual([`${key}:leg-back-right`])
  await expect(keepPhoto(pic(), 'look:v2:img:me:z', 'back', {})).rejects.toThrow('front photo first')
})
it('gives the turn only when it is complete, in turning order, the chosen kind first', async () => {
  await keepStill(pic(), key, {})
  await store.saveBlob(pic(), legKey(key, 'front', 'back'))
  expect((await loadLook(key, 2))?.legs).toEqual([])
  await store.saveBlob(pic(), legKey(key, 'back', 'front'))
  const order = async (n: 2 | 4) => (await loadLook(key, n))?.legs.map(l => [l.from, l.to])
  expect(await order(2)).toEqual(legsOf(2))
  expect(await order(4)).toEqual(legsOf(2))
  for (const [a, b] of legsOf(4)) await store.saveBlob(pic(), legKey(key, a, b))
  expect(await order(4)).toEqual(legsOf(4))
})

it('files a shared picture under the outfit that was sent, once', async () => {
  await setWaiting({ key, ids: ['a', 'b'], names: {}, at: Date.now() })
  expect(await receiveLook(pic('front'))).toEqual(['a', 'b'])
  expect(await text(key)).toBe('front')
  expect(await receiveLook(pic())).toBeUndefined()
})
it('files a shared back photo as the back', async () => {
  await keepStill(pic('front'), key, {})
  await setWaiting({ key, ids: ['a', 'b'], names: {}, at: Date.now(), pose: 'back' })
  await receiveLook(pic('back'))
  expect([await text(key), await text(key + ':back')]).toEqual(['front', 'back'])
})
it('leaves a shared picture alone when nothing recent is waiting', async () => {
  await setWaiting({ key, ids: ['a'], names: {}, at: Date.now() - 31 * 60_000 })
  expect(await receiveLook(pic())).toBeUndefined()
  expect(await store.blob(key)).toBeUndefined()
})
it('takes a clip only while one is waiting, and keeps its frames instead of the clip', async () => {
  const clip = new Blob(['v'], { type: 'video/mp4' })
  await keepStill(pic(), key, {})
  await setWaiting({ key, ids: ['a', 'b'], names: {}, at: Date.now() })
  expect(await receiveLook(clip)).toBeUndefined()
  await setWaiting({ key, ids: ['a', 'b'], names: {}, at: Date.now(), clip: true, leg: ['front', 'back'] })
  expect(await receiveLook(pic())).toBeUndefined()
  expect(await receiveLook(clip)).toEqual(['a', 'b'])
  expect(await text(key + ':leg-front-back')).toBe('frames of v')
  expect(await waitingLook()).toBeUndefined()
  await expect(saveClip(pic(), key)).rejects.toThrow('not a video')
})
it('keeps waiting when a picture is added to another outfit or another side', async () => {
  await setWaiting({ key, ids: ['a'], names: {}, at: Date.now(), pose: 'back' })
  await savePhoto(pic(), 'look:v2:img:me:z', 'front', {}); await savePhoto(pic(), key, 'front', {})
  expect((await waitingLook())?.pose).toBe('back')
})
it('takes the picture from the clipboard and explains when there is only text', async () => {
  const p = pic(), item = (type: string) => ({ types: [type], getType: async () => p })
  vi.stubGlobal('navigator', { clipboard: { read: async () => [item('text/plain'), item('image/png')] } })
  expect(await pastedPicture()).toBe(p)
  vi.stubGlobal('navigator', { clipboard: { read: async () => [item('text/plain')] } })
  await expect(pastedPicture()).rejects.toThrow('No picture copied')
})
it('compares only the same person with one piece swapped, across both versions', () => {
  const look = (ids: string[], people = 'p') => ({ key: ids.join(), ids, people, names: {}, at: 0 })
  const all = [look(['a', 'b']), look(['a', 'c'], 'p,q'), look(['a', 'c']), look(['a', 'd'], 'q'), look(['x', 'y']), look(['a', 'b', 'c'])]
  expect(rivals(all[0], all)).toEqual([{ look: all[1], mine: 'b', theirs: 'c' }])
})
