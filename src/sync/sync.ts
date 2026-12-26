import type { Garment, PersonRole, Settings } from '../types'
import type { Answer, Answers } from '../agent/taste'
import { PEOPLE, WEIGHTS, isSample, onStoreChange, store, uid, type Stamps } from '../store/store'
import { changeIndex, indexIsWhole, readIndex, type LookIndex, type Names } from '../tryon/looks'
import { PARTS } from '../tryon/parts'
import { ledger, restoreLedger, saveOtherLedgers, type Ledger } from '../tryon/spend'
import { cutFile, shareCuts, stillUsed } from './cuts'
import { download, list, remove, upload, type RemoteFile } from './drive'
import { complete, equal, merge, text, type Entries, type Entry } from './merge'

// In Drive: every photo and clip once, named by its fingerprint, plus "state.json" files that say what belongs where.
// Each change adds a new state.json, so older versions stay available for a while.

const STATE = 'state.json'
/** "fingerprint|type" of a photo or clip */
type Ref = string
interface GarmentValue { g: Garment; image?: Ref }
interface PeopleValue { ids: string[]; images: Ref[]; roles?: Record<string, PersonRole> }
/** parts: suffix to photo, clip or frames. turn is where version 1 kept its clip */
interface LookValue { names: Names; made: number; still?: Ref; turn?: Ref; parts?: Record<string, Ref> }
/** Version 2 added parts, version 3 what each device spent, version 4 his taste. An older app stops and asks for a reload, so it cannot drop them. */
interface State { version: 1 | 2 | 3 | 4; entries: Entries }
/** One entry per device, written only by that device, so two devices can never overwrite each other's count */
const SPEND = 'spend:'
/** One entry per answer about a piece or an outfit. An answer knows when it was given, and the newest one counts */
const TASTE = 'taste:'
async function spendKey(): Promise<string> {
  let id = await store.note<string>('sync:device')
  if (!id) await store.saveNote('sync:device', id = uid())
  return SPEND + id
}

export type Side = 'here' | 'drive'
/** lost: photos that should be there, and that no device has sent so far */
export type Outcome = { garments?: Garment[]; settings: Settings; lost?: number } | { conflicts: string[] }

async function fingerprint(b: Blob): Promise<Ref> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))
  return Array.from(h, x => x.toString(16).padStart(2, '0')).join('') + '|' + b.type
}

// Reading every photo again for each sync is slow on a phone, so fingerprints are kept until the photo changes
type Print = { size: number; ref: Ref }
let prints: Map<string, Print> | undefined, dirty = false
// Looks made or deleted while a sync runs. That sync must leave them alone: the next one takes them along
const touched = new Set<string>()
let mine = false
const lookOf = (key: string) => key.replace(new RegExp(`:(?:${PARTS.join('|')})$`), '')
/** Writes of the sync itself. The store reports a change at once, so the flag only has to last that long. */
function own<T>(job: () => Promise<T>): Promise<T> { mine = true; try { return job() } finally { mine = false } }
onStoreChange(key => {
  if (prints?.delete(key)) dirty = true
  if (!mine && key.startsWith('look:')) touched.add(lookOf(key))
})
async function loadPrints() { prints ??= new Map(Object.entries((await store.note<Record<string, Print>>('sync:prints')) ?? {})) }
async function savePrints() { if (dirty && prints) { dirty = false; await store.saveNote('sync:prints', Object.fromEntries(prints)) } }
/** Undefined for a photo the browser lists but can no longer open. */
async function printOf(key: string, b: Blob): Promise<Ref | undefined> {
  const known = prints?.get(key)
  if (known?.size === b.size && known.ref.endsWith('|' + b.type)) return b.slice(0, 1).arrayBuffer().then(() => known.ref, () => undefined)
  const ref = await fingerprint(b).catch(() => undefined)
  if (!ref) return
  prints?.set(key, { size: b.size, ref }); dirty = true
  return ref
}

const nameOf = (r: Ref) => r.split('|')[0]

const partsOf = (v: LookValue): Record<string, Ref> => ({ ...(v.turn ? { turn: v.turn } : {}), ...v.parts })

/** Which photo or clip goes under which local key. */
function files(entries: Entries): [string, Ref][] {
  return Object.entries(entries).flatMap(([k, { v }]): [string, Ref | undefined][] => {
    if (!v) return []
    if (k === PEOPLE) return (v as PeopleValue).ids.map((id, i) => [id, (v as PeopleValue).images[i]])
    if (k.startsWith('look:')) return [[k, (v as LookValue).still], ...Object.entries(partsOf(v as LookValue)).map(([p, ref]): [string, Ref] => [`${k}:${p}`, ref])]
    return k === WEIGHTS || k.startsWith(SPEND) || k.startsWith(TASTE) ? [] : [[(v as GarmentValue).g.imageId!, (v as GarmentValue).image]]
  }).filter((x): x is [string, Ref] => !!x[0] && !!x[1])
}

/** Everything on this device, with edit times. `base` is what the last sync agreed on. */
async function local(base: Entries): Promise<Entries> {
  await loadPrints()
  touched.clear()
  const { garments, settings, stamps } = store.snapshot()
  const known = new Map(files(base))
  // A photo that is missing here keeps its known fingerprint, so one device cannot erase it for the others
  const ref = async (key?: string): Promise<Ref | undefined> => {
    if (!key) return
    const b = await store.sure(key)
    return (b && await printOf(key, b)) ?? known.get(key)
  }
  const at = (k: string) => stamps[k] ?? 0
  const out: Entries = {}
  for (const g of garments) if (!isSample(g.id)) out[g.id] = { v: JSON.parse(JSON.stringify({ g, image: await ref(g.imageId) })), at: at(g.id) }
  if (!store.damaged('garments')) for (const k of Object.keys(stamps)) if (!out[k] && !k.startsWith('set:')) out[k] = { v: null, at: stamps[k] }
  if (at(WEIGHTS)) out[WEIGHTS] = { v: settings.weights, at: at(WEIGHTS) }
  if (settings.personImageIds.length || at(PEOPLE)) {
    const images = await Promise.all(settings.personImageIds.map(async id => (await ref(id)) ?? ''))
    out[PEOPLE] = { v: JSON.parse(JSON.stringify({ ids: settings.personImageIds, images, roles: settings.personRoles })), at: at(PEOPLE) }
  }
  // Without a readable list nothing can be said about the looks here, so what the last sync agreed on stays
  const index = await readIndex(), whole = indexIsWhole()
  for (const [k, { names, at: made }] of whole ? Object.entries(index) : []) {
    const parts: Record<string, Ref> = {}
    for (const p of PARTS) {
      const key = `${k}:${p}`, b = await store.sure(key), r = b ? (await printOf(key, b)) ?? known.get(key) : store.damaged(key) ? known.get(key) : undefined
      if (r) parts[p] = r
    }
    // A clip alone is written the version 1 way, so looks from before do not count as changed
    const { turn, ...more } = parts
    const still = await ref(k)
    if (!still && !Object.keys(parts).length) continue
    const v = JSON.parse(JSON.stringify({ names, made, still, turn, parts: Object.keys(more).length ? more : undefined }))
    out[k] = { v, at: base[k] && text(base[k].v) === text(v) ? base[k].at : Date.now() }
  }
  for (const [k, a] of Object.entries(await store.taste())) out[TASTE + k] = { v: JSON.parse(JSON.stringify(a)), at: a.at }
  const mineSpent = await ledger(), me = await spendKey()
  if (Object.keys(mineSpent).length) out[me] = { v: mineSpent, at: base[me] && text(base[me].v) === text(mineSpent) ? base[me].at : Date.now() }
  for (const [k, e] of Object.entries(base)) if (k.startsWith(SPEND) && !out[k]) out[k] = e
  await savePrints()
  for (const [k, e] of Object.entries(base)) if (k.startsWith('look:') && !out[k]) out[k] = e.v && whole && !index[k] ? { v: null, at: Date.now() } : e
  return out
}

/** Runs a few jobs at a time. */
async function each<T>(items: T[], job: (x: T) => Promise<unknown>, lanes = 4): Promise<void> {
  const queue = [...items]
  await Promise.all(Array.from({ length: lanes }, async () => { for (let x; (x = queue.shift()) !== undefined;) await job(x) }))
}

async function readState(f: RemoteFile): Promise<Entries> {
  const s: State = JSON.parse(await (await download(f.id)).text())
  if (![1, 2, 3, 4].includes(s?.version) || typeof s.entries !== 'object') throw new Error('The copy in Drive comes from a newer version. Reload the app.')
  return s.entries
}

const states = (all: RemoteFile[]) => all.filter(f => f.name === STATE).sort((a, b) => (a.createdTime < b.createdTime ? 1 : -1))

/** The newest five versions, plus the last one of each of the past 14 days. */
export function retained(all: RemoteFile[], now = Date.now()): RemoteFile[] {
  const days = new Set<string>()
  return states(all).filter((f, i) => {
    const day = f.createdTime.slice(0, 10), first = !days.has(day)
    days.add(day)
    return i < 5 || (first && now - Date.parse(f.createdTime) < 14 * 86_400_000)
  })
}

/** Writes a merged result to this device. Photos come first, so a piece never points to nothing. */
async function apply(entries: Entries, there: Map<string, RemoteFile>): Promise<{ garments?: Garment[]; settings: Settings }> {
  await each(files(entries), async ([key, ref]) => {
    if (touched.has(lookOf(key))) return
    const have = await store.sure(key)
    if (have && (await printOf(key, have)) === ref) return
    const f = there.get(nameOf(ref))
    if (!f) return
    const got = new Blob([await download(f.id)], { type: ref.split('|')[1] })
    if (!touched.has(lookOf(key))) await own(() => store.saveBlob(got, key))
  })
  const { garments: before, settings, stamps } = store.snapshot()
  const next: Stamps = {}, garments: Garment[] = [], index: LookIndex = {}
  const out: Settings = { ...settings }, others: Record<string, Ledger> = {}, me = await spendKey(), said: Answers = {}
  for (const [k, { v, at }] of Object.entries(entries)) {
    if (k.startsWith('look:')) {
      if (touched.has(k)) continue
      if (v) index[k] = { names: (v as LookValue).names, at: (v as LookValue).made }
      if (!v) await own(() => store.removeBlob(k))
      const parts = v ? partsOf(v as LookValue) : {}
      for (const p of PARTS) if (!parts[p] && (await store.blob(`${k}:${p}`)) && !touched.has(k)) await own(() => store.removeBlob(`${k}:${p}`))
      continue
    }
    if (k.startsWith(SPEND)) { if (v && k !== me) others[k.slice(SPEND.length)] = v as Ledger; else if (v) await restoreLedger(v as Ledger); continue }
    if (k.startsWith(TASTE)) { if (v) said[k.slice(TASTE.length)] = v as Answer; continue }
    // Edited here while the sync was running: that edit stays and goes up next time
    const mine = stamps[k] ?? 0
    if (mine > at) {
      next[k] = mine
      const g = before.find(x => x.id === k)
      if (g) garments.push(g)
      continue
    }
    if (at) next[k] = at
    if (k === WEIGHTS) { if (v) out.weights = v as Settings['weights'] }
    else if (k === PEOPLE) { out.personImageIds = (v as PeopleValue | null)?.ids ?? []; out.personRoles = (v as PeopleValue | null)?.roles }
    else if (v) garments.push((v as GarmentValue).g)
  }
  // Added here while the sync was running
  for (const g of before) if (!isSample(g.id) && !entries[g.id]) { garments.push(g); if (stamps[g.id]) next[g.id] = stamps[g.id] }
  garments.sort((a, b) => a.createdAt - b.createdAt)
  // Nothing anywhere yet: leave the sample wardrobe on screen
  const list = garments.length || before.some(g => !isSample(g.id)) ? garments : undefined
  await store.adopt(list, out, next)
  await saveOtherLedgers(others)
  // Answers given while the sync was running stay
  const known = await store.taste(), taste: Answers = { ...said }
  for (const [k, a] of Object.entries(known)) if (!taste[k] || a.at > taste[k].at) taste[k] = a
  if (text(taste) !== text(known)) await store.saveTaste(taste)
  await savePrints()
  await changeIndex(now => ({ ...index, ...Object.fromEntries(Object.entries(now).filter(([k]) => touched.has(k))) }))
  return { garments: list, settings: out }
}

/** Entries that should have a photo and name no file for it. */
const lacking = (entries: Entries): string[] => Object.entries(entries).filter(([k, { v }]) => {
  if (!v || k === WEIGHTS || k.startsWith(SPEND) || k.startsWith(TASTE)) return false
  if (k === PEOPLE) return (v as PeopleValue).ids.some((_, i) => !(v as PeopleValue).images[i])
  return k.startsWith('look:') ? !(v as LookValue).still : !!(v as GarmentValue).g.imageId && !(v as GarmentValue).image
}).map(([k]) => k)

/** The entry with only those files that are still in Drive. */
function present({ v, at }: Entry, there: Set<string>): Entry {
  const ok = (r?: Ref) => (r && there.has(nameOf(r)) ? r : undefined), x = v as (GarmentValue & PeopleValue & LookValue) | null
  if (!x) return { v, at }
  return { at, v: { ...x, ...(x.image ? { image: ok(x.image) } : {}), ...(x.images ? { images: x.images.map(r => ok(r) ?? '') } : {}), ...(x.still ? { still: ok(x.still) } : {}), ...(x.turn ? { turn: ok(x.turn) } : {}),
    ...(x.parts ? { parts: Object.fromEntries(Object.entries(x.parts).filter(([, r]) => ok(r))) } : {}) } }
}

let sought = ''
/** A photo that got lost on the way is looked up in the older versions, newest first. Returns how many stay lost. */
async function mend(entries: Entries, all: RemoteFile[]): Promise<number> {
  let gone = lacking(entries)
  const old = states(all), what = [old[0]?.id, ...gone].join()
  if (!gone.length || what === sought) return gone.length
  const there = new Set(all.map(f => f.name))
  for (const f of old) {
    const then = await readState(f)
    for (const k of gone) if (then[k]) entries[k] = JSON.parse(JSON.stringify(complete(entries[k], present(then[k], there))))
    gone = lacking(entries)
    if (!gone.length) break
  }
  // Nothing new to find until another device sends something
  if (gone.length) sought = what
  return gone.length
}

let tidied = false

async function push(entries: Entries, all: RemoteFile[]): Promise<void> {
  const there = new Map(all.map(f => [f.name, f]))
  const missing = new Map(files(entries).filter(([, r]) => !there.has(nameOf(r))).map(([key, r]) => [r, key]))
  await each([...missing], async ([ref, key]) => {
    const b = await store.sure(key)
    if (b && (await fingerprint(b).catch(() => '')) === ref) await upload(nameOf(ref), b)
  })
  // The first answer raises the version, so a device that is not updated yet keeps syncing until then
  const state: State = { version: Object.keys(entries).some(k => k.startsWith(TASTE)) ? 4 : 3, entries }
  const made = await upload(STATE, new Blob([JSON.stringify(state)], { type: 'application/json' }))
  // Once per app start is enough
  if (!tidied) { tidied = true; await tidy([made, ...all]) }
}

/** Drops old versions, then photos no kept version uses. Young files stay: another device may be mid-upload. */
async function tidy(all: RemoteFile[]): Promise<void> {
  const keep = retained(all), kept = new Set(keep.map(f => f.id))
  const old = states(all).filter(f => !kept.has(f.id))
  if (!old.length) return
  const used = new Set<string>()
  for (const f of keep) files(await readState(f)).forEach(([, r]) => used.add(nameOf(r)))
  const inUse = (f: RemoteFile) => { const c = cutFile(f); return c ? stillUsed(c, used) : used.has(f.name) }
  const stale = all.filter(f => f.name !== STATE && !inUse(f) && Date.now() - Date.parse(f.createdTime) > 86_400_000)
  await each([...old, ...stale], f => remove(f.id))
}

/** Cutouts follow after a sync, one round at a time. A problem there never counts as a problem of the sync. */
export const cuts = { done: Promise.resolve() as Promise<unknown>, tell: (_left: number) => {} }
function follow(entries: Entries, all: RemoteFile[]) {
  const prints = new Map(files(entries).map(([key, ref]) => [key, nameOf(ref)]))
  cuts.tell(-1)
  cuts.done = cuts.done.then(() => shareCuts(prints, PARTS, all, n => cuts.tell(n))).catch(e => console.warn('Cutouts:', (e as Error).message)).then(() => cuts.tell(0))
}

/** One full round: read Drive, merge, update this device, then Drive. */
export async function sync(choice?: Side): Promise<Outcome> {
  const base = (await store.note<Entries>('sync:base')) ?? {}
  const all = await list()
  const there = new Map(all.map(f => [f.name, f]))
  const newest = states(all)[0]
  const remote = newest ? await readState(newest) : {}
  const here = await local(base)
  // An empty device has no opinion about photos of you
  if (here[PEOPLE] && !here[PEOPLE].at && remote[PEOPLE] && !(here[PEOPLE].v as PeopleValue).ids.length) delete here[PEOPLE]
  const { merged, conflicts } = merge(here, remote)
  if (conflicts.length) {
    if (!choice) return { conflicts: conflicts.map(k => (k === PEOPLE ? 'Photos of you' : (here[k].v as GarmentValue).g.name)) }
    for (const k of conflicts) merged[k] = { v: (choice === 'here' ? here : remote)[k].v, at: Date.now() }
  }
  const lost = await mend(merged, all)
  const result = await apply(merged, there)
  if (!newest || !equal(merged, remote)) await push(merged, all)
  await store.saveNote('sync:base', merged)
  follow(merged, all)
  return { ...result, lost }
}

/** Is there something here that the last sync did not include? */
export async function pending(): Promise<boolean> {
  const base = (await store.note<Entries>('sync:base')) ?? {}
  return !equal(await local(base), base)
}

export const versions = async (): Promise<RemoteFile[]> => retained(await list())

/** Makes an older version the current one, on every device. What it replaces stays in the list of versions. */
export async function goBack(f: RemoteFile): Promise<Outcome> {
  const old = await readState(f), now = Date.now()
  const all = await list()
  const newest = states(all)[0]
  const current = merge(await local((await store.note<Entries>('sync:base')) ?? {}), newest ? await readState(newest) : {}).merged
  const target: Entries = {}
  for (const k of new Set([...Object.keys(current), ...Object.keys(old)])) {
    const v = old[k]?.v ?? null
    if (k === WEIGHTS && !v) { target[k] = current[k]; continue }
    // Money that is spent stays spent, and what he said about clothes is not part of the wardrobe
    if (k.startsWith(SPEND) || k.startsWith(TASTE)) { target[k] = current[k] ?? old[k]; continue }
    target[k] = current[k] && text(current[k].v) === text(v) ? current[k] : { v, at: now }
  }
  const result = await apply(target, new Map(all.map(x => [x.name, x])))
  await push(target, all)
  await store.saveNote('sync:base', target)
  return result
}

/** Deletes the whole copy in Drive. This device keeps its wardrobe. */
export async function erase(): Promise<void> {
  await cuts.done
  await each(await list(), f => remove(f.id))
  await store.saveNote('sync:base', {})
}
