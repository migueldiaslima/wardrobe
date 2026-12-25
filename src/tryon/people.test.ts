import { expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../store/store'
import { people, shotsFor, spare, withPhoto } from './people'

const s = { ...DEFAULT_SETTINGS, personImageIds: ['p1', 'p2', 'p3', 'p4'] }
it('reads photos from before roles by their order', () => {
  expect(people(s)).toEqual({ front: 'p1', turned: 'p2', face: 'p3' })
  expect(spare(s)).toEqual(['p4'])
})
it('writes every place down with the first change, so nothing shifts', () => {
  const a = withPhoto(s, 'turned')
  expect(people(a)).toEqual({ front: 'p1', face: 'p3' })
  expect(a.personImageIds).toEqual(['p1', 'p3', 'p4'])
  const b = withPhoto(a, 'back', 'p4')
  expect(people(b)).toEqual({ front: 'p1', face: 'p3', back: 'p4' })
  expect(spare(b)).toEqual([])
  expect(people(withPhoto(b, 'front', 'new'))).toEqual({ front: 'new', face: 'p3', back: 'p4' })
})
it('sends the front photos with the front, and the matching one with the others', () => {
  const all = { ...s, personRoles: { p1: 'front', p2: 'face', p3: 'back', p4: 'left' } } as const
  expect(shotsFor('front', all)).toEqual([['front', 'p1'], ['face', 'p2']])
  expect(shotsFor('back', all)).toEqual([['back', 'p3']])
  expect(shotsFor('right', all)).toEqual([])
})
