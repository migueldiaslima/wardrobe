import { useEffect, useRef, useState } from 'react'
import type { Garment, Settings, Slot } from '../types'
import { store } from '../store/store'
import { TURN, inOrder, lookKey, tryOn, tryOnPrompt, turnaround } from '../tryon/tryon'
import { shrink } from '../vision/image'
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

  const paid = !!settings.allowPaid && !!settings.geminiKey
  const setup = [!settings.personImageIds.length && 'a photo of you'].filter(Boolean)
  const stillFile = useRef<HTMLInputElement>(null)
  const clipFile = useRef<HTMLInputElement>(null)
  const blocked = !!busy || !on.length || !!noPhoto.length || !!setup.length

  /** Free route: hand the photos and the prompt to the Gemini app, then bring the picture back. */
  const handOff = () => run('Opening the share menu', async () => {
    const worn = inOrder(on.map(garment => ({ garment }))).map(x => x.garment)
    const text = tryOnPrompt(settings.personImageIds.length, worn)
    const ids = [...settings.personImageIds, ...worn.map(g => g.imageId!)]
    const blobs = await Promise.all(ids.map(store.blob))
    const files = blobs.flatMap((b, i) => (b ? [new File([b], `image-${i + 1}.jpg`, { type: b.type || 'image/jpeg' })] : []))
    await navigator.clipboard.writeText(text).catch(() => undefined)
    if (!navigator.canShare?.({ files })) throw new Error('This browser cannot share photos. The prompt is copied: open Gemini, attach the photos in order and paste it.')
    try { await navigator.share({ files, text }) } catch (e) { if ((e as Error).name !== 'AbortError') throw e }
  })
  const bringStill = (f?: File) => f && run('Saving the picture', async () => {
    await store.saveBlob(await shrink(f, 2048), key)
    await store.removeBlob(key + ':turn')
  })
  const bringClip = (f?: File) => f && run('Saving the clip', async () => { await store.saveBlob(f, key + ':turn') })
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
      <button className={paid ? '' : 'main'} disabled={blocked} onClick={handOff}>Send to Gemini</button>
      <button disabled={!!busy || !on.length} onClick={() => stillFile.current?.click()}>Add the picture</button>
      {ready.still && <button disabled={!!busy} onClick={() => clipFile.current?.click()}>Add a clip</button>}
      <input ref={stillFile} hidden type="file" accept="image/*" onChange={e => { bringStill(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={clipFile} hidden type="file" accept="video/*" onChange={e => { bringClip(e.target.files?.[0]); e.target.value = '' }} />
    </div>
    {!paid && <p className="fine">Send shares your photos in the right order and copies the prompt. Choose Gemini, paste if the text is missing, save the result, then add it here. No API cost.</p>}
    {paid && <div className="row paid">
      <button className="main" disabled={blocked} onClick={make}>{ready.still ? 'Make it again' : 'Dress me'}</button>
      {ready.still && <button disabled={!!busy} onClick={spin}>{ready.turn ? 'Film again, $0.42' : 'Turn around, $0.42'}</button>}
      <label className="inline">Size<select id="t-size" value={size} onChange={e => setSize(e.target.value as '1K' | '2K')}><option value="1K">1K, about $0.04</option><option value="2K">2K, about $0.06</option></select></label>
    </div>}
    <div className="row paid"><button disabled={!on.length} onClick={() => navigator.clipboard.writeText(tryOnPrompt(Math.max(1, settings.personImageIds.length), inOrder(on.map(garment => ({ garment }))).map(x => x.garment)))
      .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }, () => setError('Could not copy.'))}>{copied ? 'Copied' : 'Copy prompt'}</button>
      {ready.still && <button onClick={() => navigator.clipboard.writeText(TURN).then(() => setError(''), () => setError('Could not copy.'))}>Copy clip prompt</button>}</div>
    <p className="fine">Shows style and colour, not size.</p>
    {ORDER.map(([slot, label]) => {
      const list = garments.filter(g => g.slot === slot)
      return list.length > 0 && <section key={slot}><h3>{label}</h3><div className="scroller">{list.map(g =>
        <button key={g.id} className="hang small" aria-pressed={wear.includes(g.id)} onClick={() => toggle(g)}><Pic g={g} /><span>{g.name}</span></button>)}</div></section>
    })}
  </>
}
