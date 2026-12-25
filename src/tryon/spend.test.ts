import { beforeEach, expect, it, vi } from 'vitest'
import { GeminiError } from '../gemini/client'
import { DEFAULT_SETTINGS, exportBackup, wipe } from '../store/store'
import { PRICE, Stop, allow, lacking, pay, spent, stops } from './spend'
import { legKey, legsOf } from './parts'

const ok = { ...DEFAULT_SETTINGS, geminiKey: 'k', allowPaid: true }
beforeEach(wipe)

it('counts what Google accepted, per calendar month', async () => {
  await pay(ok, 0.05, async () => 1); await pay(ok, 0.28, async () => 1)
  expect(await spent()).toBeCloseTo(0.33)
  expect(await spent(Date.now() + 40 * 86_400_000)).toBe(0)
})
it('takes back what Google refused or never received, and keeps what broke off after it was accepted', async () => {
  const fail = (status?: number) => pay(ok, 1, async () => { throw new GeminiError('x', status) }).catch(() => undefined)
  await fail(400); await fail(402); await fail(503); await fail()
  expect(await spent()).toBe(0)
  await fail(200)
  expect(await spent()).toBe(1)
})
it('counts a call that broke off after a while, because Google may have done the work', async () => {
  vi.useFakeTimers()
  await pay(ok, 1, async () => { vi.advanceTimersByTime(10_000); throw new GeminiError('gone') }).catch(() => undefined)
  vi.useRealTimers()
  expect(await spent()).toBe(1)
})
it('books the amount before the call, so a closed app cannot hide it', async () => {
  let during = 0
  await pay(ok, 1, async () => { during = await spent() })
  expect(during).toBe(1)
})
it('stops hard at the limit, 10 dollars unless set', async () => {
  await pay(ok, 9.9, async () => 1)
  let called = false
  await expect(pay(ok, 0.28, async () => { called = true })).rejects.toThrow('$0.10 is left of your $10.00')
  expect(called).toBe(false)
  await expect(allow({ ...ok, monthlyLimit: 12 }, 0.28)).resolves.toBeUndefined()
  await expect(allow({ ...ok, monthlyLimit: 0 }, 0.05)).rejects.toBeInstanceOf(Stop)
})
it('never runs a paid call without permission or key', async () => {
  let called = false
  const job = async () => { called = true }
  await expect(pay({ ...ok, allowPaid: false }, 0.05, job)).rejects.toBeInstanceOf(Stop)
  await expect(pay({ ...ok, allowPaid: undefined }, 0, job)).rejects.toBeInstanceOf(Stop)
  await expect(pay({ ...ok, geminiKey: '' }, 0.05, job)).rejects.toBeInstanceOf(Stop)
  expect(called).toBe(false)
})
it('knows which failures end everything', () => {
  expect([402, 429, 401, 403].every(s => stops(new GeminiError('x', s)))).toBe(true)
  expect([stops(new GeminiError('x', 500)), stops(new GeminiError('x')), stops(new Error('x'))]).toEqual([false, false, false])
})
it('prices only what a turn still lacks', () => {
  const k = 'look:v2:p:a', leg = (n: 2 | 4) => legsOf(n).map(([a, b]) => legKey(k, a, b))
  expect(lacking(k, 2, new Set()).usd).toBeCloseTo(2 * PRICE.photo + 8 * PRICE.second)
  expect(lacking(k, 4, new Set()).usd).toBeCloseTo(4 * PRICE.photo + 12 * PRICE.second)
  expect(lacking(k, 2, new Set([k, `${k}:back`, leg(2)[0]])).usd).toBeCloseTo(4 * PRICE.second)
  expect(lacking(k, 2, new Set([k, `${k}:back`, leg(2)[0]]), new Set([leg(2)[1]]))).toMatchObject({ usd: 0, legs: [['back', 'front']] })
  expect(lacking(k, 2, new Set([k, `${k}:back`, ...leg(2)]))).toEqual({ photos: [], legs: [], usd: 0 })
})
it('stays on this device: no ledger in a backup', async () => {
  await pay(ok, 1, async () => 1)
  expect(await (await exportBackup([], ok)).text()).not.toContain('tryon:spend')
})
