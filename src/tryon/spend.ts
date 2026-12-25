import type { Pose, Settings } from '../types'
import { GeminiError } from '../gemini/client'
import { store } from '../store/store'
import { TURNS, legKey, legsOf, photoKey } from './parts'

// What the app spends with Google by itself, in dollars, counted on this device only.

export const PRICE = { photo: 0.0504, second: 0.07 }
/** Seconds per clip, by the number of photos in a turn */
export const SECONDS = { 2: 4, 4: 3 } as const
export const DEFAULT_LIMIT = 10
const LEDGER = 'tryon:spend'

export const dollars = (usd: number) => `$${usd.toFixed(2)}`
export const limitOf = (s: Pick<Settings, 'monthlyLimit'>) => s.monthlyLimit ?? DEFAULT_LIMIT

/** Something only he can change: permission, credit, limit, key. Going on would fail again or cost what he did not agree to. */
export class Stop extends Error {}
export const stops = (e: unknown) => e instanceof Stop || (e instanceof GeminiError && [401, 402, 403, 429].includes(e.status ?? 0))

const month = (now: number) => { const d = new Date(now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
async function ledger(): Promise<Record<string, number>> {
  const b = await store.blob(LEDGER)
  return b ? JSON.parse(await b.text()) : {}
}
async function book(at: number, usd: number): Promise<void> {
  const all = await ledger(), m = month(at)
  await store.saveBlob(new Blob([JSON.stringify({ ...all, [m]: Math.max(0, (all[m] ?? 0) + usd) })], { type: 'application/json' }), LEDGER)
}

/** Spent this calendar month. */
export const spent = async (now = Date.now()): Promise<number> => (await ledger())[month(now)] ?? 0

/** Throws unless paid calls are allowed and this amount still fits in the month. */
export async function allow(s: Settings, usd: number, now = Date.now()): Promise<void> {
  if (!s.allowPaid) throw new Stop('Paid try-on is off. Turn it on in Settings, or make it by hand in Flow.')
  if (!s.geminiKey) throw new Stop('Paid try-on needs a Gemini API key. Add it in Settings.')
  const limit = limitOf(s), left = Math.max(0, limit - await spent(now))
  // Half a cent of slack for rounding
  if (usd > left + 0.005) throw new Stop(`This costs ${dollars(usd)} and ${dollars(left)} is left of your ${dollars(limit)} for this month. Raise the limit in Settings, or make it by hand in Flow.`)
}

/** A call that breaks off sooner than this never reached Google. */
const SENT = 3000

/**
 * The only way to a paid call. The amount is booked before the call and taken back when Google refuses it,
 * so a phone that closes the app halfway cannot hide what was spent.
 */
export async function pay<T>(s: Settings, usd: number, job: () => Promise<T>): Promise<T> {
  await allow(s, usd)
  const at = Date.now()
  await book(at, usd)
  try { return await job() } catch (e) {
    const status = e instanceof GeminiError ? e.status : undefined
    const refused = status ? status >= 300 : Date.now() - at < SENT
    if (refused) await book(at, -usd)
    throw e
  }
}

export interface Lacking { photos: Pose[]; legs: [Pose, Pose][]; usd: number }

/** What a full turn still needs. `has` knows every key already saved, `paid` clips already paid and not yet collected. */
export function lacking(key: string, n: 2 | 4, has: Set<string>, paid: Set<string> = new Set()): Lacking {
  // Without the front photo nothing else counts, because a new one removes the rest
  const start = !has.has(key)
  const photos = TURNS[n].filter(p => start || !has.has(photoKey(key, p)))
  const legs = legsOf(n).filter(([a, b]) => start || photos.includes(a) || photos.includes(b) || !has.has(legKey(key, a, b)))
  const clips = legs.filter(([a, b]) => start || photos.includes(a) || photos.includes(b) || !paid.has(legKey(key, a, b)))
  return { photos, legs, usd: photos.length * PRICE.photo + clips.length * SECONDS[n] * PRICE.second }
}
