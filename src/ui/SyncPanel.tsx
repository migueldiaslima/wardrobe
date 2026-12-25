import { useEffect, useState } from 'react'
import type { Sync } from '../sync/useSync'
import type { RemoteFile } from '../sync/drive'
import { SureButton } from './parts'

/** One line on every screen while sync is on, and the question when two devices disagree. */
export function SyncLine({ sync }: { sync: Sync }) {
  if (sync.conflicts.length) {
    const n = sync.conflicts.length
    return <div className="panel ask" role="alert">
      <h2>Which version is right?</h2>
      <p>{n === 1 ? 'This is' : `These ${n} are`} different here and in Drive: {sync.conflicts.slice(0, 6).join(', ')}{n > 6 ? ` and ${n - 6} more` : ''}. Everything else is combined.</p>
      <div className="row"><button className="main grow" disabled={sync.busy} onClick={() => sync.choose('here')}>Keep this device</button>
        <button className="grow" disabled={sync.busy} onClick={() => sync.choose('drive')}>Keep Drive</button></div>
    </div>
  }
  if (!sync.on || !sync.message) return null
  return <p className={`syncline ${sync.problem ? 'bad' : ''}`} role="status">{sync.message}</p>
}

export function SyncPanel({ sync }: { sync: Sync }) {
  const [old, setOld] = useState<RemoteFile[]>()
  const [msg, setMsg] = useState('')
  useEffect(() => { sync.warm() }, [])
  if (!sync.available) return null
  return <section className="panel"><h2>Sync</h2>
    <p>Keeps your phone and computer the same through a private folder in your own Google Drive. It holds your pieces, photos of you, try-on pictures and clips. The Gemini key never leaves this device.</p>
    {!sync.on ? <button className="main" data-own onClick={sync.connect}>Connect Google Drive</button> : <>
      <div className="row"><button className="main" data-own disabled={sync.busy} onClick={sync.now}>Sync now</button>
        <button data-own disabled={sync.busy} onClick={() => sync.versions().then(v => { setOld(v.slice(1)); setMsg(v.length > 1 ? '' : 'There is only one version so far.') }, e => setMsg((e as Error).message))}>Older versions</button>
        <button data-own disabled={sync.busy} onClick={() => sync.disconnect(false)}>Turn off here</button></div>
      {old && old.length > 0 && <ul className="versions">{old.map(f => <li key={f.id}><span>{new Date(f.createdTime).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
        <SureButton sure="Tap again to go back" onSure={() => { setOld(undefined); sync.goBack(f) }}>Go back to this</SureButton></li>)}</ul>}
      <SureButton sure="Tap again to delete the copy" onSure={() => sync.disconnect(true)}>Delete the copy in Drive</SureButton>
    </>}
    {(msg || sync.message) && <p className={sync.problem ? 'bad' : ''} role="status">{msg || sync.message}</p>}
  </section>
}
