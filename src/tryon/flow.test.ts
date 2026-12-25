import { expect, it, vi } from 'vitest'
vi.mock('../turn', () => ({ clipToLeg: async (b: Blob) => b }))
import type { Garment, Settings } from '../types'
import { DEMO } from '../engine/demo'
import { DEFAULT_SETTINGS } from '../store/store'
import { flowSteps } from './flow'
import { lookKey } from './looks'

const g = (id: string, name: string, slot: Garment['slot']): Garment => ({ ...DEMO[0], id, name, slot, kind: '', imageId: `img:${id}` })
const on = [g('t', 'White tee', 'top'), g('p', 'Polo', 'mid'), g('j', 'Calças baggy', 'bottom')]
const me: Settings = { ...DEFAULT_SETTINGS, personImageIds: ['a', 'b', 'c', 'd'], personRoles: { a: 'front', b: 'turned', c: 'face', d: 'back' } }
const key = lookKey('a', ['t', 'p', 'j'])
const names = (s: { files: { name: string }[] }) => s.files.map(f => f.name)

it('lists one photo or one clip per step, with numbered files', () => {
  const s = flowSteps(on, me, new Set())
  expect(s.map(x => x.title)).toEqual(['Photo 1 of 2: front', 'Photo 2 of 2: back', 'Clip 1 of 2: front to back', 'Clip 2 of 2: back to front'])
  expect(names(s[0])).toEqual(['1-you-front.jpg', '2-you-turned.jpg', '3-you-face.jpg', '4-polo.jpg', '5-white-tee.jpg', '6-calcas-baggy.jpg'])
  expect(names(s[1])).toEqual(['1-front-look.jpg', '2-you-back.jpg', '3-polo.jpg', '4-white-tee.jpg', '5-calcas-baggy.jpg'])
  expect(names(s[2])).toEqual(['start-front.jpg', 'end-back.jpg']); expect(names(s[3])).toEqual(['start-back.jpg', 'end-front.jpg'])
  expect(s[2].files.map(f => f.key)).toEqual([key, `${key}:back`])
  expect(s[2].pick).toEqual(['Agent off', 'Video', 'Frames', 'Omni Flash 1.2', '4 s', '720p', '9:16', 'x1'])
  expect(s[2].makes).toContain('2 separate clips')
})
it('says what must come first, and what is done', () => {
  expect(flowSteps(on, me, new Set()).map(x => x.needs)).toEqual([undefined, 'Needs the front photo first.', 'Needs the front and back photo first.', 'Needs the back and front photo first.'])
  const s = flowSteps(on, me, new Set([key, `${key}:back`, `${key}:leg-front-back`]))
  expect(s.map(x => x.done)).toEqual([true, true, true, false]); expect(s.every(x => !x.needs)).toBe(true)
})
it('has 8 steps with 4 photos, and clips of 3 s', () => {
  const s = flowSteps(on, { ...me, turnPhotos: 4 }, new Set())
  expect(s.map(x => x.id)).toEqual(['front', 'left', 'back', 'right', 'leg-front-left', 'leg-left-back', 'leg-back-right', 'leg-right-front'])
  expect(s[4].pick).toContain('3 s')
})
it('adds the correction to the photo text only when asked', () => {
  const [s] = flowSteps(on, me, new Set())
  expect(s.text()).not.toContain('Important'); expect(s.text('two buttons')).toContain('two buttons.')
})
it('is empty without a front photo of him', () => expect(flowSteps(on, DEFAULT_SETTINGS, new Set())).toEqual([]))
