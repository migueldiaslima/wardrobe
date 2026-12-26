import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Garment } from '../types'
import { sweep } from '../cutout'
import { everyOutfit, outfitsFor, OCCASIONS, SEASONS } from '../engine/engine'

import { lookKey, type Look } from '../tryon/looks'
import { people } from '../tryon/people'
import { GarmentForm } from '../ui/GarmentForm'
import { Prepare } from '../ui/Prepare'
import { TryOn } from '../ui/TryOn'
import { SyncLine } from '../ui/SyncPanel'
import { Ask } from './Ask'
import { Mast, PhotoButton, useWindow } from './bits'
import { accent, css, rgb } from './colour'
import { Page, forget } from './Page'
import { shown } from './plan'
import { CompareView, Shop, Verdict } from './Shop'
import { Settings } from './Settings'
import { OCC, SEA, Today, type TodayHandle } from './Today'
import { useCuts, type Want } from './useCuts'
import { useToday } from './useToday'
import { blank, useWardrobe, type Data } from './useWardrobe'
import { PieceView, Wardrobe } from './Wardrobe'
import './kit.css'
import './show.css'

// Offline use and screenshots shared to the app
if (import.meta.env.PROD) navigator.serviceWorker?.register('./sw.js').catch(() => {})
// Asks the browser not to throw the wardrobe away when the phone runs low on space
navigator.storage?.persist?.().catch(() => {})

type At = 'today' | 'wardrobe' | 'piece' | 'shop' | 'verdict' | 'compare' | 'settings' | 'photos' | 'tryon' | 'ask'
interface Place { at: At; id?: string; /** Today, zoomed out */ week?: boolean }
/** Which of the three big buttons a screen belongs to */
const HOME: Partial<Record<At, At>> = { today: 'today', wardrobe: 'wardrobe', piece: 'wardrobe', shop: 'shop', verdict: 'shop', compare: 'shop', ask: 'ask' }
const NAV: [At, string][] = [['today', 'Today'], ['wardrobe', 'Wardrobe'], ['shop', 'Shop']]
const want = (g: Garment): Want[] => (g.imageId ? [{ key: g.imageId, kind: g.slot === 'shoes' ? 'shoes' : 'piece' }] : [])
const him = (key: string): Want => ({ key, kind: 'person' })

export function Show() {
  const [place, setPlace] = useState<Place>(() => history.state?.place ?? { at: 'today' })
  /** The back button of the phone goes back one screen, not out of the app. */
  const go = useCallback((at: At, id?: string) => setPlace(p => {
    if (p.at === at && p.id === id) return p
    const next = { at, id }
    history.pushState({ place: next }, '')
    return next
  }), [])
  useEffect(() => { const f = (e: PopStateEvent) => setPlace(e.state?.place ?? { at: 'today' }); addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [])
  const back = () => (history.state?.place ? history.back() : setPlace({ at: HOME[place.at] ?? 'today' }))

  const [wear, setWear] = useState<string[]>([])
  const tryOn = (ids: string[]) => { setWear(ids); forget('tryon'); go('tryon') }
  const data = useWardrobe({ shop: id => go(id ? 'verdict' : 'shop', id), tryOn })
  const { all, owned, candidates, looks, settings, has, sync, draft, setDraft, check } = data
  const day = useToday(data)
  const at = place.at, g = place.id ? all.find(x => x.id === place.id) : undefined
  const me = people(settings).front, mine = useMemo(() => looks.filter(l => l.people === me && has.has(l.key)), [looks, me, has])
  const withIt = useMemo(() => (g ? mine.filter(l => l.ids.includes(g.id)) : []), [mine, g])
  const outfits = useMemo(() => (at === 'piece' || at === 'photos' ? everyOutfit(owned, settings.weights) : []), [at === 'piece' || at === 'photos', owned, settings.weights])

  // What is on this screen comes first, then the other screens, then everything else
  const show = useMemo(() => {
    const today = [...day.looks.keys()].map(him), clothes = [...owned, ...candidates].flatMap(want), here = at === 'piece' ? withIt : at === 'ask' && place.id === 'cards' ? mine : at === 'verdict' ? withIt.slice(0, 1) : []
    return [...(g ? want(g) : []), ...here.map(l => him(l.key)), ...(HOME[at] === 'today' ? [...today, ...clothes] : [...clothes, ...today])]
  }, [day.looks, owned, candidates, at, g, withIt, mine, place.id])
  const later = useMemo(() => mine.map(l => him(l.key)), [mine])
  // Another device may be about to send its cutouts
  const make = !sync.on || !navigator.onLine ? 'all' : sync.busy || sync.sharing ? 'none' : sync.synced ? 'all' : 'shown'
  const [mid, setMid] = useState<string>(), [stands, setStands] = useState<string>()
  // A turn is only loaded once he stands still for a moment
  useEffect(() => { const t = setTimeout(() => setStands(at === 'today' ? mid : undefined), 450); return () => clearTimeout(t) }, [mid, at])
  const cuts = useCuts(show, later, make, stands)
  const swept = useRef(false)
  useEffect(() => { if (data.loaded && has.size && !swept.current) { swept.current = true; void sweep(new Set([...has, ...all.flatMap(x => (x.imageId ? [x.imageId] : []))])) } }, [data.loaded, has])

  const room = useRef<HTMLDivElement>(null), today = useRef<TodayHandle>(null), flow = useRef<{ fps: number; late: number }>(undefined), { H } = useWindow()
  const [surprise, setSurprise] = useState(false)
  const [panel, setPanel] = useState(false), [adding, setAdding] = useState(false), [zoomed, setZoomed] = useState(false), [toast, setToast] = useState('')
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2800); return () => clearTimeout(t) }, [toast])
  useEffect(() => { setPanel(false); setAdding(false); data.setError('') }, [place])
  const setFlow = (fps: number, late: number) => { flow.current = { fps, late } }

  /** A photo from the wardrobe, in the middle of the Today screen. */
  const onLook = (l: Look) => {
    for (const season of [day.season, ...SEASONS]) for (const occasion of [day.occasion, ...OCCASIONS]) {
      const o = outfitsFor(owned, occasion, season).find(o => lookKey(l.people, o.items.map(x => x.id)) === l.key)
      if (o) { day.setMine({ day: 0, occasion, season, look: shown(o, l.people, owned) }); if (zoomed) today.current?.zoom(false); return go('today') }
    }
    tryOn(l.ids.filter(id => all.some(x => x.id === id)))
  }
  const bought = (x: Garment) => { data.change(x.id, { status: 'owned' }); setToast('It is in your wardrobe now'); go('piece', x.id) }
  const dropped = (x: Garment) => { data.remove(x); go('shop') }

  // Zoomed out counts as a screen of its own, so the back button zooms in again
  useEffect(() => {
    if (at !== 'today' || !!place.week === zoomed) return
    if (zoomed) { const next: Place = { at: 'today', week: true }; history.pushState({ place: next }, ''); setPlace(next) } else if (history.state?.place?.week) history.back()
  }, [zoomed])
  useEffect(() => { if (at === 'today' && !place.week && zoomed) today.current?.zoom(false) }, [place])
  const colour = at === 'today' ? undefined : g ? accent(g.color) : rgb(HOME[at] === 'shop' ? '#6d6b4b' : at === 'ask' ? '#7a5a4a' : '#8a7867')
  useEffect(() => { today.current?.lend(colour) }, [colour?.join()])

  const status = cuts.making === 'photo' ? `Cutting out photos, ${cuts.done} of ${cuts.total}` : cuts.making === 'turn' ? `Preparing the turn, ${Math.round(cuts.part * 100)}%` : ''
  const line = data.busy || (sync.on && sync.problem ? sync.message : '') || status || (sync.busy || sync.sharing ? sync.message : '')
  const gear = <button className="glass gear" aria-label="Settings" onClick={() => go('settings')}><svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 7h7M16 7h3M3 15h3M12 15h7" /><circle cx="13" cy="7" r="2.6" /><circle cx="9" cy="15" r="2.6" /></svg></button>

  return <div className="show" ref={room} data-colours={settings.look ?? 'sand'} data-at={at} style={{ '--accent': colour && settings.look === 'outfit' ? css(colour) : '#fff' } as React.CSSProperties}>
    <div className="light" /><div className="floor" />
    <Today data={data} day={day} cuts={cuts} on={at === 'today'} status={line} room={room} say={setToast} setMid={setMid} handle={today} go={go} panel={panel} setPanel={setPanel} zoomed={zoomed} setZoomed={setZoomed} setFlow={setFlow} />
    {data.loaded && <>
      {at === 'wardrobe' && <Wardrobe data={data} urls={cuts.urls} onOpen={x => go('piece', x.id)} />}
      {at === 'piece' && g && <PieceView key={g.id} data={data} g={g} outfits={outfits} looks={withIt} urls={cuts.urls} onLook={onLook} onPhotos={() => go('photos')} />}
      {at === 'shop' && <Shop data={data} urls={cuts.urls} onOpen={id => go('verdict', id)} onIdea={id => go('ask', id)} onNew={() => setDraft({ g: blank('candidate'), isNew: true })} onCompare={() => go('compare')} />}
      {at === 'verdict' && g && <Verdict key={g.id} data={data} g={g} look={withIt[0]} urls={cuts.urls} onBought={() => bought(g)} onDrop={() => dropped(g)} onTry={tryOn} />}
      {at === 'ask' && <Ask data={data} urls={cuts.urls} looks={place.id === 'cards' ? mine.filter(l => cuts.urls.has(l.key)) : mine} id={place.id} go={go} back={back} say={setToast} setSurprise={setSurprise} />}
      {at === 'compare' && <CompareView data={data} urls={cuts.urls} onOpen={id => go('verdict', id)} />}
      {at === 'settings' && <Settings data={data} cuts={cuts} status={status} flow={flow.current} go={go} />}
      {at === 'photos' && <Page at="photos"><header className="head low"><Mast most={H * 0.3}>Photos</Mast><h1 className="sr">Make photos</h1></header>
        <div className="sheet"><Prepare garments={all} outfits={outfits} settings={settings} /></div></Page>}
      {at === 'tryon' && <Page at="tryon"><header className="head low"><Mast most={H * 0.3}>Try on</Mast></header>
        <div className="sheet"><TryOn garments={all} settings={settings} wear={wear} setWear={setWear} goSettings={() => go('settings')} /></div></Page>}
      {(at === 'piece' || at === 'verdict') && !g && <section className="view on lost"><h1>This piece is gone</h1><button className="pill strong" onClick={() => go(at === 'piece' ? 'wardrobe' : 'shop')}>Go back</button></section>}
    </>}

    <div className="top">
      {at === 'today' ? <><button className="glass" style={{ visibility: zoomed ? 'hidden' : undefined }} aria-expanded={panel} onClick={() => setPanel(!panel)}>{OCC[day.occasion]}, {SEA[day.season].toLowerCase()}</button>
        <button className="glass" onClick={() => today.current?.zoom(!zoomed)}>{zoomed ? 'Back' : 'Week'}</button>{gear}</>
        : at === 'wardrobe' ? <><span />{check.waiting > 0 && !data.busy && <button className="glass" onClick={check.start}>Check {check.waiting}</button>}
          <button className="glass" aria-expanded={adding} onClick={() => setAdding(!adding)}>Add</button>{gear}</>
        : at === 'shop' || (at === 'ask' && (!place.id || place.id === 'now')) ? <>{at === 'ask' && surprise ? <button className="glass" onClick={() => document.querySelector('.surprise')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>Surprise</button> : <span />}{gear}</>
        : <><button className="glass" onClick={back}>Back</button>{g && <button className="glass" onClick={() => setDraft({ g, isNew: false })}>Edit</button>}{(at === 'piece' || at === 'verdict') && gear}</>}
    </div>
    {adding && <div className="drop glass right acts"><PhotoButton className="pill strong" multiple onPhotos={f => { setAdding(false); void data.addPhotos(f, 'owned') }}>Add photos</PhotoButton>
      <button className="pill" onClick={() => { setAdding(false); setDraft({ g: blank('owned'), isNew: true }) }}>Describe one</button></div>}
    {sync.conflicts.length > 0 && <div className="drop glass sheet over"><SyncLine sync={sync} /></div>}
    {!sync.conflicts.length && !data.asking && <Bare data={data} />}
    {data.asking && <div className="drop glass over"><h2>What is this picture?</h2><div className="acts"><button className="pill strong" onClick={data.asking.look}>Try-on picture</button><button className="pill" onClick={data.asking.piece}>Shop piece</button></div></div>}

    <div className="bar">
      <nav className="glass">{NAV.map(([k, t]) => <button key={k} aria-current={HOME[at] === k ? 'page' : undefined} onClick={() => { if (k === 'today' && at === 'today') today.current?.home(); setPanel(false); go(k) }}>{t}</button>)}</nav>
      <button className="glass ask" aria-current={at === 'ask' ? 'page' : undefined} onClick={() => { setPanel(false); go('ask') }}>Ask</button>
    </div>
    {(data.error || (at !== 'today' && !data.shopping && data.busy)) && <p className={`glass say ${data.error ? 'bad' : ''}`} role="alert" onClick={() => data.setError('')}>{data.error || data.busy}</p>}
    {!data.error && <p className={`glass say ${toast ? '' : 'hush'}`} role="status">{toast}</p>}

    {draft && <GarmentForm key={draft.g.id} value={draft.g} note={draft.note} closeLabel={draft.discard ? 'Discard' : undefined}
      onClose={() => { if (draft.discard) { data.remove(draft.g); go('shop') } else setDraft(undefined) }}
      onSave={x => { data.put(x); setDraft(undefined); if (draft.isNew) go(x.status === 'candidate' ? 'verdict' : 'piece', x.id) }}
      onDelete={draft.isNew ? undefined : () => { data.remove(draft.g); go(draft.g.status === 'candidate' ? 'shop' : 'wardrobe') }} />}
    {check.current && !draft && <GarmentForm key={check.current.id} value={check.current} title={check.total > 1 ? `New piece ${check.total - check.waiting + 1} of ${check.total}` : 'New piece'}
      note={check.notes[check.current.id] ?? 'Filled in from the photo. Correct anything that is off.'} saveLabel="Looks right" closeLabel="Later" onClose={check.later}
      onSave={x => { data.put(x); check.done(x.id) }} onDelete={() => { const x = check.current!; data.remove(x); check.done(x.id) }} />}
  </div>
}

/** His photos are not on this device, for example after the browser emptied its storage. Drive usually has them. */
function Bare({ data: { bare, isDemo, sync } }: { data: Data }) {
  const [later, setLater] = useState(false), shown = bare > 0 && !isDemo && !later && sync.available && (!sync.on || sync.busy || sync.synced)
  useEffect(() => { if (shown && !sync.on) sync.warm() }, [shown, sync.on])
  if (!shown) return null
  const pieces = bare === 1 ? '1 piece has' : `${bare} pieces have`
  return <div className="drop glass over" role="alert">{sync.busy ? <><h2>Getting your photos</h2><p>They come from your Google Drive. Keep the app open.</p></>
    : <><h2>Photos are missing</h2><p>{sync.on ? `${pieces} no photo in any version in Drive. Open the app on your other devices, they may still have them.` : `${pieces} no photo on this device, and sync is off here. If you synced before, your photos are in your Google Drive.`}</p>
      {sync.problem && <p className="bad">{sync.message}</p>}
      <div className="acts">{!sync.on && <button className="pill strong" data-own onClick={sync.connect}>Connect Google Drive</button>}<button className="pill" onClick={() => setLater(true)}>{sync.on ? 'OK' : 'Not now'}</button></div></>}</div>
}
