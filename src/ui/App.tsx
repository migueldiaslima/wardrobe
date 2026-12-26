import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Garment, Settings, Slot } from '../types'
import { DEMO, DEMO_CANDIDATES } from '../engine/demo'
import { evaluatePurchase, rankOwned, differentText, everyOutfit, finished, scoreWardrobe, suggest, varied, OCCASIONS } from '../engine/engine'
import { takeShared } from '../store/share'
import { receiveLook, waitingLook } from '../tryon/looks'
import { preparer } from '../tryon/prepare'
import { DEFAULT_LIMIT } from '../tryon/spend'
import { DEFAULT_SETTINGS, exportBackup, importBackup, persistent, store, uid } from '../store/store'
import { intake } from '../vision/intake'
import { useDetails } from '../vision/useDetails'
import { calm, useSync, type Sync } from '../sync/useSync'
import { Compare, VERDICT } from './Compare'
import { GarmentForm } from './GarmentForm'
import { Outfits } from './Outfits'
import { PeoplePhotos } from './PeoplePhotos'
import { Prepare } from './Prepare'
import { SyncLine, SyncPanel } from './SyncPanel'
import { TryOn } from './TryOn'
import base from './style.css?inline'
import lookStyle from './look/look.css?inline'
import formStyle from './GarmentForm.css?inline'
import { Bar, OutfitCard, Pic, SureButton, cap } from './parts'

// This design has its own styles. The new one, which holds the shared parts, is switched off meanwhile, see main.tsx
document.head.append(Object.assign(document.createElement('style'), { textContent: base + lookStyle + formStyle }))

const PREVIEW = import.meta.env.VITE_PREVIEW === '1'
const NONE: Garment[] = []
const isSample = (g: Garment) => g.id.startsWith('demo-')
const RAILS: [Slot, string][] = [['top', 'Tops'], ['mid', 'Layers'], ['outer', 'Coats'], ['bottom', 'Bottoms'], ['shoes', 'Shoes']]
const TABS = ['Wardrobe', 'Outfits', 'Shop', 'Try on', 'Settings'] as const
type Tab = (typeof TABS)[number]
/** discard: closing the form drops the piece, used when a shop photo could not be read */
type Draft = { g: Garment; note?: string; isNew: boolean; discard?: boolean }

// Offline use and screenshots shared to the app
if (!PREVIEW && import.meta.env.PROD) navigator.serviceWorker?.register('./sw.js').catch(() => {})
// Asks the browser not to throw the wardrobe away when the phone runs low on space
navigator.storage?.persist?.().catch(() => {})

const blank = (status: Garment['status']): Garment => ({
  id: uid(), name: '', slot: 'top', kind: '', color: '#3b3d41', pattern: 'solid', formality: 3, fit: 'regular',
  occasions: ['work', 'casual'], seasons: ['warm', 'cold'], status, createdAt: Date.now(),
})

export function App() {
  const [garments, setGarments] = useState<Garment[]>()
  // Photo reading takes a while, so writes go through a ref to keep edits made meanwhile
  const latest = useRef<Garment[]>([])
  const [queue, setQueue] = useState<string[]>([])
  const [review, setReview] = useState<{ total: number; notes: Record<string, string> }>()
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [tab, setTab] = useState<Tab>('Wardrobe')
  const [draft, setDraft] = useState<Draft>()
  const [picked, setPicked] = useState<string>('demo-c1')
  const [wear, setWear] = useState<string[]>([])
  const [busy, setBusy] = useState('')
  const [shopping, setShopping] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([store.garments(), store.settings(), store.review()]).then(([g, s, q]) => {
      setSettings(s); setQueue(q); show(g ?? [...DEMO, ...DEMO_CANDIDATES])
    })
  }, [])

  const show = (next: Garment[]) => { latest.current = next; setGarments(next) }
  const save = (next: Garment[]) => { show(next); store.saveGarments(next) }
  const sync = useSync(!!garments, (g, s) => { setSettings(s); if (g) show(g) })
  const reading = useDetails(garments ?? NONE, settings.geminiKey, !PREVIEW && !!garments && !busy && !sync.busy && (!sync.on || sync.synced),
    (id, details) => save(latest.current.map(g => (g.id === id ? { ...g, details } : g))))
  const preparing = useSyncExternalStore(preparer.subscribe, () => preparer.get().running)
  calm.on = reading.busy || preparing
  const saveQueue = (next: string[]) => { setQueue(next); store.saveReview(next) }
  const saveSettings = (s: Settings) => { setSettings(s); store.saveSettings(s) }
  const all = garments ?? []
  const owned = useMemo(() => all.filter(g => g.status === 'owned'), [garments])
  const candidates = useMemo(() => all.filter(g => g.status === 'candidate'), [garments])
  const isDemo = all.some(isSample)
  // Only needed on that screen, and not free with many pieces
  const ahead = useMemo(() => (tab === 'Outfits' ? everyOutfit(owned, settings.weights) : []), [tab === 'Outfits', owned, settings.weights])
  const queueRef = useRef(queue)
  queueRef.current = queue
  const waiting = queue.filter(id => all.some(g => g.id === id))
  const current = review && all.find(g => g.id === waiting[0])

  const tryLook = (ids: string[]) => { setWear(ids); setTab('Try on'); scrollTo(0, 0) }
  // A shared picture that could be either the try-on result or a piece in a shop
  const [asking, setAsking] = useState<File>()
  const shopPiece = (file: File) => { setAsking(undefined); setTab('Shop'); addPhotos([file], 'candidate') }
  async function lookResult(file: File) {
    setAsking(undefined)
    try {
      const ids = await receiveLook(file)
      if (ids) tryLook(ids); else shopPiece(file)
    } catch (e) { setError((e as Error).message) }
  }
  async function shared(file: File) {
    const waiting = await waitingLook().catch(() => undefined)
    const clip = file.type.startsWith('video/')
    if (!waiting || !!waiting.clip !== clip) {
      if (clip) setError('No outfit is waiting for a clip. Add it in the Try on tab.')
      else shopPiece(file)
    } else if (clip) await lookResult(file)
    else setAsking(file)
  }
  const loaded = !!garments
  useEffect(() => {
    if (loaded) takeShared().then(s => {
      if (!s) return
      if ('photo' in s) shared(s.photo)
      else { setTab('Shop'); setError(s.problem) }
    })
  }, [loaded])

  async function addPhotos(files: ArrayLike<File> | null, status: Garment['status']) {
    if (!files?.length) return
    setError('')
    const list = Array.from(files)
    if (status === 'candidate') setShopping(true)
    const added: Garment[] = []
    const notes: Record<string, string> = {}
    let failed = ''
    for (let i = 0; i < list.length; i++) {
      setBusy(`Reading photo ${i + 1} of ${list.length}`)
      try {
        const { photo, tags, failure } = await intake(list[i], settings.geminiKey, status === 'candidate' ? 'shop' : 'wardrobe')
        const g: Garment = { ...blank(status), imageId: await store.saveBlob(photo), createdAt: Date.now() + i }
        if (tags) {
          const { cropBox: _, issue: __, instruction, ...read } = tags
          Object.assign(g, read)
          if (instruction) notes[g.id] = `${instruction} Or correct the details here.`
        } else {
          failed = navigator.onLine ? failure?.message ?? 'The photo was not read.' : 'No signal, so the photo was not read. The verdict still works.'
          notes[g.id] = `${failed} Describe this one yourself.`
          g.name = `Piece ${latest.current.length + 1}`; g.kind = 'garment'
        }
        added.push(g)
        // The first photo of your own clothes replaces the sample wardrobe
        save([...(status === 'owned' ? latest.current.filter(x => !isSample(x)) : latest.current), g])
      } catch (e) { failed = (e as Error).message }
    }
    setBusy('')
    setShopping(false)
    if (!added.length) return setError(failed)
    if (status === 'owned') {
      const ids = [...queueRef.current, ...added.map(g => g.id)]
      saveQueue(ids)
      setReview({ total: ids.length, notes })
    } else {
      // In the shop the verdict comes first. Only an unreadable photo needs the form.
      const last = added[added.length - 1]
      setPicked(last.id)
      if (notes[last.id]) setDraft({ g: last, note: notes[last.id], isNew: false, discard: true })
    }
  }

  if (!garments) return null
  const remove = (g: Garment) => { save(latest.current.filter(x => x.id !== g.id)); if (g.imageId) store.removeBlob(g.imageId); setDraft(undefined) }
  const reviewed = (id: string) => {
    const rest = waiting.filter(x => x !== id)
    saveQueue(rest)
    if (!rest.length) setReview(undefined)
  }

  return (
    <>
      <main>
        {PREVIEW && <p className="note strip">Preview with a sample wardrobe. Photo reading and try-on run only in the hosted app.</p>}
        {!PREVIEW && isDemo && <p className="note strip">Sample wardrobe. Your first piece replaces it.</p>}
        {!persistent && !PREVIEW && <p className="note strip">This browser blocks storage. Nothing will be kept after you close it.</p>}
        {asking && <div className="panel ask">
          <h2>What is this picture?</h2>
          <div className="row"><button className="main grow" onClick={() => lookResult(asking)}>Try-on picture</button><button className="grow" onClick={() => shopPiece(asking)}>Shop piece</button></div>
        </div>}
        <SyncLine sync={sync} />
        {busy && <p className="note strip" role="status">{busy}</p>}
        {!busy && reading.busy && <p className="syncline">Reading details, {reading.left} left</p>}
        {error && <p className="note strip bad" role="alert">{error}</p>}
        {tab === 'Wardrobe' && waiting.length > 0 && !busy && <button className="main waiting" onClick={() => setReview({ total: waiting.length, notes: {} })}>
          Check {waiting.length} new {waiting.length === 1 ? 'piece' : 'pieces'}</button>}
        {tab === 'Wardrobe' && <Wardrobe owned={owned} settings={settings} onPhotos={f => addPhotos(f, 'owned')} onOpen={g => setDraft({ g, isNew: false })} onNew={() => setDraft({ g: blank('owned'), isNew: true })} />}
        {tab === 'Outfits' && <>
          <Outfits owned={owned} settings={settings} onTry={tryLook} />
          {!PREVIEW && !isDemo && <Prepare garments={all} outfits={ahead} settings={settings} />}
        </>}
        {tab === 'Shop' && <Shop owned={owned} reading={shopping} candidates={candidates} settings={settings} picked={picked} setPicked={setPicked}
          onPhotos={f => addPhotos(f, 'candidate')} onNew={() => setDraft({ g: blank('candidate'), isNew: true })}
          onEdit={g => setDraft({ g, isNew: false })}
          onPrice={(g, price) => save(latest.current.map(x => (x.id === g.id ? { ...x, price } : x)))}
          onBought={g => save(all.map(x => (x.id === g.id ? { ...x, status: 'owned' } : x)))} onDrop={remove}
          onTry={tryLook} />}
        {tab === 'Try on' && <TryOn garments={all} settings={settings} wear={wear} setWear={setWear} goSettings={() => setTab('Settings')} />}
        {tab === 'Settings' && <SettingsView sync={sync} settings={settings} save={saveSettings} garments={all}
          restored={r => { show(r.garments); setSettings(r.settings) }} clearAll={() => save([])} />}
      </main>
      <nav>{TABS.map(t => <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => { setTab(t); setError(''); scrollTo(0, 0) }}>{t}</button>)}</nav>
      {draft && <GarmentForm key={draft.g.id} value={draft.g} note={draft.note} closeLabel={draft.discard ? 'Discard' : undefined}
        onClose={() => (draft.discard ? remove(draft.g) : setDraft(undefined))}
        onSave={g => {
          const base = draft.isNew && g.status === 'owned' && !PREVIEW ? all.filter(x => !isSample(x)) : all
          save(base.some(x => x.id === g.id) ? base.map(x => (x.id === g.id ? { ...g, details: g.details ?? x.details } : x)) : [...base, g])
          if (g.status === 'candidate') setPicked(g.id)
          setDraft(undefined)
        }}
        onDelete={draft.isNew ? undefined : () => remove(draft.g)} />}
      {current && !draft && <GarmentForm key={current.id} value={current}
        title={review.total > 1 ? `New piece ${review.total - waiting.length + 1} of ${review.total}` : 'New piece'}
        note={review.notes[current.id] ?? 'Filled in from the photo. Correct anything that is off.'}
        saveLabel="Looks right" closeLabel="Later" onClose={() => setReview(undefined)}
        onSave={g => { save(latest.current.map(x => (x.id === g.id ? { ...g, details: g.details ?? x.details } : x))); reviewed(g.id) }}
        onDelete={() => { remove(current); reviewed(current.id) }} />}
    </>
  )
}

function PhotoButton({ children, onPhotos, multiple, main }: { children: string; onPhotos: (f: FileList | null) => void; multiple?: boolean; main?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  return <>
    <button data-own className={main ? 'main' : ''} onClick={() => ref.current?.click()}>{children}</button>
    <input ref={ref} hidden type="file" accept="image/*" multiple={multiple} onChange={e => { onPhotos(e.target.files); e.target.value = '' }} />
  </>
}

function Wardrobe({ owned, settings, onPhotos, onOpen, onNew }: {
  owned: Garment[]; settings: Settings; onPhotos: (f: FileList | null) => void; onOpen: (g: Garment) => void; onNew: () => void
}) {
  const score = useMemo(() => scoreWardrobe(owned, settings.weights), [owned, settings.weights])
  const idle = useMemo(() => rankOwned(owned, settings.weights).filter(r => r.value < 0.5).slice(0, 3), [owned, settings.weights])
  return <>
    <header>
      <h1>{owned.length} {owned.length === 1 ? 'piece' : 'pieces'}, {Math.round(score.different)} clearly different {Math.round(score.different) === 1 ? 'outfit' : 'outfits'}</h1>
      <p className="fine">{score.outfitCount} {score.outfitCount === 1 ? 'combination' : 'combinations'} in total. Heavy coats are not counted.</p>
      <div className="row"><PhotoButton main multiple onPhotos={onPhotos}>Add photos</PhotoButton><button onClick={onNew}>Describe one</button></div>
    </header>
    {RAILS.map(([slot, label]) => {
      const list = owned.filter(g => g.slot === slot)
      return <section key={slot} className={`rail ${slot === 'shoes' ? 'shelf' : ''}`}>
        <h2>{label} <small>{list.length}</small></h2>
        <div className="scroller">{list.length ? list.map(g =>
          <button key={g.id} className="hang" onClick={() => onOpen(g)}><Pic g={g} /><span>{g.name}</span></button>)
          : <p className="empty">Nothing here yet.</p>}</div>
      </section>
    })}
    <section className="panel">
      <h2>Coverage <b>{Math.round(score.total)} / 100</b></h2>
      <p>How close you are to two weeks of outfits without a repeat, for the way you spend your week.</p>
      {score.contexts.map(c => <div className="cov" key={c.occasion + c.season}>
        <span>{cap(c.occasion)}, {c.season}</span><Bar value={c.coverage} label={`${c.occasion} ${c.season}`} /><span>{Math.round(c.coverage * 100)}</span></div>)}
    </section>
    {score.total > 0 && idle.length > 0 && <section className="panel"><h2>Adds almost nothing</h2>
      <p>Remove any one of these and your coverage stays the same.</p>
      <div className="scroller">{idle.map(({ garment: g }) => <button key={g.id} className="hang" onClick={() => onOpen(g)}><Pic g={g} /><span>{g.name}</span></button>)}</div>
    </section>}
  </>
}

function Shop({ owned, reading, candidates, settings, picked, setPicked, onPhotos, onNew, onEdit, onPrice, onBought, onDrop, onTry }: {
  owned: Garment[]; reading: boolean; candidates: Garment[]; settings: Settings; picked: string; setPicked: (id: string) => void
  onPhotos: (f: FileList | null) => void; onNew: () => void; onEdit: (g: Garment) => void; onPrice: (g: Garment, price?: number) => void; onBought: (g: Garment) => void; onDrop: (g: Garment) => void; onTry: (ids: string[]) => void
}) {
  const c = candidates.find(g => g.id === picked) ?? candidates[0]
  const r = useMemo(() => (c ? evaluatePurchase(owned, c, settings.weights) : undefined), [c, owned, settings.weights])
  const shown = useMemo(() => varied(r?.newOutfits ?? [], 12).map(o => finished(o, owned)), [r, owned])
  // Ids being compared, or undefined for the single verdict
  const [versus, setVersus] = useState<string[]>()
  const compared = useMemo(() => candidates.filter(g => versus?.includes(g.id)), [candidates, versus])
  const tap = (id: string) => versus
    ? setVersus(versus.includes(id) ? versus.filter(x => x !== id) : [...versus, id].slice(-3))
    : setPicked(id)
  const compare = () => setVersus(versus ? undefined : [c, ...[...candidates].reverse().filter(g => g !== c)].slice(0, 3).map(g => g!.id))
  const next = useMemo(() => suggest(owned, settings.weights), [owned, settings.weights])
  return <>
    <header>
      <h1>Should I buy it?</h1>
      <div className="row"><PhotoButton main onPhotos={onPhotos}>Photo or screenshot</PhotoButton><button onClick={onNew}>Describe it</button></div>
    </header>
    {candidates.length > 1 && <div className="scroller tabs">{candidates.map(g =>
      <button key={g.id} className="hang small" aria-pressed={versus ? versus.includes(g.id) : g.id === c?.id} onClick={() => tap(g.id)}><Pic g={g} /><span>{g.name}</span></button>)}</div>}
    {candidates.length > 1 && <button className="versus" onClick={compare}>{versus ? 'Back to one' : 'Compare'}</button>}
    {versus && !reading && <Compare owned={owned} pieces={compared} weights={settings.weights} onPrice={onPrice}
      onOpen={id => { setPicked(id); setVersus(undefined); scrollTo(0, 0) }} />}
    {/* The last verdict would read as the answer for the new photo */}
    {!versus && !reading && r && c && <section className={`report ${r.verdict}`}>
      <div className="verdict"><div className="hang big"><Pic g={c} /></div>
        <div className="grow"><h2>{VERDICT[r.verdict]}</h2>
          <p>{r.reasons.join(' ')}</p></div></div>
      <dl>
        {r.need ? <><div><dt>Winter outfits</dt><dd>{r.need.suits} of {r.need.total}</dd></div>
          <div><dt>No heavy coat yet</dt><dd>{r.need.fresh}</dd></div></>
        : <><div><dt>Different outfits</dt><dd>+{Math.round(r.different)} <small>{r.newOutfits.length} {r.newOutfits.length === 1 ? 'combination' : 'combinations'}</small></dd></div>
          <div><dt>Coverage</dt><dd>{Math.round(r.before.total)} to {Math.round(r.after.total)}</dd></div></>}
        <div><dt>Per outfit</dt><dd>{r.costPerOutfit ? r.costPerOutfit.toFixed(2) : 'No price'}</dd></div>
      </dl>
      <div className="cov wide"><span>{r.need ? 'Winter outfits it newly covers' : 'Against your best possible purchase'}</span><Bar value={r.efficiency} label="Efficiency" /><span>{Math.round(Math.min(1, r.efficiency) * 100)}%</span></div>
      {r.newOutfits.length > 0 && <><h3>{r.need ? 'Outfits it goes over' : 'Outfits it creates'}</h3>
        <div className="scroller">{shown.map(o => <OutfitCard key={o.items.map(g => g.id).join()} o={o} mark={c.id} />)}</div></>}
      <div className="row">
        <button className="main" onClick={() => onTry(shown[0]?.items.map(g => g.id) ?? [c.id])}>Try it on</button>
        <button onClick={() => onBought(c)}>I bought it</button><button onClick={() => onEdit(c)}>Edit</button><SureButton key={c.id} onSure={() => onDrop(c)}>Remove</SureButton>
      </div>
    </section>}
    {!next.length && !r && <p className="note">Add a few tops, bottoms and shoes in Wardrobe first. Then this page tells you what is worth buying.</p>}
    {next.length > 0 && <section className="panel"><h2>What to look for</h2>
      <p>The purchases that would add the most to what you own today.</p>
      <ol className="next">{next.map(s => <li key={s.label}><span className="hang small"><Pic g={s.candidate} /></span>
        <div className="grow"><b>{cap(s.label)}</b>{s.need
          ? <><Bar value={s.need.fresh / s.need.total} label={s.label} /><small>For warmth: newly covers {s.need.fresh} of your {s.need.total} winter outfits</small></>
          : <><Bar value={s.gain / next[0].gain} label={s.label} /><small>+{s.gain.toFixed(1)} points, {differentText(s.different)}, mostly {s.helps}</small></>}</div></li>)}</ol>
    </section>}
  </>
}

function SettingsView({ sync, settings, save, garments, restored, clearAll }: {
  sync: Sync; settings: Settings; save: (s: Settings) => void; garments: Garment[]; restored: (r: { garments: Garment[]; settings: Settings }) => void; clearAll: () => void
}) {
  const [msg, setMsg] = useState('')
  const file = useRef<HTMLInputElement>(null)
  async function backup() {
    const url = URL.createObjectURL(await exportBackup(garments, settings))
    Object.assign(document.createElement('a'), { href: url, download: 'wardrobe-backup.json' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  return <>
    <header><h1>Settings</h1></header>
    <section className="panel"><h2>New design</h2><div className="row"><a className="link" data-own href="./">Open the new design</a></div></section>
    {!PREVIEW && <>
    <SyncPanel sync={sync} />
    <section className="panel"><h2>Backup</h2><p>One file with every piece and photo. Clearing browser data deletes the wardrobe, so keep a copy.</p>
      <div className="row" data-own><button className="main" onClick={backup}>Save backup</button><button onClick={() => file.current?.click()}>Restore</button>
        <SureButton sure={sync.on ? 'Tap again to empty it on all devices' : 'Tap again to empty it'} onSure={() => { clearAll(); setMsg('Wardrobe emptied.') }}>Empty wardrobe</SureButton></div>
      <input ref={file} hidden type="file" accept="application/json,.json" onChange={async e => {
        const f = e.target.files?.[0]; e.target.value = ''
        if (f) try { restored(await importBackup(f, settings.geminiKey)); setMsg('Backup restored.') } catch (err) { setMsg((err as Error).message) }
      }} />
      {msg && <p role="status">{msg}</p>}
    </section>
    <section className="panel"><h2>Photos of you</h2><PeoplePhotos settings={settings} save={save} /></section>
    <section className="panel"><h2>Gemini API key</h2><p>Reads your clothes photos. A key from a project without billing is free and cannot be charged. It stays in this browser and is left out of backups.</p>
      <label>Key<input id="api-key" type="password" autoComplete="off" value={settings.geminiKey} onChange={e => save({ ...settings, geminiKey: e.target.value.trim() })} /></label>
      <label className="check"><input id="allow-paid" type="checkbox" checked={!!settings.allowPaid} onChange={e => save({ ...settings, allowPaid: e.target.checked })} />Paid try-on: the app makes looks with this key</label>
      <p className="fine">A photo costs about $0.05, a turn about ${settings.turnPhotos === 4 ? '1.04' : '0.66'}. Google AI Pro includes $10 of credit a month for a key with billing. Off = nothing here can cost money.</p>
      {settings.allowPaid && !settings.geminiKey && <p className="note">Needs a key above, from a project with billing.</p>}
      {settings.allowPaid && <label>Limit per month, in dollars<input id="monthly-limit" type="number" inputMode="decimal" min="0" step="1" value={settings.monthlyLimit ?? DEFAULT_LIMIT}
        onChange={e => save({ ...settings, monthlyLimit: Math.max(0, +e.target.value || 0) })} /></label>}
      <label>Photos per turn<select id="turn-photos" value={settings.turnPhotos ?? 2} onChange={e => save({ ...settings, turnPhotos: +e.target.value as 2 | 4 })}>
        <option value={2}>2, front and back</option><option value={4}>4, with both sides</option></select></label>
    </section></>}
    <section className="panel"><h2>Your week</h2><p>Days per week. This decides which purchases count most.</p>
      {OCCASIONS.map(o => <label className="slide" key={o}><span>{cap(o)}</span>
        <input id={`w-${o}`} type="range" min="0" max="7" value={settings.weights[o]} onChange={e => save({ ...settings, weights: { ...settings.weights, [o]: +e.target.value } })} /><output>{settings.weights[o]}</output></label>)}
    </section>
  </>
}
