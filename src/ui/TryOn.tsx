import { useEffect, useRef, useState } from 'react'
import type { Garment, Settings, Slot } from '../types'
import { store } from '../store/store'
import { TURN, inOrder, lookKey, lookKeys, tryOn, tryOnPrompt, turnaround } from '../tryon/tryon'
import { deleteLook, keepStill, pastedPicture, rivals, saveClip, saveStill, savedLooks, setWaiting, waitingLook, type Look, type Waiting } from '../tryon/looks'
import { Pic, Tile, useBlobUrl } from './parts'

const ORDER: [Slot, string][] = [['top', 'Top'], ['mid', 'Layer'], ['outer', 'Coat'], ['bottom', 'Bottom'], ['shoes', 'Shoes']]

const copy = (text: string) => navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error('No clipboard'))

const LOW: Slot[] = ['bottom', 'shoes']
/** Both columns fill the same height: 6 rows shared by the pieces in each. Trousers get twice the height of shoes. */
const boardRows = (on: Garment[]) => ({ gridTemplateRows: `repeat(${on.length === 1 ? 1 : 6}, minmax(0, 1fr))` })
function place(g: Garment, on: Garment[]): { gridRow: string; gridColumn?: string } | undefined {
  if (on.length === 1) return
  const low = LOW.includes(g.slot)
  const mine = ORDER.map(([s]) => s).filter(s => LOW.includes(s) === low && on.some(x => x.slot === s))
  const sizes = mine.length === 2 && low ? [4, 2] : mine.map(() => 6 / mine.length)
  const i = mine.indexOf(g.slot), start = 1 + sizes.slice(0, i).reduce((a, b) => a + b, 0)
  return { gridRow: `${start} / span ${sizes[i]}`, gridColumn: on.every(x => LOW.includes(x.slot) === low) ? '1 / -1' : undefined }
}

interface Shown { key?: string; still?: string; turn?: string }

/** Shows the first key that has a picture. Reloads when `stamp` changes, because a new picture replaces the old one under the same key. */
function useLook(keys: string[], stamp: number): Shown {
  const [look, setLook] = useState<Shown & { asked?: string }>({})
  const asked = keys.join('|')
  useEffect(() => {
    let live = true, made: string[] = []
    async function load() {
      let found: string | undefined, blobs: (Blob | undefined)[] = []
      for (const k of keys) {
        const b = await store.blob(k)
        if (b) { found = k; blobs = [b, await store.blob(k + ':turn')]; break }
      }
      if (!live) return
      const [still, turn] = blobs.map(b => b && URL.createObjectURL(b))
      made = [still, turn].filter((u): u is string => !!u)
      setLook({ asked, key: found, still, turn })
    }
    load()
    return () => { live = false; made.forEach(u => URL.revokeObjectURL(u)) }
  }, [asked, stamp])
  return look.asked === asked ? look : {}
}

function Side({ id, name }: { id: string; name: string }) {
  const url = useBlobUrl(id)
  return <figure style={{ margin: 0 }}>
    <div className="stage" style={{ height: 'auto', aspectRatio: '9 / 16', marginBottom: 6 }}>{url && <img src={url} alt={`You wearing ${name}`} />}</div>
    <figcaption>{name}</figcaption>
  </figure>
}

function Saved({ look, text, onOpen, onDelete }: { look: Look; text: string; onOpen: () => void; onDelete: () => void }) {
  const url = useBlobUrl(look.key)
  const [sure, setSure] = useState(false)
  return <figure style={{ margin: 0, display: 'grid', gap: 6, alignContent: 'start' }}>
    <button onClick={onOpen} aria-label={`Open ${text}`} style={{ padding: 0, border: 0, aspectRatio: '9 / 16', overflow: 'hidden', background: 'var(--card)' }}>
      {url && <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />}</button>
    <figcaption>{text}{look.at > 0 && <small className="fine" style={{ display: 'block', margin: 0 }}>{new Date(look.at).toLocaleDateString()}</small>}</figcaption>
    <button className="danger" onClick={() => (sure ? onDelete() : setSure(true))} onBlur={() => setSure(false)}>{sure ? 'Tap again to delete' : 'Delete'}</button>
  </figure>
}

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
  // A look opened from the gallery stays on screen even if a piece or a photo of you was removed since.
  const [opened, setOpened] = useState<{ key: string; wear: string }>()
  const pinned = opened?.wear === wear.join() ? opened.key : undefined
  const { key: shown, still, turn } = useLook(pinned ? [pinned] : lookKeys(on.map(g => g.id), settings.personImageIds, size), stamp)
  const [gallery, setGallery] = useState(false)
  const [waiting, setWait] = useState<Waiting>()
  useEffect(() => {
    let live = true
    savedLooks().then(l => live && setLooks(l))
    waitingLook().then(w => {
      if (!live) return
      setWait(w)
      // Back from Gemini after Android closed the app: show the outfit that was sent.
      if (w && !wear.length) setWear(w.ids)
    })
    return () => { live = false }
  }, [stamp])
  const sent = waiting?.key === key && !waiting.clip
  const [showStill, setShowStill] = useState(false)
  const [looks, setLooks] = useState<Look[]>([])
  const [versus, setVersus] = useState<string>()
  const names = Object.fromEntries(on.map(g => [g.id, g.name]))
  const mineLook = looks.find(l => l.key === shown)
  const others = mineLook ? rivals(mineLook, looks) : []
  const rival = others.find(o => o.look.key === versus)
  const open = (l: Look) => {
    const ids = l.ids.filter(id => garments.some(g => g.id === id))
    setOpened({ key: l.key, wear: ids.join() }); setWear(ids); setVersus(undefined); scrollTo(0, 0)
  }
  const drop = (l: Look) => run('Deleting', async () => { await deleteLook(l.key); if (opened?.key === l.key) setOpened(undefined) })
  const nameIn = (l: Look, id: string) => garments.find(g => g.id === id)?.name ?? l.names[id] ?? 'Removed piece'

  const toggle = (g: Garment) => setWear(wear.includes(g.id) ? wear.filter(x => x !== g.id)
    : [...wear.filter(id => garments.find(x => x.id === id)?.slot !== g.slot), g.id])

  async function run(label: string, job: () => Promise<void>) {
    setBusy(label); setError('')
    try { await job(); setStamp(s => s + 1) } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const make = () => run('Dressing you, usually under a minute', async () => {
    const person = (await Promise.all(settings.personImageIds.map(store.blob))).filter((b): b is Blob => !!b)
    const items = await Promise.all(on.map(async garment => ({ garment, image: (await store.blob(garment.imageId!))! })))
    await keepStill(await tryOn({ person, garments: items, size }, settings.geminiKey), key, names)
    setOpened(undefined)
  })
  const spin = () => run('Filming the turn, this can take a few minutes', async () => {
    await saveClip(await turnaround((await store.blob(shown!))!, settings.geminiKey), shown!)
    setShowStill(false)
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
    const copied = await copy(text).then(() => true, () => false)
    const before = await waitingLook()
    const w = { key, ids: worn.map(g => g.id), names, at: Date.now() }
    await setWaiting(w); setWait(w)
    if (!navigator.canShare?.({ files })) throw new Error(`This browser cannot share photos. ${copied ? 'The prompt is copied: open' : 'Open'} Gemini, attach the photos in order and ${copied ? 'paste it' : 'use the prompt from Copy prompt'}.`)
    try { await navigator.share({ files, text }) } catch (e) {
      await setWaiting(before); setWait(before)
      if ((e as Error).name !== 'AbortError') throw e
    }
  })
  const save = async (picture: Blob) => { await saveStill(picture, key, names); setOpened(undefined) }
  const bringStill = (f?: File) => f && run('Saving the picture', () => save(f))
  const paste = () => run('Saving the picture', async () => save(await pastedPicture()))
  const bringClip = (f?: File) => f && shown && run('Saving the clip', async () => { await saveClip(f, shown); setShowStill(false) })
  /** Sharing a still straight into Flow is not something to count on, so it goes to Downloads and the prompt to the clipboard. */
  const prepareClip = () => run('Saving the still', async () => {
    const copied = await copy(TURN).then(() => true, () => false)
    const url = URL.createObjectURL((await store.blob(shown!))!)
    Object.assign(document.createElement('a'), { href: url, download: 'look.jpg' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    if (mineLook) await setWaiting({ key: mineLook.key, ids: mineLook.ids, names: mineLook.names, at: Date.now(), clip: true })
    if (!copied) throw new Error('The still is saved, but the clip prompt could not be copied.')
  })
  const dropClip = () => run('Deleting the clip', () => store.removeBlob(shown + ':turn'))
  return <>
    <header><h1>Try on</h1></header>
    {rival && mineLook && <div className="two" style={{ marginBottom: 14 }}>
      <Side id={mineLook.key} name={nameIn(mineLook, rival.mine)} /><Side id={rival.look.key} name={nameIn(rival.look, rival.theirs)} />
    </div>}
    <div className={`stage ${still || !on.length ? '' : 'pieces-only'}`} aria-live="polite" style={rival && { display: 'none' }}>
      {turn && !showStill ? <video key={turn} src={turn} autoPlay loop muted playsInline aria-label="You turning around in the selected outfit" onError={() => setError('This phone cannot play the clip.')} /> : still ? <img src={still} alt="You wearing the selected outfit" />
        : on.length ? <div className="board" data-n={on.length} style={boardRows(on)}>{inOrder(on.map(garment => ({ garment }))).map(({ garment: g }) =>
          <figure key={g.id} data-slot={g.slot} style={place(g, on)}><Tile g={g} /></figure>)}</div>
        : <p>Pick pieces below to build an outfit.</p>}
      {busy && <p className="busy" role="status">{busy}</p>}
    </div>
    {error && <p className="note bad" role="alert">{error}</p>}
    {setup.length > 0 && <p className="note">Try-on needs {setup.join(' and ')}. <button className="link" onClick={goSettings}>Open Settings</button></p>}
    {noPhoto.length > 0 && <p className="note">No photo yet: {noPhoto.map(g => g.name).join(', ')}.</p>}
    <div className="row" data-own>
      {sent && <button className="main" disabled={!!busy} onClick={paste}>Paste the picture</button>}
      {sent && <button disabled={!!busy} onClick={() => stillFile.current?.click()}>Choose the picture</button>}
      <button className={paid || sent ? '' : 'main'} disabled={blocked} onClick={handOff}>{sent ? 'Send again' : 'Send to Gemini'}</button>
      {!sent && <button disabled={!!busy || !on.length} onClick={paste}>Paste</button>}
      {!sent && <button disabled={!!busy || !on.length} onClick={() => stillFile.current?.click()}>Choose</button>}
      <input ref={stillFile} hidden type="file" accept="image/*" onChange={e => { bringStill(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={clipFile} hidden type="file" accept="video/*" onChange={e => { bringClip(e.target.files?.[0]); e.target.value = '' }} />
    </div>
    {sent ? <p className="fine">In Gemini, copy the finished picture, come back and tap Paste the picture. If you saved it instead, tap Choose the picture.</p>
      : !paid && <p className="fine">Sends your photos in order and copies the prompt. In Gemini, long press the message box and paste the text, then send. No API cost.</p>}
    {paid && <div className="row paid" data-own>
      <button className="main" disabled={blocked} onClick={make}>{still ? 'Make it again' : 'Dress me'}</button>
      {still && <button disabled={!!busy} onClick={spin}>{turn ? 'Film again, $0.42' : 'Turn around, $0.42'}</button>}
      <label className="inline">Size<select id="t-size" value={size} onChange={e => setSize(e.target.value as '1K' | '2K')}><option value="1K">1K, about $0.04</option><option value="2K">2K, about $0.06</option></select></label>
    </div>}
    <div className="row paid" data-own><button disabled={!on.length} onClick={() => copy(tryOnPrompt(Math.max(1, settings.personImageIds.length), inOrder(on.map(garment => ({ garment }))).map(x => x.garment)))
      .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }, () => setError('Could not copy.'))}>{copied ? 'Copied' : 'Copy prompt'}</button></div>
    {still && <section><h3>Turning clip</h3><div className="row" data-own>
      {turn && <button onClick={() => setShowStill(!showStill)}>{showStill ? 'Show the clip' : 'Show the still'}</button>}
      {!turn && <button disabled={!!busy} onClick={prepareClip}>Save still, copy prompt</button>}
      <button disabled={!!busy} onClick={() => clipFile.current?.click()}>{turn ? 'Replace the clip' : 'Add the clip'}</button>
      {turn && <button className="danger" disabled={!!busy} onClick={dropClip}>Delete the clip</button>}
    </div>{!turn && <p className="fine">Open <a href="https://labs.google/fx/tools/flow" target="_blank" rel="noreferrer" style={{ color: 'var(--clay)' }}>Google Flow</a>, add the still, paste the prompt and download the clip. It uses the Flow credits in your plan, not the API.</p>}</section>}
    <p className="fine">Shows style and colour, not size.</p>
    {others.length > 0 && <section><h3>Compare with</h3><div className="chips">
      {others.map(o => <button key={o.look.key} aria-pressed={o === rival} onClick={() => { setVersus(o === rival ? undefined : o.look.key); scrollTo(0, 0) }}>{nameIn(o.look, o.theirs)}</button>)}
    </div></section>}
    {ORDER.map(([slot, label]) => {
      const list = garments.filter(g => g.slot === slot)
      return list.length > 0 && <section key={slot}><h3>{label}</h3><div className="scroller">{list.map(g =>
        <button key={g.id} className="hang small" aria-pressed={wear.includes(g.id)} onClick={() => toggle(g)}><Pic g={g} /><span>{g.name}</span></button>)}</div></section>
    })}
    {looks.length > 0 && <section style={{ marginTop: 28 }}>
      <button aria-expanded={gallery} onClick={() => setGallery(!gallery)}>{gallery ? 'Hide saved looks' : `Saved looks (${looks.length})`}</button>
      {gallery && <div className="two" style={{ marginTop: 14 }}>{looks.map(l =>
        <Saved key={l.key + l.at} look={l} text={l.ids.map(id => nameIn(l, id)).join(', ')} onOpen={() => open(l)} onDelete={() => drop(l)} />)}</div>}
    </section>}
  </>
}
