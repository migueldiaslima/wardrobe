import { useEffect, useMemo, useRef, useState } from 'react'
import type { Garment, Settings, Slot } from '../types'
import { DEMO, DEMO_CANDIDATES } from '../engine/demo'
import { evaluatePurchase, rankOwned, scoreWardrobe, suggest, OCCASIONS } from '../engine/engine'
import { DEFAULT_SETTINGS, exportBackup, importBackup, persistent, store, uid } from '../store/store'
import { shrink } from '../vision/image'
import { tagGarment } from '../vision/tag'
import { GarmentForm } from './GarmentForm'
import { TryOn } from './TryOn'
import { Bar, OutfitCard, Pic, cap, useBlobUrl } from './parts'

const PREVIEW = import.meta.env.VITE_PREVIEW === '1'
const RAILS: [Slot, string][] = [['top', 'Tops'], ['mid', 'Layers'], ['outer', 'Coats'], ['bottom', 'Bottoms'], ['shoes', 'Shoes']]
const TABS = ['Wardrobe', 'Shop', 'Try on', 'Settings'] as const
type Tab = (typeof TABS)[number]
type Draft = { g: Garment; note?: string; isNew: boolean }

const blank = (status: Garment['status']): Garment => ({
  id: uid(), name: '', slot: 'top', kind: '', color: '#3b3d41', pattern: 'solid', formality: 3, fit: 'regular',
  occasions: ['work', 'casual'], seasons: ['warm', 'cold'], status, createdAt: Date.now(),
})

export function App() {
  const [garments, setGarments] = useState<Garment[]>()
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [tab, setTab] = useState<Tab>('Wardrobe')
  const [draft, setDraft] = useState<Draft>()
  const [picked, setPicked] = useState<string>('demo-c1')
  const [wear, setWear] = useState<string[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([store.garments(), store.settings()]).then(([g, s]) => { setSettings(s); setGarments(g ?? [...DEMO, ...DEMO_CANDIDATES]) })
  }, [])

  const save = (next: Garment[]) => { setGarments(next); store.saveGarments(next) }
  const saveSettings = (s: Settings) => { setSettings(s); store.saveSettings(s) }
  const all = garments ?? []
  const owned = useMemo(() => all.filter(g => g.status === 'owned'), [garments])
  const candidates = useMemo(() => all.filter(g => g.status === 'candidate'), [garments])
  const isDemo = all.some(g => g.id.startsWith('demo-'))

  async function addPhotos(files: FileList | null, status: Garment['status']) {
    if (!files?.length) return
    setError('')
    const list = [...files]
    // First real photo replaces the sample wardrobe
    let base = isDemo ? [] : all
    const added: Garment[] = []
    let failed = ''
    for (let i = 0; i < list.length; i++) {
      setBusy(`Reading photo ${i + 1} of ${list.length}`)
      try {
        const photo = await shrink(list[i])
        const g: Garment = { ...blank(status), imageId: await store.saveBlob(photo), createdAt: Date.now() + i }
        try { Object.assign(g, await tagGarment(photo, settings.geminiKey)) }
        catch (e) { failed = (e as Error).message; g.name = `Piece ${base.length + added.length + 1}`; g.kind = 'garment' }
        added.push(g)
        save([...base, ...added])
      } catch (e) { failed = (e as Error).message }
    }
    setBusy('')
    if (status === 'candidate' && added.length) setPicked(added[added.length - 1].id)
    if (added.length === 1) setDraft({ g: added[0], note: failed || 'Filled in from the photo. Correct anything that is off.', isNew: false })
    else if (failed) setError(`${failed} The photos are saved, tap a piece to describe it yourself.`)
  }

  if (!garments) return null
  const remove = (g: Garment) => { save(all.filter(x => x.id !== g.id)); if (g.imageId) store.removeBlob(g.imageId); setDraft(undefined) }

  return (
    <>
      <main>
        {PREVIEW && <p className="note strip">Preview with a sample wardrobe. Photo reading and try-on run only in the hosted app.</p>}
        {!PREVIEW && isDemo && <p className="note strip">Sample wardrobe. Your first photo replaces it.</p>}
        {!persistent && !PREVIEW && <p className="note strip">This browser blocks storage. Nothing will be kept after you close it.</p>}
        {busy && <p className="note strip" role="status">{busy}</p>}
        {error && <p className="note strip bad" role="alert">{error}</p>}
        {tab === 'Wardrobe' && <Wardrobe owned={owned} settings={settings} onPhotos={f => addPhotos(f, 'owned')} onOpen={g => setDraft({ g, isNew: false })} onNew={() => setDraft({ g: blank('owned'), isNew: true })} />}
        {tab === 'Shop' && <Shop owned={owned} candidates={candidates} settings={settings} picked={picked} setPicked={setPicked}
          onPhotos={f => addPhotos(f, 'candidate')} onNew={() => setDraft({ g: blank('candidate'), isNew: true })}
          onEdit={g => setDraft({ g, isNew: false })}
          onBought={g => save(all.map(x => (x.id === g.id ? { ...x, status: 'owned' } : x)))} onDrop={remove}
          onTry={ids => { setWear(ids); setTab('Try on'); scrollTo(0, 0) }} />}
        {tab === 'Try on' && <TryOn garments={all} settings={settings} wear={wear} setWear={setWear} goSettings={() => setTab('Settings')} />}
        {tab === 'Settings' && <SettingsView settings={settings} save={saveSettings} garments={all}
          restored={r => { setGarments(r.garments); setSettings(r.settings) }} clearAll={() => save([])} />}
      </main>
      <nav>{TABS.map(t => <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => { setTab(t); scrollTo(0, 0) }}>{t}</button>)}</nav>
      {draft && <GarmentForm key={draft.g.id} value={draft.g} note={draft.note} onClose={() => setDraft(undefined)}
        onSave={g => {
          const base = draft.isNew && isDemo && !PREVIEW ? [] : all
          save(base.some(x => x.id === g.id) ? base.map(x => (x.id === g.id ? g : x)) : [...base, g])
          if (g.status === 'candidate') setPicked(g.id)
          setDraft(undefined)
        }}
        onDelete={draft.isNew ? undefined : () => remove(draft.g)} />}
    </>
  )
}

function PhotoButton({ children, onPhotos, multiple, main }: { children: string; onPhotos: (f: FileList | null) => void; multiple?: boolean; main?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  return <>
    <button className={main ? 'main' : ''} onClick={() => ref.current?.click()}>{children}</button>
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
      <h1>{owned.length} pieces, {score.outfitCount} outfits</h1>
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
    {idle.length > 0 && <section className="panel"><h2>Adds almost nothing</h2>
      <p>Remove any one of these and your coverage stays the same.</p>
      <div className="scroller">{idle.map(({ garment: g }) => <button key={g.id} className="hang" onClick={() => onOpen(g)}><Pic g={g} /><span>{g.name}</span></button>)}</div>
    </section>}
  </>
}

const VERDICT = { buy: 'Buy it', maybe: 'Think about it', skip: 'Skip it' }

function Shop({ owned, candidates, settings, picked, setPicked, onPhotos, onNew, onEdit, onBought, onDrop, onTry }: {
  owned: Garment[]; candidates: Garment[]; settings: Settings; picked: string; setPicked: (id: string) => void
  onPhotos: (f: FileList | null) => void; onNew: () => void; onEdit: (g: Garment) => void; onBought: (g: Garment) => void; onDrop: (g: Garment) => void; onTry: (ids: string[]) => void
}) {
  const c = candidates.find(g => g.id === picked) ?? candidates[0]
  const r = useMemo(() => (c ? evaluatePurchase(owned, c, settings.weights) : undefined), [c, owned, settings.weights])
  const next = useMemo(() => suggest(owned, settings.weights), [owned, settings.weights])
  return <>
    <header>
      <h1>Should I buy it?</h1>
      <div className="row"><PhotoButton main onPhotos={onPhotos}>Photo or screenshot</PhotoButton><button onClick={onNew}>Describe it</button></div>
    </header>
    {candidates.length > 1 && <div className="scroller tabs">{candidates.map(g =>
      <button key={g.id} className="hang small" aria-pressed={g.id === c?.id} onClick={() => setPicked(g.id)}><Pic g={g} /><span>{g.name}</span></button>)}</div>}
    {r && c && <section className={`report ${r.verdict}`}>
      <div className="verdict"><div className="hang big"><Pic g={c} /></div>
        <div className="grow"><h2>{VERDICT[r.verdict]}</h2>
          <p>{r.reasons.join(' ')}</p></div></div>
      <dl>
        <div><dt>New outfits</dt><dd>{r.newOutfits.length}</dd></div>
        <div><dt>Coverage</dt><dd>{Math.round(r.before.total)} to {Math.round(r.after.total)}</dd></div>
        <div><dt>Price per outfit</dt><dd>{r.costPerOutfit ? r.costPerOutfit.toFixed(2) : 'No price'}</dd></div>
      </dl>
      <div className="cov wide"><span>Against your best possible purchase</span><Bar value={r.efficiency} label="Efficiency" /><span>{Math.round(Math.min(1, r.efficiency) * 100)}%</span></div>
      {r.newOutfits.length > 0 && <><h3>Outfits it creates</h3>
        <div className="scroller">{r.newOutfits.slice(0, 12).map(o => <OutfitCard key={o.items.map(g => g.id).join()} o={o} mark={c.id} />)}</div></>}
      <div className="row">
        <button className="main" onClick={() => onTry(r.newOutfits[0]?.items.map(g => g.id) ?? [c.id])}>Try it on</button>
        <button onClick={() => onBought(c)}>I bought it</button><button onClick={() => onEdit(c)}>Edit</button><button className="danger" onClick={() => onDrop(c)}>Remove</button>
      </div>
    </section>}
    {next.length > 0 && <section className="panel"><h2>What to look for</h2>
      <p>The purchases that would add the most to what you own today.</p>
      <ol className="next">{next.map(s => <li key={s.label}><span className="hang small"><Pic g={s.candidate} /></span>
        <div className="grow"><b>{cap(s.label)}</b><Bar value={s.gain / next[0].gain} label={s.label} /><small>+{s.gain.toFixed(1)} points, {s.newOutfits} outfits, mostly {s.helps}</small></div></li>)}</ol>
    </section>}
  </>
}

function Person({ id, onRemove }: { id: string; onRemove: () => void }) {
  const url = useBlobUrl(id)
  return <figure className="person">{url && <img src={url} alt="Your photo" />}<button onClick={onRemove}>Remove</button></figure>
}

function SettingsView({ settings, save, garments, restored, clearAll }: {
  settings: Settings; save: (s: Settings) => void; garments: Garment[]; restored: (r: { garments: Garment[]; settings: Settings }) => void; clearAll: () => void
}) {
  const [msg, setMsg] = useState('')
  const [sure, setSure] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  async function addPerson(f: FileList | null) {
    try {
      const ids = await Promise.all([...(f ?? [])].map(async x => store.saveBlob(await shrink(x, 1600))))
      save({ ...settings, personImageIds: [...settings.personImageIds, ...ids].slice(0, 4) })
    } catch (e) { setMsg((e as Error).message) }
  }
  async function backup() {
    const url = URL.createObjectURL(await exportBackup(garments, settings))
    Object.assign(document.createElement('a'), { href: url, download: 'wardrobe-backup.json' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  return <>
    <header><h1>Settings</h1></header>
    <section className="panel"><h2>Your week</h2><p>Days per week. This decides which purchases count most.</p>
      {OCCASIONS.map(o => <label className="slide" key={o}><span>{cap(o)}</span>
        <input id={`w-${o}`} type="range" min="0" max="7" value={settings.weights[o]} onChange={e => save({ ...settings, weights: { ...settings.weights, [o]: +e.target.value } })} /><output>{settings.weights[o]}</output></label>)}
    </section>
    {!PREVIEW && <><section className="panel"><h2>Photos of you</h2><p>Full body from the front first, then three-quarter, then face. They leave this phone only when you send them for a try-on.</p>
      <div className="scroller">{settings.personImageIds.map(id => <Person key={id} id={id} onRemove={() => { store.removeBlob(id); save({ ...settings, personImageIds: settings.personImageIds.filter(x => x !== id) }) }} />)}</div>
      <PhotoButton main multiple onPhotos={addPerson}>Add photos of me</PhotoButton>
    </section>
    <section className="panel"><h2>Gemini API key</h2><p>Reads your clothes photos. A key from a project without billing is free and cannot be charged. It stays in this browser and is left out of backups.</p>
      <label>Key<input id="api-key" type="password" autoComplete="off" value={settings.geminiKey} onChange={e => save({ ...settings, geminiKey: e.target.value.trim() })} /></label>
      <label className="check"><input id="allow-paid" type="checkbox" checked={!!settings.allowPaid} onChange={e => save({ ...settings, allowPaid: e.target.checked })} />Allow paid try-on through the API</label>
    </section>
    <section className="panel"><h2>Backup</h2><p>One file with every piece and photo. Clearing browser data deletes the wardrobe, so keep a copy.</p>
      <div className="row"><button onClick={backup}>Save backup</button><button onClick={() => file.current?.click()}>Restore</button>
        <button className="danger" onClick={() => { if (sure) { clearAll(); setMsg('Wardrobe emptied.') } setSure(!sure) }}>{sure ? 'Tap again to empty it' : 'Empty wardrobe'}</button></div>
      <input ref={file} hidden type="file" accept="application/json,.json" onChange={async e => {
        const f = e.target.files?.[0]; e.target.value = ''
        if (f) try { restored(await importBackup(f, settings.geminiKey)); setMsg('Backup restored.') } catch (err) { setMsg((err as Error).message) }
      }} />
      {msg && <p role="status">{msg}</p>}
    </section></>}
  </>
}
