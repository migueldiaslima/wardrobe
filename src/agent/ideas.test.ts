import { expect, it } from 'vitest'
import { IDEAS } from './ideas'

// On the server only files that are really in the repo exist, so this stops a release without its pictures
it('has a picture for every piece, and none too many', () => {
  const kept = Object.keys(import.meta.glob('../../public/ideas/*.webp')).map(f => f.split('/').pop()!.replace('.webp', ''))
  expect(kept.sort()).toEqual(IDEAS.map(i => i.slug).sort())
})
