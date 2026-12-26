import { useEffect, useRef, useState } from 'react'
import type { Garment, Occasion, Season } from '../types'
import { OCCASIONS, SEASONS, isHeavy } from '../engine/engine'
import { isSample, store } from '../store/store'
import { MAX_DETAILS, detailsToSave } from '../vision/details'
import { shrink } from '../vision/image'
import { KEEP } from '../vision/intake'
import { Pic, SureButton, cap } from './parts'
import './GarmentForm.css'

const SLOTS: [Garment['slot'], string][] = [['top', 'Top'], ['mid', 'Layer'], ['outer', 'Coat'], ['bottom', 'Bottom'], ['shoes', 'Shoes']]
const LEVELS: [number, string][] = [[1, 'Gym'], [2, 'Relaxed'], [2.5, 'Relaxed plus'], [3, 'Smart casual'], [3.5, 'Smart casual plus'], [4, 'Smart'], [5, 'Formal']]

export function GarmentForm({ value, note, title, saveLabel = 'Save', closeLabel = 'Cancel', onSave, onDelete, onClose }: {
  value: Garment; note?: string; title?: string; saveLabel?: string; closeLabel?: string; onSave: (g: Garment) => void; onDelete?: () => void; onClose: () => void
}) {
  const [g, setG] = useState(value)
  const [start] = useState(value)
  // Kept apart from the rest: no other field can wipe it, and details read while the form is open show up
  const [typed, setTyped] = useState<string>()
  // Another photo of the same piece. It is stored only when he saves, under a new name, so its cutout and the sync see a new picture
  const [photo, setPhoto] = useState<{ blob: Blob; url: string }>(), [problem, setProblem] = useState(''), [saving, setSaving] = useState(false)
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])
  const picker = useRef<HTMLInputElement>(null)
  async function pick(file?: File) {
    if (!file) return
    setProblem('')
    try { const blob = await shrink(file, KEEP); setPhoto({ blob, url: URL.createObjectURL(blob) }) } catch (e) { setProblem((e as Error).message) }
  }
  async function submit() {
    if (!ok || saving) return
    setSaving(true)
    const imageId = photo ? await store.saveBlob(photo.blob) : value.imageId
    onSave({ ...g, imageId, name: g.name.trim(), kind: g.kind.trim().toLowerCase() || 'garment', details: detailsToSave(typed, value.details) })
    if (photo && value.imageId) void store.removeBlob(value.imageId)
  }
  const ref = useRef<HTMLDialogElement>(null)
  // Focus the save button, so the phone keyboard does not open on the first field
  const primary = useRef<HTMLButtonElement>(null)
  useEffect(() => { ref.current?.showModal(); primary.current?.focus({ preventScroll: true }); ref.current?.scrollTo(0, 0) }, [])
  const up = (p: Partial<Garment>) => setG({ ...g, ...p })
  const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v])
  const ok = g.name.trim() && g.occasions.length && g.seasons.length
  return (
    // A tap beside the form closes it, unless something was changed
    <dialog ref={ref} onClick={e => { if (e.target === ref.current && g === start && typed === undefined && !photo) ref.current.close() }} onClose={onClose} aria-label={title ?? (g.name || 'New piece')}>
      <form onSubmit={e => { e.preventDefault(); void submit() }}>
        {title && <h2>{title}</h2>}
        <div className="form-top"><div className="form-pic"><div className="hang">{photo ? <img className="photo" src={photo.url} alt="The new photo" /> : <Pic g={g} />}</div>
          {!isSample(g.id) && <><button type="button" className="link" data-own onClick={() => picker.current?.click()}>{photo || value.imageId ? 'Change photo' : 'Add photo'}</button>
            <input ref={picker} id="g-photo" hidden type="file" accept="image/*" onChange={e => { void pick(e.target.files?.[0]); e.target.value = '' }} /></>}</div>
          <div className="grow">
            <label>Name<input id="g-name" value={g.name} onChange={e => up({ name: e.target.value })} required /></label>
            <label>Type<input id="g-kind" value={g.kind} placeholder="crew sweater" onChange={e => up({ kind: e.target.value })} /></label>
          </div>
        </div>
        {problem && <p className="bad" role="alert">{problem}</p>}
        {note && <p className="note">{note}</p>}
        <fieldset><legend>Where it goes</legend><div className="chips">{SLOTS.map(([v, l]) =>
          <button type="button" key={v} aria-pressed={g.slot === v} onClick={() => up({ slot: v })}>{l}</button>)}</div></fieldset>
        <div className="two">
          <label>Colour<input id="g-color" type="color" value={g.color} onChange={e => up({ color: e.target.value })} /></label>
          <label>Pattern<select id="g-pattern" value={g.pattern} onChange={e => up({ pattern: e.target.value as Garment['pattern'] })}>
            <option value="solid">Solid</option><option value="subtle">Subtle</option><option value="bold">Bold</option></select></label>
          <label>Dress level<select id="g-level" value={g.formality} onChange={e => up({ formality: +e.target.value })}>
            {(LEVELS.some(l => l[0] === g.formality) ? LEVELS : [...LEVELS, [g.formality, String(g.formality)] as [number, string]]).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label>Fit<select id="g-fit" value={g.fit ?? 'regular'} onChange={e => up({ fit: e.target.value as Garment['fit'] })}>
            <option value="slim">Slim</option><option value="regular">Regular</option><option value="loose">Loose</option></select></label>
          {g.slot === 'top' && <label>Fabric<select id="g-fabric" value={g.thin ? 'thin' : 'dense'} onChange={e => up({ thin: e.target.value === 'thin' || undefined })}>
            <option value="dense">Normal or dense</option><option value="thin">Thin</option></select></label>}
          {g.slot === 'outer' && <label>Coat type<select id="g-coat" value={isHeavy(g) ? 'heavy' : 'light'} onChange={e => up({ coat: e.target.value as Garment['coat'] })}>
            <option value="light">Light jacket</option><option value="heavy">Heavy coat</option></select></label>}
        </div>
        {(value.imageId || value.details !== undefined) && <div className="g-details">
          <label>Details for try-on<textarea id="g-details" aria-describedby="g-details-help" rows={3} maxLength={MAX_DETAILS}
            value={typed ?? value.details ?? ''} onChange={e => setTyped(e.target.value)} /></label>
          <small id="g-details-help">Cut, length, buttons, stripes, logos. In plain words.</small></div>}
        <fieldset><legend>Wear it for</legend><div className="chips">{OCCASIONS.map((o: Occasion) =>
          <button type="button" key={o} aria-pressed={g.occasions.includes(o)} onClick={() => up({ occasions: flip(g.occasions, o) })}>{cap(o)}</button>)}</div></fieldset>
        <fieldset><legend>Weather</legend><div className="chips">{SEASONS.map((s: Season) =>
          <button type="button" key={s} aria-pressed={g.seasons.includes(s)} onClick={() => up({ seasons: flip(g.seasons, s) })}>{cap(s)}</button>)}</div></fieldset>
        <label>Price, optional<input id="g-price" type="number" inputMode="decimal" min="0" step="0.01" value={g.price ?? ''} onChange={e => up({ price: e.target.value ? +e.target.value : undefined })} /></label>
        <div className="row actions"><button ref={primary} className="main grow" disabled={!ok || saving}>{saveLabel}</button>
          <button type="button" onClick={() => ref.current?.close()}>{closeLabel}</button>
          {onDelete && <SureButton onSure={onDelete}>Remove</SureButton>}</div>
      </form>
    </dialog>
  )
}
