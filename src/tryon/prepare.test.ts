import { describe, expect, it, vi } from 'vitest'
vi.mock('../turn', () => ({ clipToLeg: async (b: Blob) => b }))
import type { Garment, Outfit, Settings } from '../types'
import { DEMO } from '../engine/demo'
import { GeminiError } from '../gemini/client'
import { DEFAULT_SETTINGS } from '../store/store'
import { lookKey } from './looks'
import { FIRST, createPreparer, plan, type Deps, type Job } from './prepare'
import { PRICE, Stop } from './spend'

const me: Settings = { ...DEFAULT_SETTINGS, personImageIds: ['me'] }
const outfit = (i: number, more: Partial<Garment> = {}): Outfit => ({ quality: 1, items: [{ ...DEMO[0], id: `g${i}`, imageId: `img${i}`, ...more }] })
const key = (i: number) => lookKey('me', [`g${i}`])
const list = Array.from({ length: 25 }, (_, i) => outfit(i))
const short = (jobs: Job[]) => jobs.map(j => `${j.kind} ${j.pieces[0].id}`)

describe('order of work', () => {
  it('goes front photos of the first 20, their turns, then front photos of the rest', () => {
    const p = plan(list, me, new Set())
    expect(p).toMatchObject({ done: 0, total: 45, waiting: 0 })
    expect(short(p.todo)).toEqual([
      ...Array.from({ length: FIRST }, (_, i) => `front g${i}`), ...Array.from({ length: FIRST }, (_, i) => `turn g${i}`),
      ...[20, 21, 22, 23, 24].map(i => `front g${i}`)])
    expect(p.usd).toBeCloseTo(25 * PRICE.photo + 20 * (PRICE.photo + 8 * PRICE.second))
  })
  it('skips what exists, whatever kind of turn it is', () => {
    const legs = (i: number, l: string[]) => l.map(x => `${key(i)}:leg-${x}`)
    const has = new Set([key(0), key(1), ...legs(0, ['front-back', 'back-front']), ...legs(1, ['front-back']), key(24)])
    const p = plan(list, { ...me, turnPhotos: 4 }, has)
    expect(p.done).toBe(4)
    expect(short(p.todo)).not.toContain('turn g0'); expect(short(p.todo)).toContain('turn g1'); expect(short(p.todo)).not.toContain('front g24')
  })
  it('leaves out the same outfit twice and pieces without a photo', () => {
    expect(plan([outfit(1), outfit(1), outfit(2, { imageId: undefined })], me, new Set())).toMatchObject({ total: 2, waiting: 1 })
    expect(plan(list, DEFAULT_SETTINGS, new Set())).toMatchObject({ total: 0, todo: [] })
  })
})

describe('running', () => {
  function setup(work: (j: Job, onStep: (t: string) => void) => Promise<void>, more: Partial<Deps> = {}) {
    const has = new Set<string>(), log: string[] = [], lamp: boolean[] = []
    const deps: Deps = {
      todo: async () => plan(list.slice(0, 5), me, has).todo.filter(j => j.kind === 'front'),
      work: async (j, onStep) => { log.push(j.pieces[0].id); await work(j, onStep); has.add(j.key) },
      online: () => true, onScreen: async () => {}, awake: on => lamp.push(on), ...more,
    }
    return { p: createPreparer(deps), log, lamp, has }
  }
  it('makes everything, one at a time, and keeps the screen on meanwhile', async () => {
    let now = 0, most = 0
    const { p, log, lamp } = setup(async () => { most = Math.max(most, ++now); await new Promise(r => setTimeout(r, 1)); now-- })
    await p.start()
    expect(log).toEqual(['g0', 'g1', 'g2', 'g3', 'g4']); expect(most).toBe(1); expect(lamp).toEqual([true, false])
    expect(p.get()).toMatchObject({ running: false, message: 'Everything is ready.' })
  })
  it('pauses after the step it is on, and goes on later', async () => {
    const { p, log } = setup(async j => { if (j.pieces[0].id === 'g1') p.pause() })
    await p.start()
    expect(log).toEqual(['g0', 'g1']); expect(p.get()).toMatchObject({ running: false, pausing: false, message: 'Paused.' })
    await p.start()
    expect(log).toEqual(['g0', 'g1', 'g2', 'g3', 'g4'])
  })
  it('pauses inside a turn, before the next paid step', async () => {
    const steps: string[] = []
    const { p } = setup(async (_, onStep) => { onStep('Clip 1'); steps.push('1'); p.pause(); onStep('Clip 2'); steps.push('2') })
    await p.start()
    expect(steps).toEqual(['1']); expect(p.get().message).toBe('Paused.')
  })
  it('stops at once on the limit or used up credit', async () => {
    for (const e of [new Stop('Limit.'), new GeminiError('Credit.', 402)]) {
      const { p, log } = setup(async () => { throw e })
      await p.start()
      expect(log).toHaveLength(1); expect(p.get().message).toBe(`Stopped. ${e.message}`)
    }
  })
  it('skips a failure and stops after 3 in a row', async () => {
    const one = setup(async j => { if (j.pieces[0].id === 'g1') throw new Error('blocked') })
    await one.p.start()
    expect(one.log).toEqual(['g0', 'g1', 'g2', 'g3', 'g4']); expect(one.p.get().message).toContain('except 1')
    const all = setup(async () => { throw new Error('blocked') })
    await all.p.start()
    expect(all.log).toHaveLength(3); expect(all.p.get().message).toContain('3 failures in a row')
  })
  it('stops when offline, and does not count that as a failure of the look', async () => {
    let up = true
    const { p, log } = setup(async () => { up = false; throw new Error('lost') }, { online: () => up })
    await p.start()
    expect(log).toHaveLength(1); expect(p.get().message).toContain('no connection')
  })
})
