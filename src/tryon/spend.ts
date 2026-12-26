import type { Pose, Settings } from '../types'
import { GeminiError } from '../gemini/client'
import { store } from '../store/store'
import { TURNS, legKey, legsOf, photoKey } from './parts'

// What the app spends with Google by itself, in dollars. Every device counts its own spending. The sync brings
// the counts of the others, and the limit looks at all of them together.

export const PRICE = { photo: 0.0504, second: 0.07 }
/** Seconds per clip, by the number of photos in a turn */
export const SECONDS = { 2: 4, 4: 3 } as const
export const DEFAULT_LIMIT = 10
const LEDGER = 'tryon:spend', OTHERS = 'tryon:spend-others'
/** Month, such as 2026-12, to dollars */
export type Ledger = Record<string, number>

export const dollars = (usd: number) => `$${usd.toFixed(2)}`
export const limitOf = (s: Pick<Settings, 'monthlyLimit'>) => s.monthlyLimit ?? DEFAULT_LIMIT

/** Something only he can change: permission, credit, limit, key. Going on would fail again or cost what he did not agree to. */
export class Stop extends Error {}
export const stops = (e: unknown) => e instanceof Stop || (e instanceof GeminiError && [401, 402, 403, 429].includes(e.status ?? 0))

const month = (now: number) => { const d = new Date(now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
async function read<T>(key: string): Promise<Record<string, T>> {
  const b = await store.sure(key)
  return b ? JSON.parse(await b.text()) : {}
}
const write = (key: string, v: unknown) => store.saveBlob(new Blob([JSON.stringify(v)], { type: 'application/json' }), key)
/** What this device spent. Only this device ever writes it. */
export const ledger = (): Promise<Ledger> => read<number>(LEDGER)
/** What the other devices spent, by device, as of the last sync. */
export const otherLedgers = (): Promise<Record<string, Ledger>> => read<Ledger>(OTHERS)
export async function saveOtherLedgers(all: Record<string, Ledger>): Promise<void> {
  if (JSON.stringify(all) !== JSON.stringify(await otherLedgers())) await write(OTHERS, all)
}
/** Takes back what this device spent from Drive, when it no longer knows. */
export async function restoreLedger(mine: Ledger): Promise<void> { if (!Object.keys(await ledger()).length) await write(LEDGER, mine) }
async function book(at: number, usd: number): Promise<void> {
  const all = await ledger(), m = month(at)
  await write(LEDGER, { ...all, [m]: Math.max(0, (all[m] ?? 0) + usd) })
}

/** Spent this calendar month, on all synced devices. */
export async function spent(now = Date.now()): Promise<number> {
  const m = month(now)
  return [await ledger(), ...Object.values(await otherLedgers())].reduce((sum, l) => sum + (l[m] ?? 0), 0)
}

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
