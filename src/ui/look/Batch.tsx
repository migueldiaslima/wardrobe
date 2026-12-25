import { useMemo, useRef, useState } from 'react'
import type { Outfit, Settings } from '../../types'
import { store } from '../../store/store'
import { addBatch, batchText, libraryFiles, nextBatch } from '../../tryon/batch'
import { copy } from './ByHand'
import { saveFile } from './save'

const SIZES = [3, 10, 30, 100]

/** Many front photos through Flow, free. Made so that an assistant can do the steps in between. */
export function Batch({ outfits, settings, has }: { outfits: Outfit[]; settings: Settings; has: Set<string> }) {
  const [open, setOpen] = useState(false), [size, setSize] = useState(3), [list, setList] = useState(false)
  const [busy, setBusy] = useState(''), [msg, setMsg] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const batch = useMemo(() => (open ? nextBatch(outfits, settings, has, size) : []), [open, outfits, settings, has, size])
  const run = async (label: string, job: () => Promise<string>) => {
    setBusy(label); setMsg('')
    try { setMsg(await job()) } catch (e) { setMsg((e as Error).message) } finally { setBusy('') }
  }
  const library = () => run('Saving', async () => {
    const files = libraryFiles(outfits, settings), missing: string[] = []
    for (const [i, f] of files.entries()) {
      setBusy(`Saving ${i + 1} of ${files.length}`)
      const b = await store.blob(f.key)
      if (b) await saveFile(b, f.name); else missing.push(f.name)
    }
    return `${files.length - missing.length} photos are in Downloads.${missing.length ? ` Not on this device: ${missing.join(', ')}.` : ''}`
  })
  const add = (files: File[]) => run('Adding the photos', async () => {
    const r = await addBatch(files, outfits, settings)
    return [`${r.added} added.`, r.there && `${r.there} ${r.there === 1 ? 'was' : 'were'} there already.`, r.unknown.length && `No code in the name: ${r.unknown.join(', ')}.`,
      r.failed.length && `Could not read: ${r.failed.join(', ')}.`].filter(Boolean).join(' ')
  })
  return <div className="batch" data-own>
    <div className="row"><button className="main grow" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the free way' : 'Make a batch by hand, free'}</button></div>
    {open && <>
      <h3>1. Once: your photos into Flow</h3>
      <p className="fine">Saves your photos and clothes to Downloads. Add them all to one Flow project. After that, only new clothes.</p>
      <div className="row"><button disabled={!!busy} onClick={library}>Save the photos for Flow</button></div>
      <h3>2. Make the pictures</h3>
      <div className="chips" role="group" aria-label="Outfits in this batch">{SIZES.map(n => <button key={n} aria-pressed={size === n} onClick={() => setSize(n)}>{n} outfits</button>)}</div>
      <p className="fine">In Flow: Image, Nano Banana 3, 9:16, 2K, x1, agent off. Give each picture its name from the list, then download it.</p>
      <div className="row"><button aria-expanded={list} onClick={() => setList(!list)}>{list ? 'Hide the list' : 'Show the list'}</button>
        <button onClick={() => copy(batchText(batch)).then(() => setMsg('List copied.'), () => setMsg('Could not copy the list.'))}>Copy the list</button></div>
      {list && <pre className="batch-list">{batch.length ? batchText(batch) : 'Every outfit has a photo.'}</pre>}
      <h3>3. Bring them back</h3>
      <p className="fine">Pick all finished pictures at once. The app finds the outfit from the name.</p>
      <div className="row"><button disabled={!!busy} onClick={() => input.current?.click()}>Add finished photos</button></div>
      <input ref={input} hidden multiple type="file" accept="image/*" aria-label="Finished photos" onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) add(f) }} />
      {(busy || msg) && <p className="note" role="status">{busy || msg}</p>}
    </>}
  </div>
}
