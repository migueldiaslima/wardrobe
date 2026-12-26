import { execSync } from 'node:child_process'
import { expect, it } from 'vitest'
import { IDEAS } from './ideas'

it('has a picture in the repo for every piece, and none too many', () => {
  const kept = execSync('git ls-files public/ideas', { encoding: 'utf8' }).trim().split('\n').sort()
  expect(kept).toEqual(IDEAS.map(i => `public/ideas/${i.slug}.webp`).sort())
})
