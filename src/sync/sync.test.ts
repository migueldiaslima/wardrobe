import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Garment } from '../types'
import { merge } from './merge'

// A pretend Google Drive that every pretend device shares
interface F { id: string; name: string; createdTime: string; body: Blob }
let drive: F[] = [], n = 0, clock = Date.parse('2026-12-25T10:00:00Z'), calls: string[] = []
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status })

async function google(url: string, init: RequestInit = {}): Promise<Response> {
  const u = new URL(url), method = init.method ?? 'GET'
  calls.push(`${method} ${u.pathname}`)
  if ((init.headers as any).Authorization !== 'Bearer pass') return json({}, 401)
  const id = u.pathname.split('/files/')[1]
  if (method === 'DELETE') { drive = drive.filter(f => f.id !== id); return new Response(null, { status: 204 }) }
  if (id) return new Response(drive.find(f => f.id === id)!.body)
  if (method === 'GET') { expect(u.searchParams.get('spaces')).toBe('appDataFolder'); return json({ files: [...drive].reverse() }) }
  const raw = new Uint8Array(await (init.body as Blob).arrayBuffer()), t = new TextDecoder('latin1').decode(raw)
  const metaStart = t.indexOf('\r\n\r\n') + 4, metaEnd = t.indexOf('\r\n--wardrobe-part', metaStart)
  const start = t.indexOf('\r\n\r\n', metaEnd) + 4, end = t.lastIndexOf('\r\n--wardrobe-part--')
  const meta = JSON.parse(new TextDecoder().decode(raw.slice(metaStart, metaEnd)))
  expect(meta.parents).toEqual(['appDataFolder'])
  const f = { id: `f${++n}`, name: meta.name, createdTime: new Date(clock += 1000).toISOString(), body: new Blob([raw.slice(start, end)]) }
  drive.push(f)
  return json(f)
}

/** Fresh modules = a separate browser with its own storage. */
async function device() {
  vi.resetModules()
  const [{ store }, s, d, looks, spend] = await Promise.all([import('../store/store'), import('./sync'), import('./drive'), import('../tryon/looks'), import('../tryon/spend')])
  ;(globalThis as any).google = { accounts: { oauth2: {
    initTokenClient: (c: any) => ({ requestAccessToken: () => c.callback({ access_token: 'pass', expires_in: 3599 }) }), hasGrantedAllScopes: () => true, revoke: () => {} } } }
  await d.signIn()
  await store.garments(); await store.settings()
  return { store, ...s, looks, spend, names: () => store.snapshot().garments.map(g => g.name).sort() }
}
const g = (id: string, name = id, more: Partial<Garment> = {}): Garment => ({
  id, name, slot: 'top', kind: 't-shirt', color: '#111111', pattern: 'solid', formality: 2, occasions: ['work'], seasons: ['warm'], status: 'owned', createdAt: 1, ...more })
const pic = (s: string) => new Blob([s], { type: 'image/jpeg' })
/** Pieces saved before sync existed: no edit time. */
async function legacy(d: Awaited<ReturnType<typeof device>>, list: Garment[]) { await d.store.adopt(list, d.store.snapshot().settings, {}) }
const tick = () => new Promise(r => setTimeout(r, 3))

beforeEach(() => { drive = []; calls = []; vi.stubGlobal('fetch', google) })
afterEach(() => vi.unstubAllGlobals())

describe('cutouts', () => {
  const key = 'look:v2:img:me:a+b', legs = ['leg-front-back', 'leg-back-front'].map(s => `${key}:${s}`)
  const cut = (s: string) => ({ blob: new Blob([s], { type: 'image/webp' }), w: 8, h: 16 })
  async function made() {
    const pc = await device(), cutout = await import('../cutout')
    await pc.looks.keepStill(pic('front'), key, { a: 'Tee' })
    for (const k of legs) await pc.store.saveBlob(pic(k.slice(-5)), k)
    await cutout.adoptCut(key, 5, cut('him')); await cutout.adoptCut(`${key}:spin`, 10, cut('turning'))
    await pc.sync(); await pc.cuts.done
    return pc
  }
  it('are made once and taken over by the other device, turns too', async () => {
    await made()
    expect(drive.filter(f => f.name.startsWith('cut1_')).map(f => f.name.slice(-5))).toEqual(['_8x16', '_8x16'])
    const phone = await device(), theirs = await import('../cutout')
    await phone.sync(); await phone.cuts.done
    expect(await (await theirs.cutOf(key))!.blob.text()).toBe('him')
    const turn = await theirs.turnOf((await phone.looks.loadLook(key))!)
    expect([await turn!.blob.text(), turn!.w, turn!.h, turn!.blob.type]).toEqual(['turning', 8, 16, 'application/x-wardrobe-turn'])
    const before = drive.length
    await phone.sync(); await phone.cuts.done
    expect(drive).toHaveLength(before)
  })
  it('of a photo that was replaced are not used any more', async () => {
    const pc = await made(), { cutOf } = await import('../cutout'), cuts = () => drive.filter(f => f.name.startsWith('cut1_')).length
    // The same number of bytes as before
    await pc.looks.keepStill(pic('other'), key, { a: 'Tee' }); await tick()
    expect(await cutOf(key)).toBeUndefined()
    await pc.sync(); await pc.cuts.done
    expect([await cutOf(key), cuts()]).toEqual([undefined, 2])
  })
  it('that cannot be sent do not stop the sync', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('fetch', async (u: string, i: RequestInit) => (i?.body instanceof Blob && (await i.body.text()).includes('"cut1_') ? json({}, 500) : google(u, i)))
    await made()
    expect([drive.filter(f => f.name.startsWith('cut1_')).length, drive.some(f => f.name === 'state.json'), warn.mock.calls.length]).toEqual([0, true, 1])
    warn.mockRestore()
  })
  it('stay in Drive as long as their photo is in use', async () => {
    const { cutFile, stillUsed } = await import('./cuts'), a = 'a'.repeat(64), b = 'b'.repeat(64), f = (id: string, v = 1) => cutFile({ id: 'x', name: `cut${v}_${id}_8x16`, createdTime: '' })!
    expect([f('a'.repeat(32)), f(`${'a'.repeat(32)}-${'b'.repeat(32)}`), f('a'.repeat(32), 0)].map(c => stillUsed(c, new Set([a])))).toEqual([true, false, false])
    expect(stillUsed(f(`${'a'.repeat(32)}-${'b'.repeat(32)}`), new Set([a, b]))).toBe(true)
    expect(cutFile({ id: 'x', name: a, createdTime: '' })).toBeUndefined()
  })
})

describe('sync between two devices', () => {
  it('brings pieces, photos, photos of me, weights and looks to an empty device, but never the key', async () => {
    const phone = await device()
    await phone.store.saveBlob(pic('tee'), 'img:a'); await phone.store.saveBlob(pic('me'), 'img:me')
    await phone.store.saveGarments([g('a', 'Tee', { imageId: 'img:a' }), g('b', 'Shirt')])
    await phone.store.saveSettings({ ...phone.store.snapshot().settings, geminiKey: 'SECRET-KEY', allowPaid: true, personImageIds: ['img:me'], weights: { work: 4, casual: 3, evening: 0, sport: 0 } })
    await phone.looks.keepStill(pic('look'), 'look:v1:1K:img:me:a+b', { a: 'Tee' }); await phone.looks.saveClip(new Blob(['clip'], { type: 'video/mp4' }), 'look:v1:1K:img:me:a+b')
    await phone.sync()
    const pc = await device()
    const r = await pc.sync()
    expect(pc.names()).toEqual(['Shirt', 'Tee'])
    expect('settings' in r && r.settings).toMatchObject({ geminiKey: '', personImageIds: ['img:me'], weights: { work: 4 } })
    expect('settings' in r && r.settings.allowPaid).toBeFalsy()
    expect(await (await pc.store.blob('img:a'))!.text()).toBe('tee')
    expect(await (await pc.store.blob('img:me'))!.text()).toBe('me')
    expect(Object.keys(await pc.looks.readIndex())).toHaveLength(1)
    expect((await pc.store.blob('look:v1:1K:img:me:a+b:turn'))!.type).toBe('video/mp4')
    for (const f of drive) expect(await f.body.text()).not.toContain('SECRET-KEY')
  })

  it('brings all photos and frames of a turn, and what each photo of me shows', async () => {
    const phone = await device(), key = 'look:v2:img:me:a+b', part = (s: string) => `${key}:${s}`
    await phone.store.saveBlob(pic('me'), 'img:me'); await phone.store.saveGarments([g('a')])
    await phone.store.saveSettings({ ...phone.store.snapshot().settings, monthlyLimit: 7, personImageIds: ['img:me'], personRoles: { 'img:me': 'back' } })
    await phone.looks.keepStill(pic('front'), key, { a: 'Tee' })
    for (const s of ['back', 'leg-front-back', 'leg-back-front']) await phone.store.saveBlob(pic(s), part(s))
    await phone.sync()
    const pc = await device(), r = await pc.sync()
    expect('settings' in r && r.settings).toMatchObject({ personRoles: { 'img:me': 'back' } })
    expect('settings' in r && r.settings.monthlyLimit).toBeUndefined()
    for (const s of ['back', 'leg-front-back', 'leg-back-front']) expect(await (await pc.store.blob(part(s)))!.text()).toBe(s)
    expect(await pc.pending()).toBe(false)
    // One part made again on the other device, one removed
    await tick(); await pc.store.saveBlob(pic('better'), part('back')); await pc.store.removeBlob(part('leg-back-front'))
    await pc.sync()
    // The first device still remembers the old fingerprints
    await phone.sync()
    expect(await (await phone.store.blob(part('back')))!.text()).toBe('better')
    expect(await phone.store.blob(part('leg-back-front'))).toBeUndefined()
  })
  it('keeps a newer edit when the other device only read the details of an old copy', async () => {
    const phone = await device(); await phone.store.saveGarments([g('a', 'Tee')]); await phone.sync()
    const pc = await device(); await pc.sync()
    await tick(); await phone.store.saveGarments([g('a', 'Heavy tee', { formality: 3 })])
    await tick(); await pc.store.saveGarments([{ ...pc.store.snapshot().garments[0], details: 'boxy' }])
    await pc.sync(); await phone.sync(); await pc.sync()
    for (const d of [phone, pc]) expect(d.store.snapshot().garments[0]).toMatchObject({ name: 'Heavy tee', formality: 3, details: 'boxy' })
    expect(await phone.pending()).toBe(false)
  })
  it('asks nothing when two devices read the same old piece in different words', async () => {
    const a = await device(), b = await device()
    await legacy(a, [g('a')]); await legacy(b, [g('a')])
    await a.store.saveGarments([g('a', 'a', { details: 'boxy' })]); await b.store.saveGarments([g('a', 'a', { details: 'wide' })])
    await a.sync()
    expect('conflicts' in (await b.sync())).toBe(false)
    await a.sync()
    expect(a.store.snapshot().garments[0].details).toBe(b.store.snapshot().garments[0].details)
  })
  it('keeps a photo made while a sync is running, and takes it along next time', async () => {
    const phone = await device(), key = 'look:v2:img:me:a+b', other = 'look:v2:img:me:a+c'
    await phone.looks.keepStill(pic('front'), key, { a: 'Tee' }); await phone.sync()
    const pc = await device(); await pc.sync()
    await pc.store.saveBlob(pic('shirt photo'), 'img:s'); await tick(); await pc.store.saveGarments([g('s', 'Shirt', { imageId: 'img:s' })]); await pc.sync()
    // This device is already read when the photo of the shirt comes in. Right then two photos are saved here
    const shirt = drive.find(f => f.name !== 'state.json' && f.body.size === 'shirt photo'.length)!.id
    let hit = 0
    vi.stubGlobal('fetch', async (...a: Parameters<typeof google>) => {
      if (String(a[0]).includes(`/files/${shirt}`) && !hit++) { await phone.store.saveBlob(pic('back'), `${key}:back`); await phone.looks.keepStill(pic('new'), other, { c: 'Shirt' }) }
      return google(...a)
    })
    await phone.sync()
    expect(hit).toBe(1)
    expect(await (await phone.store.blob(`${key}:back`))!.text()).toBe('back')
    expect(Object.keys(await phone.looks.readIndex()).sort()).toEqual([key, other])
    expect(await phone.pending()).toBe(true)
    await phone.sync(); await pc.sync()
    expect(await (await pc.store.blob(`${key}:back`))!.text()).toBe('back')
    expect(await (await pc.store.blob(other))!.text()).toBe('new')
  })
  it('adds up what every device spent, and holds the limit against the total', async () => {
    const paying = (d: Awaited<ReturnType<typeof device>>) => ({ ...d.store.snapshot().settings, geminiKey: 'k', allowPaid: true })
    const phone = await device(); await phone.spend.pay(paying(phone), 0.66, async () => 1); await phone.sync()
    const pc = await device(); expect(await pc.spend.spent()).toBe(0)
    await pc.sync(); expect(await pc.spend.spent()).toBeCloseTo(0.66)
    expect(await pc.pending()).toBe(false)
    await expect(pc.spend.allow(paying(pc), 9.4)).rejects.toThrow('$9.34 is left')
    // Both spend before the next sync: nothing gets lost and nothing counts twice
    await tick(); await pc.spend.pay(paying(pc), 0.05, async () => 1); await phone.spend.pay(paying(phone), 0.1, async () => 1)
    await pc.sync(); await phone.sync(); await pc.sync(); await phone.sync()
    for (const d of [phone, pc]) { expect(await d.spend.spent()).toBeCloseTo(0.81); expect(await d.pending()).toBe(false) }
    expect(phone.names()).toEqual([])
    const before = drive.length; await phone.sync(); expect(drive).toHaveLength(before)
  })
  it('does not take spending back when an older version of the wardrobe returns', async () => {
    const phone = await device(); await phone.store.saveGarments([g('a')]); await phone.sync(); await tick()
    await phone.spend.pay({ ...phone.store.snapshot().settings, geminiKey: 'k', allowPaid: true }, 1, async () => 1)
    await phone.store.saveGarments([]); await phone.sync(); await tick()
    await phone.goBack((await phone.versions())[1])
    expect(phone.names()).toEqual(['a'])
    const pc = await device(); await pc.sync()
    expect(await phone.spend.spent()).toBe(1); expect(await pc.spend.spent()).toBe(1)
  })
  it('shares what he said about clothes, the newest answer per piece', async () => {
    const said = (yes: boolean | null, at: number, more = {}) => ({ yes, at, words: { 'colour:rust': 1 }, ...more })
    const phone = await device(); await phone.store.saveGarments([g('a')]); await phone.sync()
    const version = async () => JSON.parse(await drive.filter(f => f.name === 'state.json').at(-1)!.body.text()).version
    expect(await version()).toBe(3)
    await phone.store.saveTaste({ 'idea:x': said(true, 10), 'idea:y': said(false, 10, { why: 'colour' }) }); await phone.sync()
    expect(await version()).toBe(4)
    const pc = await device(); await pc.store.saveTaste({ 'idea:x': said(false, 5), 'look:v2:p:a': said(null, 7) }); await pc.sync(); await phone.sync()
    for (const d of [pc, phone]) {
      expect(await d.store.taste()).toEqual({ 'idea:x': said(true, 10), 'idea:y': said(false, 10, { why: 'colour' }), 'look:v2:p:a': said(null, 7) })
      expect(d.names()).toEqual(['a']); expect(await d.pending()).toBe(false)
    }
    // An older wardrobe comes back, his taste stays
    await tick(); await phone.store.saveGarments([]); await phone.sync(); await phone.goBack((await phone.versions()).at(-1)!)
    expect(Object.keys(await phone.store.taste())).toHaveLength(3)
  })
  it('keeps counting what a device spent before it was emptied', async () => {
    const phone = await device(); await phone.spend.pay({ ...phone.store.snapshot().settings, geminiKey: 'k', allowPaid: true }, 1, async () => 1); await phone.sync()
    const again = await device(); await again.sync()
    expect(await again.spend.spent()).toBe(1)
  })
  it('does nothing to Drive when nothing changed', async () => {
    const phone = await device(); await phone.store.saveGarments([g('a')]); await phone.sync()
    const before = drive.length; calls = []
    await phone.sync()
    expect(drive).toHaveLength(before)
    expect(calls.some(c => c.startsWith('POST'))).toBe(false)
    expect(await phone.pending()).toBe(false)
  })

  it('combines different edits, keeps the newest of the same piece, and carries deletions over', async () => {
    const phone = await device(); await phone.store.saveGarments([g('a'), g('b'), g('c')]); await phone.sync()
    const pc = await device(); await pc.sync(); await tick()
    await phone.store.saveGarments([g('a', 'a old edit'), g('b', 'b phone'), g('c')]); await tick()
    await pc.store.saveGarments([g('a', 'a new edit'), g('b'), g('d')])
    await pc.sync(); await phone.sync(); await pc.sync()
    expect(phone.names()).toEqual(['a new edit', 'b phone', 'd'])
    expect(pc.names()).toEqual(phone.names())
  })

  it('recovers when two devices write at the same moment', async () => {
    const phone = await device(); await phone.store.saveGarments([g('a')]); await phone.sync()
    const pc = await device(); await pc.sync(); await tick()
    await phone.store.saveGarments([g('a'), g('p')]); await pc.store.saveGarments([g('a'), g('q')])
    await Promise.all([phone.sync(), pc.sync()])
    await phone.sync(); await pc.sync(); await phone.sync()
    expect(phone.names()).toEqual(['a', 'p', 'q']); expect(pc.names()).toEqual(['a', 'p', 'q'])
  })

  it('asks when old versions differ, and follows the answer', async () => {
    const phone = await device(); await legacy(phone, [g('a', 'phone a'), g('x')]); await phone.sync()
    const pc = await device(); await legacy(pc, [g('a', 'pc a'), g('y')])
    const count = drive.length
    expect(await pc.sync()).toEqual({ conflicts: ['pc a'] })
    expect(drive).toHaveLength(count); expect(pc.names()).toEqual(['pc a', 'y'])
    await pc.sync('here'); await phone.sync()
    expect(phone.names()).toEqual(['pc a', 'x', 'y']); expect(pc.names()).toEqual(phone.names())
  })

  it('keeps an edit made while the sync was running', async () => {
    const phone = await device(); await phone.store.saveGarments([g('a')]); await phone.sync(); await tick()
    const pc0 = await device(); await pc0.sync(); await pc0.store.saveBlob(pic('z'), 'img:z')
    await pc0.store.saveGarments([g('a'), g('z', 'z', { imageId: 'img:z' })]); await pc0.sync(); await tick()
    // The edit lands while the new photo is still downloading
    const photo = drive.find(f => f.name !== 'state.json')!.id
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url.includes(photo)) await phone.store.saveGarments([g('a', 'edited'), g('new')])
      return google(url, init)
    })
    await phone.sync()
    expect(phone.names()).toEqual(['edited', 'new', 'z'])
    expect(await phone.pending()).toBe(true)
    await phone.sync(); const pc = await device(); await pc.sync()
    expect(pc.names()).toEqual(['edited', 'new', 'z'])
  })

  it('does not erase a photo for everyone when one device lost it', async () => {
    const phone = await device(); await phone.store.saveBlob(pic('tee'), 'img:a'); await phone.store.saveGarments([g('a', 'a', { imageId: 'img:a' })]); await phone.sync()
    await phone.store.removeBlob('img:a'); await phone.sync()
    expect(await (await phone.store.blob('img:a'))!.text()).toBe('tee')
  })

  describe('when a device cannot read its photos', () => {
    const look = 'look:v2:img:me:a+b', state = async () => JSON.parse(await drive.filter(f => f.name === 'state.json').at(-1)!.body.text()).entries
    /** Pieces from before sync existed, so without edit times, a photo of him and a look */
    async function full() {
      const d = await device()
      for (const k of ['a', 'b', 'me']) await d.store.saveBlob(pic(k), `img:${k}`)
      await legacy(d, [g('a', 'a', { imageId: 'img:a' }), g('b', 'b', { imageId: 'img:b' })])
      await d.store.saveSettings({ ...d.store.snapshot().settings, personImageIds: ['img:me'] })
      await d.looks.keepStill(pic('look'), look, { a: 'Tee' }); await d.sync(); await tick()
      return d
    }
    const forget = async (d: Awaited<ReturnType<typeof device>>) => { for (const k of ['img:a', 'img:b', 'img:me']) await d.store.removeBlob(k); await d.store.saveNote('sync:base', undefined) }

    it('keeps the photos in Drive, asks nothing and gets them back', async () => {
      const phone = await full(); await forget(phone); await phone.store.saveGarments([...phone.store.snapshot().garments, g('new')])
      expect(await phone.sync()).toMatchObject({ lost: 0 })
      expect((await state()).a.v.image).toMatch(/image\/jpeg$/)
      for (const k of ['a', 'b', 'me']) expect(await (await phone.store.blob(`img:${k}`))!.text()).toBe(k)
    })
    /** What the app did until 26 Dec 2026: it sent the pieces without their photos */
    async function harm() {
      const e = await state(); for (const k of ['a', 'b']) { delete e[k].v.image; e[k].at = Date.now() } e['set:people'].v.images = ['']
      drive.push({ id: `f${++n}`, name: 'state.json', createdTime: new Date(clock += 1000).toISOString(), body: new Blob([JSON.stringify({ version: 3, entries: e })]) })
    }
    it('finds photos that an older app dropped in the older versions', async () => {
      const phone = await full(); await harm(); await forget(phone)
      await phone.store.saveGarments([...phone.store.snapshot().garments, g('new')])
      expect(await phone.sync()).toMatchObject({ lost: 0 })
      for (const k of ['a', 'b', 'me']) expect(await (await phone.store.blob(`img:${k}`))!.text()).toBe(k)
      expect(phone.names()).toEqual(['a', 'b', 'new']); expect((await state()).b.v.image).toBeTruthy(); expect(await phone.pending()).toBe(false)
    })
    it('takes them from another device when Drive has none left', async () => {
      const phone = await full(), tablet = await device(); await tablet.sync(); await harm()
      drive = drive.filter(f => f.name === 'state.json').slice(-1); await forget(phone)
      expect(await phone.sync()).toMatchObject({ lost: 3 })
      vi.resetModules(); await tablet.sync(); expect(await phone.sync()).toMatchObject({ lost: 0 })
      for (const k of ['a', 'b', 'me']) expect(await (await phone.store.blob(`img:${k}`))!.text()).toBe(k)
    })
    it('sends nothing while the storage does not answer', async () => {
      const phone = await full(), before = drive.length, { StorageDown } = await import('../store/store')
      phone.store.sure = async () => { throw new StorageDown() }
      await phone.store.saveGarments([...phone.store.snapshot().garments, g('new')])
      await expect(phone.sync()).rejects.toThrow('cannot read its storage'); expect(drive).toHaveLength(before)
    })
    it('does not take a list of looks it cannot read for deleted looks', async () => {
      const phone = await full(), sure = phone.store.sure
      phone.store.sure = async id => (id === 'tryon:looks' ? undefined : sure(id)); phone.store.damaged = id => id === 'tryon:looks'
      await phone.store.saveGarments([...phone.store.snapshot().garments, g('new')]); await phone.sync()
      expect((await state())[look].v.names).toEqual({ a: 'Tee' })
    })
  })

  it('removes a deleted look everywhere', async () => {
    const k = 'look:v1:1K:img:me:a'
    const phone = await device(); await phone.store.saveGarments([g('a')]); await phone.looks.keepStill(pic('x'), k, {}); await phone.sync()
    const pc = await device(); await pc.sync(); expect(Object.keys(await pc.looks.readIndex())).toHaveLength(1)
    await pc.looks.deleteLook(k); await pc.sync(); await phone.sync()
    expect(Object.keys(await phone.looks.readIndex())).toHaveLength(0); expect(await phone.store.blob(k)).toBeUndefined()
  })

  it('goes back to an older version on every device', async () => {
    const phone = await device(); await phone.store.saveGarments([g('a'), g('b')]); await phone.sync(); await tick()
    await phone.store.saveGarments([]); await phone.sync(); expect(phone.names()).toEqual([])
    const v = await phone.versions(); await tick(); await phone.goBack(v[1])
    expect(phone.names()).toEqual(['a', 'b'])
    const pc = await device(); await pc.sync(); expect(pc.names()).toEqual(['a', 'b'])
  })

  it('never uploads the sample wardrobe, and leaves it on screen when Drive is empty', async () => {
    const phone = await device(); const { DEMO } = await import('../engine/demo'); await phone.store.saveGarments(DEMO)
    const r = await phone.sync()
    expect('garments' in r && r.garments).toBeFalsy()
    for (const f of drive) expect(await f.body.text()).not.toContain('demo-')
  })

  it('changes nothing here when Drive fails', async () => {
    const phone = await device(); await phone.store.saveGarments([g('a')])
    vi.stubGlobal('fetch', async () => { throw new TypeError('offline') })
    await expect(phone.sync()).rejects.toThrow('No connection'); expect(phone.names()).toEqual(['a'])
    vi.stubGlobal('fetch', async () => json({}, 401))
    await expect(phone.sync()).rejects.toThrow('Tap to sync')
  })

  it('deletes the copy in Drive on request and keeps the device as it is', async () => {
    const phone = await device(); await phone.store.saveGarments([g('a')]); await phone.sync(); await phone.erase()
    expect(drive).toEqual([]); expect(phone.names()).toEqual(['a'])
  })
})

it('keeps the newest five versions and one per day for two weeks', async () => {
  const { retained } = await import('./sync')
  const now = Date.parse('2026-12-25T12:00:00Z'), h = 3_600_000
  const f = (hours: number, i: number) => ({ id: `${i}`, name: 'state.json', createdTime: new Date(now - hours * h).toISOString() })
  const list = [1, 2, 3, 4, 5, 6, 7, 30, 31, 24 * 20].map(f)
  expect(retained(list, now).map(x => x.id)).toEqual(['0', '1', '2', '3', '4', '7'])
})

it('treats a missing entry as new, not as deleted', () => {
  expect(merge({ a: { v: 1, at: 5 } }, {}).merged).toEqual({ a: { v: 1, at: 5 } })
})
