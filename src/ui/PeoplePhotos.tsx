import { useRef, useState } from 'react'
import type { PersonRole, Settings } from '../types'
import { store } from '../store/store'
import { ROLES, people, spare, withPhoto } from '../tryon/people'
import { shrink } from '../vision/image'
import { SureButton, useBlobUrl } from './parts'
import './look/look.css'

const WHAT: Record<PersonRole, [string, string]> = {
  front: ['Front', 'Needed. Full body, facing the camera, arms a little away from the body.'],
  turned: ['Slightly turned', 'Full body, turned a little. Helps with body shape.'],
  face: ['Face', 'Close-up. Keeps your face right.'],
  back: ['Back', 'Full body from behind. Hair and shoulders for the back photo.'],
  left: ['Left side', 'You face the left edge of the picture. For turns with 4 photos.'],
  right: ['Right side', 'You face the right edge of the picture. For turns with 4 photos.'],
}

function Frame({ id, alt }: { id?: string; alt: string }) {
  const url = useBlobUrl(id)
  return <div className="frame">{id ? url && <img src={url} alt={alt} /> : 'Missing'}</div>
}

/** The inside of the "Photos of you" panel in Settings. One place per kind of photo. */
export function PeoplePhotos({ settings, save }: { settings: Settings; save: (s: Settings) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const target = useRef<PersonRole>('front')
  // Shrinking takes a moment, and settings may change meanwhile
  const latest = useRef(settings)
  latest.current = settings
  const [busy, setBusy] = useState<PersonRole>()
  const [error, setError] = useState('')
  const now = people(settings), extra = spare(settings), missing = ROLES.filter(r => !now[r])

  async function add(file: File) {
    const role = target.current
    setBusy(role); setError('')
    try {
      const id = await store.saveBlob(await shrink(file, 1600)), old = people(latest.current)[role]
      save(withPhoto(latest.current, role, id))
      if (old) await store.removeBlob(old)
    } catch (e) { setError((e as Error).message) } finally { setBusy(undefined) }
  }
  const drop = (id: string, role?: PersonRole) => {
    save(role ? withPhoto(settings, role) : { ...settings, personImageIds: settings.personImageIds.filter(x => x !== id) })
    store.removeBlob(id)
  }
  return <div className="people">
    <p>{missing.length ? `${ROLES.length - missing.length} of ${ROLES.length} added.` : 'All added.'} Plain, close-fitting clothes work best. The photos leave this device only for a try-on, or to your own Drive if you turn on sync.</p>
    <div className="you">{ROLES.map(role => {
      const id = now[role], [name, why] = WHAT[role]
      return <figure key={role}>
        <Frame id={id} alt={`You: ${name}`} />
        <figcaption>{name}<small>{why}</small></figcaption>
        <div className="row" data-own>
          <button className={role === 'front' && !id ? 'main' : ''} disabled={!!busy} aria-label={`${id ? 'Replace' : 'Add'}: ${name}`} onClick={() => { target.current = role; input.current?.click() }}>{busy === role ? 'Saving' : id ? 'Replace' : 'Add'}</button>
          {id && <SureButton sure="Sure?" onSure={() => drop(id, role)}>Remove</SureButton>}
        </div>
      </figure>
    })}</div>
    {now.front && <p className="fine">A new front photo starts new looks. The ones you have stay under Saved looks.</p>}
    {extra.length > 0 && <><h3>Without a place</h3><p className="fine">The app does not use these. Say what they show.</p>
      <div className="you">{extra.map(id => <figure key={id}>
        <Frame id={id} alt="Your photo" />
        {missing.length > 0 && <label>Shows<select value="" onChange={e => save(withPhoto(settings, e.target.value as PersonRole, id))}>
          <option value="" disabled>Choose</option>{missing.map(r => <option key={r} value={r}>{WHAT[r][0]}</option>)}</select></label>}
        <SureButton sure="Sure?" onSure={() => drop(id)}>Remove</SureButton>
      </figure>)}</div></>}
    {error && <p className="note bad" role="alert">{error}</p>}
    <input ref={input} hidden type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) add(f) }} />
  </div>
}
