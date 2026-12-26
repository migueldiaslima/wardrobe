import { useEffect, useRef, useState } from 'react'
import type { City } from '../types'
import { cutOut, madeWith } from '../cutout'
import { OCCASIONS } from '../engine/engine'
import { exportBackup, importBackup, persistent, store } from '../store/store'
import { DEFAULT_LIMIT } from '../tryon/spend'
import { PeoplePhotos } from '../ui/PeoplePhotos'
import { SyncPanel } from '../ui/SyncPanel'
import { SureButton } from '../ui/parts'
import { Mast, Segments, useWindow } from './bits'
import { Page } from './Page'
import { OCC } from './Today'
import type { Cuts } from './useCuts'
import type { Data } from './useWardrobe'
import { findCity } from './weather'

/** The city he types. Several places may have that name, so he picks one. */
function CityField({ city, set }: { city?: City; set: (c?: City) => void }) {
  const [text, setText] = useState(''), [found, setFound] = useState<Awaited<ReturnType<typeof findCity>>>(), [msg, setMsg] = useState('')
  if (city) return <div className="split"><span>{city.name}</span><button onClick={() => set(undefined)}>Change</button></div>
  return <form onSubmit={async e => {
    e.preventDefault(); setMsg('Looking'); setFound(undefined)
    try { const r = await findCity(text); setFound(r); setMsg(r.length ? '' : 'No city with this name.') } catch (err) { setMsg((err as Error).message) }
  }}>
    <div className="split"><input id="city" type="text" value={text} placeholder="Your city" autoComplete="off" aria-label="Your city" onChange={e => setText(e.target.value)} /><button>Find</button></div>
    {found?.map(c => <button type="button" className="place" key={`${c.lat},${c.lon}`} onClick={() => set({ name: c.name, lat: c.lat, lon: c.lon })}>{c.name}<small>{c.where}</small></button>)}
    {msg && <p role="status">{msg}</p>}
  </form>
}

declare const __BUILT__: string
/** May the browser throw the wardrobe away when the device is full? And which version of the app is this? */
function Storage() {
  const [s, set] = useState<{ safe: boolean; used?: number; left?: number }>()
  useEffect(() => { void (async () => {
    const st = navigator.storage
    if (!st?.persisted) return
    // Asking again costs nothing, and the answer changes once the app is on the home screen
    const safe = await st.persisted() || await st.persist().catch(() => false), e = await st.estimate().catch(() => undefined)
    set({ safe, used: e?.usage, left: e?.quota && e.usage !== undefined ? e.quota - e.usage : undefined })
  })() }, [])
  const size = (n?: number) => (n === undefined ? '' : n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`)
  return <>{s && <p>{s.safe ? 'Storage is protected.' : 'Storage is not protected: the browser may clear it when the device is full. Add the app to your home screen to change that, and keep sync on.'}{s.used !== undefined && ` ${size(s.used)} used, ${size(s.left)} free.`}</p>}
    <p className="fine">Version of {new Date(__BUILT__).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p></>
}

/** Cuts one photo out twice, the second time against the clock: the first also loads the model. */
function SpeedTest({ look }: { look: string }) {
  const [msg, setMsg] = useState('')
  return <><div className="row"><button disabled={msg === 'Testing'} onClick={async () => {
    setMsg('Testing')
    try {
      const photo = await store.blob(look)
      if (!photo) return setMsg('')
      await cutOut('person', photo)
      const t = performance.now()
      await cutOut('person', photo)
      setMsg(`${((performance.now() - t) / 1000).toFixed(1)} s for one photo. ${madeWith}`)
    } catch (e) { setMsg((e as Error).message) }
  }}>{msg === 'Testing' ? 'Testing' : 'Test the speed'}</button></div>{msg && msg !== 'Testing' && <p role="status">{msg}</p>}</>
}

export function Settings({ data, cuts, status, flow, go }: { data: Data; cuts: Cuts; status: string; flow?: { fps: number; late: number }; go: (at: 'photos' | 'tryon') => void }) {
  const { settings, saveSettings: save, sync, all, looks } = data, { H } = useWindow()
  const [msg, setMsg] = useState(''), file = useRef<HTMLInputElement>(null)
  async function backup() {
    const url = URL.createObjectURL(await exportBackup(all, settings))
    Object.assign(document.createElement('a'), { href: url, download: 'wardrobe-backup.json' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  return <Page at="settings">
    <header className="head low"><Mast most={H * 0.3}>Settings</Mast><h1 className="sr">Settings</h1></header>
    <div className="sheet">
      {!persistent && <p className="note bad">This browser blocks storage. Nothing will be kept after you close it.</p>}
      <section className="panel"><h2>Colours</h2><Segments label="Colours" of={[['sand', 'Sand'], ['outfit', 'From the outfit']]} value={settings.look ?? 'sand'} set={look => save({ ...settings, look })} /></section>
      <section className="panel"><h2>City for the forecast</h2><p>Decides whether a day is cold or warm.</p><CityField key={settings.city?.name ?? ''} city={settings.city} set={city => save({ ...settings, city })} />
        <p className="fine">Only the city is sent. Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo.com</a></p></section>
      <section className="panel"><h2>Your week</h2><p>Days per week. This decides what you see on a weekday and which purchases count most.</p>
        {/* Buttons, not sliders: a slider jumps when the finger only wants to scroll */}
        {OCCASIONS.map(o => { const n = settings.weights[o], set = (v: number) => save({ ...settings, weights: { ...settings.weights, [o]: v } }); return <div className="step" key={o} role="group" aria-label={`${OCC[o]}, days per week`}><span>{OCC[o]}</span>
          <button id={`w-${o}-less`} aria-label={`${OCC[o]}: one day less`} disabled={n <= 0} onClick={() => set(n - 1)}>-</button><output>{n}</output><button id={`w-${o}-more`} aria-label={`${OCC[o]}: one day more`} disabled={n >= 7} onClick={() => set(n + 1)}>+</button></div> })}</section>
      <section className="panel"><h2>Photos of outfits</h2><p>{looks.length ? `${looks.length} outfits have a photo of you.` : 'No outfit has a photo of you yet.'}</p>
        <div className="row"><button className="main" onClick={() => go('photos')}>Make photos</button><button onClick={() => go('tryon')}>Try on one outfit</button></div></section>
      <section className="panel"><h2>Photos of you</h2><PeoplePhotos settings={settings} save={save} /></section>
      <SyncPanel sync={sync} />
      <section className="panel"><h2>Backup</h2><p>One file with every piece and photo. Clearing browser data deletes the wardrobe, so keep a copy.</p>
        <div className="row" data-own><button className="main" onClick={backup}>Save backup</button><button onClick={() => file.current?.click()}>Restore</button>
          <SureButton sure={sync.on ? 'Tap again to empty it on all devices' : 'Tap again to empty it'} onSure={() => { data.clearAll(); setMsg('Wardrobe emptied.') }}>Empty wardrobe</SureButton></div>
        <input ref={file} hidden type="file" accept="application/json,.json" onChange={async e => {
          const f = e.target.files?.[0]; e.target.value = ''
          if (f) try { data.restored(await importBackup(f, settings.geminiKey)); setMsg('Backup restored.') } catch (err) { setMsg((err as Error).message) }
        }} />
        {msg && <p role="status">{msg}</p>}</section>
      <section className="panel"><h2>Gemini API key</h2><p>Reads your clothes photos. It stays in this browser and is left out of backups.</p>
        <label>Key<input id="api-key" type="password" autoComplete="off" value={settings.geminiKey} onChange={e => save({ ...settings, geminiKey: e.target.value.trim() })} /></label>
        <label className="check"><input id="allow-paid" type="checkbox" checked={!!settings.allowPaid} onChange={e => save({ ...settings, allowPaid: e.target.checked })} />Paid try-on: the app makes looks with this key</label>
        <p className="fine">A photo costs about $0.05, a turn about ${settings.turnPhotos === 4 ? '1.04' : '0.66'}. Google AI Pro includes $10 of credit a month for a key with billing. Off = no look costs money.</p>
        {settings.allowPaid && !settings.geminiKey && <p className="note">Needs a key above, from a project with billing.</p>}
        {settings.allowPaid && <label>Limit per month, in dollars<input id="monthly-limit" type="number" inputMode="decimal" min="0" step="1" value={settings.monthlyLimit ?? DEFAULT_LIMIT}
          onChange={e => save({ ...settings, monthlyLimit: Math.max(0, +e.target.value || 0) })} /></label>}
        <label>Photos per turn<select id="turn-photos" value={settings.turnPhotos ?? 2} onChange={e => save({ ...settings, turnPhotos: +e.target.value as 2 | 4 })}>
          <option value={2}>2, front and back</option><option value={4}>4, with both sides</option></select></label></section>
      <section className="panel"><h2>This device</h2>
        <p>{status || `${cuts.done} photos cut out.`}{flow ? ` Last movement: ${flow.fps} frames per second, ${Math.round(100 * flow.late)}% late.` : ''}{cuts.problem && ` ${cuts.problem}`}</p>
        {looks[0] && <SpeedTest look={looks[0].key} />}<Storage /></section>
      <p className="fine end"><a href="./?old">Open the old design</a></p>
    </div>
  </Page>
}
