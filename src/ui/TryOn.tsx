import { useEffect, useState } from 'react'
import type { Garment, Settings, Slot } from '../types'
import { store } from '../store/store'
import { inOrder, lookKey, tryOn, tryOnPrompt, turnaround } from '../tryon/tryon'
import { Pic, useBlobUrl } from './parts'

const ORDER: [Slot, string][] = [['top', 'Top'], ['mid', 'Layer'], ['outer', 'Coat'], ['bottom', 'Bottom'], ['shoes', 'Shoes']]

export function TryOn({ garments, settings, wear, setWear, goSettings }: {
  garments: Garment[]; settings: Settings; wear: string[]; setWear: (ids: string[]) => void; goSettings: () => void
}) {
  const [size, setSize] = useState<'1K' | '2K'>('1K')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [stamp, setStamp] = useState(0)
  const on = garments.filter(g => wear.includes(g.id))
  const noPhoto = on.filter(g => !g.imageId)
  const key = lookKey(on.map(g => g.id), settings.personImageIds, size)
  const [ready, setReady] = useState({ still: false, turn: false })
  useEffect(() => {
    let live = true
    Promise.all([store.blob(key), store.blob(key + ':turn')]).then(([a, b]) => live && setReady({ still: !!a, turn: !!b }))
    return () => { live = false }
  }, [key, stamp])
  const still = useBlobUrl(ready.still ? key : undefined)
  const turn = useBlobUrl(ready.turn ? key + ':turn' : undefined)

  const toggle = (g: Garment) => setWear(wear.includes(g.id) ? wear.filter(x => x !== g.id)
    : [...wear.filter(id => garments.find(x => x.id === id)?.slot !== g.slot), g.id])

  async function run(label: string, job: () => Promise<void>) {
    setBusy(label); setError('')
    try { await job(); setStamp(s => s + 1) } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const make = () => run('Dressing you, usually under a minute', async () => {
    const person = (await Promise.all(settings.personImageIds.map(store.blob))).filter((b): b is Blob => !!b)
    const items = await Promise.all(on.map(async garment => ({ garment, image: (await store.blob(garment.imageId!))! })))
    await store.saveBlob(await tryOn({ person, garments: items, size }, settings.geminiKey), key)
    await store.removeBlob(key + ':turn')
  })
  const spin = () => run('Filming the turn, this can take a few minutes', async () => {
    await store.saveBlob(await turnaround((await store.blob(key))!, settings.geminiKey), key + ':turn')
  })

  const setup = [!settings.geminiKey && 'an API key', !settings.personImageIds.length && 'a photo of you'].filter(Boolean)
  return <>
    <header><h1>Try on</h1></header>
    <div className="stage" aria-live="polite">
      {turn ? <video src={turn} autoPlay loop muted playsInline controls /> : still ? <img src={still} alt="You wearing the selected outfit" />
        : on.length ? <div className="stack">{inOrder(on.map(garment => ({ garment }))).map(({ garment: g }) => <span key={g.id} data-slot={g.slot}><Pic g={g} /></span>)}</div>
        : <p>Pick pieces below to build an outfit.</p>}
      {busy && <p className="busy" role="status">{busy}</p>}
    </div>
    {error && <p className="note bad" role="alert">{error}</p>}
    {setup.length > 0 && <p className="note">Try-on needs {setup.join(' and ')}. <button className="link" onClick={goSettings}>Open Settings</button></p>}
    {noPhoto.length > 0 && <p className="note">No photo yet: {noPhoto.map(g => g.name).join(', ')}.</p>}
    <div className="row">
      <button className="main" disabled={!!busy || !on.length || !!noPhoto.length || !!setup.length} onClick={make}>{ready.still ? 'Make it again' : 'Dress me'}</button>
      {ready.still && <button disabled={!!busy} onClick={spin}>{ready.turn ? 'Film again' : 'Turn around'}</button>}
      <label className="inline">Size<select id="t-size" value={size} onChange={e => setSize(e.target.value as '1K' | '2K')}><option value="1K">1K, about $0.04</option><option value="2K">2K, about $0.06</option></select></label>
      <button disabled={!on.length} onClick={() => navigator.clipboard.writeText(tryOnPrompt(Math.max(1, settings.personImageIds.length), inOrder(on.map(garment => ({ garment }))).map(x => x.garment)))
        .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }, () => setError('Could not copy.'))}>{copied ? 'Copied' : 'Copy prompt'}</button>
    </div>
    <p className="fine">Shows style and colour, not size. Check the size on the label. A turn costs about $0.42.</p>
    {ORDER.map(([slot, label]) => {
      const list = garments.filter(g => g.slot === slot)
      return list.length > 0 && <section key={slot}><h3>{label}</h3><div className="scroller">{list.map(g =>
        <button key={g.id} className="hang small" aria-pressed={wear.includes(g.id)} onClick={() => toggle(g)}><Pic g={g} /><span>{g.name}</span></button>)}</div></section>
    })}
  </>
}
