import { beforeEach, expect, it, vi } from 'vitest'

const db = new Map<string, Blob>()
vi.mock('../store/store', () => ({ store: {
  blob: async (id: string) => db.get(id),
  saveBlob: async (b: Blob, id: string) => { db.set(id, b); return id },
  removeBlob: async (id: string) => { db.delete(id) },
} }))
vi.mock('../vision/image', () => ({ shrink: async (b: Blob) => b }))
import { pastedPicture, receiveLook, saveStill, setWaiting, waitingLook } from './looks'

const pic = new Blob(['x'], { type: 'image/png' })
beforeEach(() => { db.clear(); vi.unstubAllGlobals() })

it('files a shared picture under the outfit that was sent, once', async () => {
  await setWaiting({ key: 'look:a', ids: ['g1', 'g2'], at: Date.now() })
  expect(await receiveLook(pic)).toEqual(['g1', 'g2'])
  expect(db.get('look:a')).toBe(pic)
  expect(await receiveLook(pic)).toBeUndefined()
})
it('leaves a shared picture alone when nothing recent is waiting', async () => {
  await setWaiting({ key: 'look:a', ids: ['g1'], at: Date.now() - 31 * 60_000 })
  expect(await receiveLook(pic)).toBeUndefined()
  expect(db.has('look:a')).toBe(false)
})
it('keeps waiting when a picture is added to another outfit, and drops the old clip', async () => {
  await setWaiting({ key: 'look:a', ids: ['g1'], at: Date.now() })
  db.set('look:b:turn', pic)
  await saveStill(pic, 'look:b')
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
