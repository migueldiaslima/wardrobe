import { useEffect, useRef, useState } from 'react'
import { store } from '../../store/store'
import type { FlowFile, FlowStep } from '../../tryon/flow'
import { pastedPicture, saveLeg, savePhoto, setWaiting, waitingLook, type Names, type Waiting } from '../../tryon/looks'
import { useBlobUrl } from '../parts'
import { NoteField } from './Paid'

export const copy = (text: string) => navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error('No clipboard'))

/** Phones can hand photos to another app. Elsewhere they are downloaded instead. */
const canShare = () => !!navigator.canShare?.({ files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] })

function Thumb({ file, onSave }: { file: FlowFile; onSave: () => void }) {
  const url = useBlobUrl(file.key)
  return <button className="thumb" onClick={onSave} aria-label={`Download ${file.name}, ${file.label}`}>{url ? <img src={url} alt="" /> : <span className="gone">Missing</span>}<span>{file.name}</span></button>
}

async function fileOf(f: FlowFile): Promise<File> {
  const b = await store.blob(f.key)
  if (!b) throw new Error(`This photo is not on this device: ${f.label}.`)
  return new File([b], f.name, { type: b.type || 'image/jpeg' })
}
async function download(f: FlowFile) {
  const url = URL.createObjectURL(await fileOf(f))
  Object.assign(document.createElement('a'), { href: url, download: f.name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export function ByHand({ steps, look, ids, names, waiting, busy, run }: {
  steps: FlowStep[]; /** Key of this outfit */ look: string; ids: string[]; names: Names; waiting?: Waiting; busy: string
  run: (label: string, job: () => Promise<void>) => void
}) {
  const sent = waiting?.key === look ? steps.find(s => (waiting.clip ? s.leg?.join() === waiting.leg?.join() : s.pose === (waiting.pose ?? 'front')))?.id : undefined
  const next = steps.find(s => !s.done && !s.needs)?.id
  // undefined = follow the work, '' = all closed
  const [chosen, setChosen] = useState<string>()
  useEffect(() => setChosen(undefined), [look, next])
  const open = chosen ?? sent ?? next
  const left = steps.filter(s => !s.done).length
  return <section className="panel hand">
    <h2>By hand, free</h2>
    <p>{left ? `${left} of ${steps.length} steps left. Each step makes one file. The app saves it, so you can stop and go on another day.` : 'All steps are done. Open one to make it again.'}</p>
    <ol>{steps.map((s, i) => <li key={s.id} data-done={s.done || undefined}>
      <button className="head" aria-expanded={open === s.id} disabled={!!s.needs && !s.done} onClick={() => setChosen(open === s.id ? '' : s.id)}>
        <b>{i + 1}</b><span>{s.title}<small>{s.done ? 'Done' : s.needs ?? 'To do'}</small></span></button>
      {open === s.id && <Step step={s} sent={sent === s.id} look={look} ids={ids} names={names} busy={busy} run={run} />}
    </li>)}</ol>
  </section>
}

function Step({ step: s, sent, look, ids, names, busy, run }: {
  step: FlowStep; sent: boolean; look: string; ids: string[]; names: Names; busy: string; run: (label: string, job: () => Promise<void>) => void
}) {
  const [note, setNote] = useState('')
  const [copied, setCopied] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const text = s.text(note), share = canShare(), off = !!busy
  const wait = () => setWaiting({ key: look, ids, names, at: Date.now(), ...(s.leg ? { clip: true, leg: s.leg } : { pose: s.pose }) })

  /** Hands all photos of this step to another app. Gemini takes the text along, Flow gets it from the clipboard. */
  const send = (withText: boolean) => run('Opening the share menu', async () => {
    const files = await Promise.all(s.files.map(fileOf))
    const got = await copy(text).then(() => true, () => false)
    const before = await waitingLook()
    await wait()
    if (!share) {
      if (withText) throw new Error(`This browser cannot share photos. Tap each photo to download it, attach them in Gemini${got ? ' and paste the text, it is copied' : ''}.`)
      for (const f of s.files) await download(f)
      return
    }
    try { await navigator.share(withText ? { files, text } : { files }) } catch (e) {
      await setWaiting(before)
      if ((e as Error).name !== 'AbortError') throw e
    }
  })
  /** All photos of this step to the Downloads folder, and the text to the clipboard. Flow's website takes them from there. */
  const grab = () => run('Saving the photos', async () => {
    const got = await copy(text).then(() => true, () => false)
    for (const f of s.files) await download(f)
    await wait()
    if (!got) throw new Error('The photos are saved, but the text could not be copied. Tap Copy the text.')
  })
  const take = (f: Blob) => s.leg ? saveLeg(f, look, s.leg) : savePhoto(f, look, s.pose!, names)
  const save = (f: FlowFile) => run('Saving the photo', async () => { await download(f); await wait() })
  const copyButton = <button disabled={off} onClick={() => copy(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }, () => run('', async () => { throw new Error('Could not copy the text.') }))}>{copied ? 'Copied' : 'Copy the text'}</button>
  return <div className="step">
    <p>{s.makes}</p>
    {s.done && s.pose && <><p className="fine">{s.pose === 'front' ? 'A new front photo removes the other photos and the turn of this look.' : 'A new photo removes the clips that show the old one.'}</p><NoteField value={note} set={setNote} /></>}
    {s.pose === 'front' && <h3>Option A: Google Flow, sharpest</h3>}
    <p className="fine">1. Open <a href="https://flow.google.com/" target="_blank" rel="noreferrer">Google Flow</a> and pick:</p>
    <ul className="pick">{s.pick.map(p => <li key={p}>{p}</li>)}</ul>
    {s.leg ? <>
      <p className="fine">2. Download both photos. In Flow, the first is the start frame and the second the end frame. This also copies the text. Use the Flow website, not its app.</p>
      <div className="thumbs two">{s.files.map((f, i) => <figure key={f.key}><b>{i ? 'End frame' : 'Start frame'}</b><Thumb file={f} onSave={() => save(f)} /></figure>)}</div>
      <div className="row" data-own><button className={sent ? '' : 'main'} disabled={off} onClick={grab}>Download both photos</button>{copyButton}</div>
      <p className="fine">3. Paste the text and make the clip.</p>
    </> : <>
      <p className="fine">2. Download these photos and add them in Flow. This also copies the text. Tap a photo to download only that one.</p>
      <div className="thumbs scroller" data-own>{s.files.map(f => <Thumb key={f.name} file={f} onSave={() => save(f)} />)}</div>
      <div className="row" data-own><button className={sent ? '' : 'main'} disabled={off} onClick={grab}>Download the photos</button>{copyButton}
        {share && <button disabled={off} onClick={() => send(false)}>Share instead</button>}</div>
      <p className="fine">3. Paste the text and make the picture.</p>
      {s.pose === 'front' && <>
        <h3>Option B: Gemini app, quicker</h3>
        <p className="fine">Takes the same photos and the text. In Gemini, paste the text if it is missing, then send.</p>
        <div className="row" data-own><button disabled={off} onClick={() => send(true)}>Send to Gemini</button></div>
      </>}
    </>}
    <h3>Bring it back</h3>
    <div className="row" data-own>
      <button className={sent || s.leg ? 'main' : ''} disabled={off} onClick={() => input.current?.click()}>{s.leg ? 'Add the clip' : 'Add the result'}</button>
      {s.pose && <button disabled={off} onClick={() => run('Saving the picture', async () => take(await pastedPicture()))}>Paste the picture</button>}
    </div>
    <p className="fine">{s.leg ? 'Download the clip in Flow and add it here. The app cuts it into frames, which takes a few seconds.' : 'Download the picture and add it here. Or copy it there and paste it here. Or share it to Wardrobe.'}</p>
    {off && <p className="note" role="status">{busy}</p>}
    <input ref={input} hidden type="file" accept={s.leg ? 'video/*' : 'image/*'} onChange={e => {
      const f = e.target.files?.[0]; e.target.value = ''
      if (f) run(s.leg ? 'Cutting the clip into frames' : 'Saving the picture', () => take(f))
    }} />
  </div>
}
