import { beforeEach, expect, it, vi } from 'vitest'

const db = new Map<string, Blob>()
vi.mock('../store/store', () => ({ store: {
  blob: async (id: string) => db.get(id),
  saveBlob: async (b: Blob, id: string) => { db.set(id, b); return id },
  removeBlob: async (id: string) => { db.delete(id) },
} }))
vi.mock('idb-keyval', () => ({ keys: async () => [...db.keys()] }))
vi.mock('../vision/image', () => ({ shrink: async (b: Blob) => b }))
import { lookKey } from './tryon'
import { deleteLook, pastedPicture, receiveLook, rivals, saveClip, saveStill, savedLooks, setWaiting, waitingLook } from './looks'

const pic = new Blob(['x'], { type: 'image/png' })
beforeEach(() => { db.clear(); vi.unstubAllGlobals() })

it('files a shared picture under the outfit that was sent, once', async () => {
  await setWaiting({ key: 'look:a', ids: ['g1', 'g2'], names: {}, at: Date.now() })
  expect(await receiveLook(pic)).toEqual(['g1', 'g2'])
  expect(db.get('look:a')).toBe(pic)
  expect(await receiveLook(pic)).toBeUndefined()
})
it('leaves a shared picture alone when nothing recent is waiting', async () => {
  await setWaiting({ key: 'look:a', ids: ['g1'], names: {}, at: Date.now() - 31 * 60_000 })
  expect(await receiveLook(pic)).toBeUndefined()
  expect(db.has('look:a')).toBe(false)
})
it('takes a clip only while one is waiting, and never lets a picture replace the still then', async () => {
  const clip = new Blob(['v'], { type: 'video/mp4' })
  await setWaiting({ key: 'look:a', ids: ['g1'], names: {}, at: Date.now() })
  expect(await receiveLook(clip)).toBeUndefined()
  await setWaiting({ key: 'look:a', ids: ['g1'], names: {}, at: Date.now(), clip: true })
  expect(await receiveLook(pic)).toBeUndefined()
  expect(await receiveLook(clip)).toEqual(['g1'])
  expect(db.get('look:a:turn')).toBe(clip)
  await expect(saveClip(pic, 'look:a')).rejects.toThrow('not a video')
})
it('keeps waiting when a picture is added to another outfit, and drops the old clip', async () => {
  await setWaiting({ key: 'look:a', ids: ['g1'], names: {}, at: Date.now() })
  db.set('look:b:turn', pic)
  await saveStill(pic, 'look:b', {})
  expect(db.has('look:b:turn')).toBe(false)
  expect((await waitingLook())?.key).toBe('look:a')
})
it('takes the picture from the clipboard and explains when there is only text', async () => {
  const item = (type: string) => ({ types: [type], getType: async () => pic })
  vi.stubGlobal('navigator', { clipboard: { read: async () => [item('text/plain'), item('image/png')] } })
  expect(await pastedPicture()).toBe(pic)
  vi.stubGlobal('navigator', { clipboard: { read: async () => [item('text/plain')] } })
  await expect(pastedPicture()).rejects.toThrow('No picture copied')
})
it('lists looks newest first, with older ones that were never indexed', async () => {
  const old = lookKey(['a', 'b'], ['img:p1', 'img:p2'], '1K', 1), fresh = lookKey(['a', 'c'], ['img:p1', 'img:p2'], '1K')
  db.set(old, pic); db.set(old + ':turn', pic); db.set('img:p1', pic)
  await saveStill(pic, fresh, { a: 'Tee', c: 'Jeans' })
  const all = await savedLooks()
  expect(all.map(l => l.key)).toEqual([fresh, old])
  expect(all[0]).toMatchObject({ ids: ['a', 'c'], names: { c: 'Jeans' }, people: 'img:p1,img:p2' })
})
it('deletes the still, the clip and the entry', async () => {
  const gone = lookKey(['a'], ['p'], '1K'), kept = lookKey(['b'], ['p'], '1K')
  await saveStill(pic, gone, {}); await saveStill(pic, kept, {})
  db.set(gone + ':turn', pic)
  await deleteLook(gone)
  expect((await savedLooks()).map(l => l.key)).toEqual([kept])
  expect([...db.keys()].some(k => k.startsWith(gone))).toBe(false)
})
it('compares only the same person with one piece swapped', () => {
  const look = (ids: string[], people = 'p') => ({ key: ids.join(), ids, people, names: {}, at: 0 })
  const all = [look(['a', 'b']), look(['a', 'c']), look(['a', 'c']), look(['a', 'd'], 'q'), look(['x', 'y']), look(['a', 'b', 'c'])]
  expect(rivals(all[0], all)).toEqual([{ look: all[1], mine: 'b', theirs: 'c' }])
})
