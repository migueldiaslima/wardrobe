import { useState } from 'react'
import type { Pose, Settings } from '../../types'
import { TURNS, photoKey } from '../../tryon/parts'
import { PRICE, SECONDS, dollars, limitOf, type Lacking } from '../../tryon/spend'
import { POSES } from '../../tryon/texts'
import { cap } from '../parts'

export function NoteField({ value, set }: { value: string; set: (v: string) => void }) {
  return <label>What should change? Optional<input type="text" value={value} maxLength={200} placeholder="The loop is on the other leg" onChange={e => set(e.target.value)} /></label>
}

/** One tap makes the photo or the turn with Google credit. Every price is on its button. */
export function Paid({ settings, look, has, turn, spent, coat, blocked, onPhoto, onTurn, onClips }: {
  settings: Settings; /** Key of this outfit */ look: string; has: Set<string>; turn?: Lacking; spent: number; coat?: string; blocked: boolean
  onPhoto: (pose: Pose, note?: string) => void; onTurn: () => void; onClips: () => void
}) {
  const [redo, setRedo] = useState<Pose | 'turn'>()
  const [note, setNote] = useState('')
  const n = settings.turnPhotos ?? 2, first = !has.has(look), done = !!turn && !turn.legs.length
  const poses = TURNS[n].filter(p => has.has(photoKey(look, p)))
  const go = () => { if (redo === 'turn') onClips(); else if (redo) onPhoto(redo, note.trim() || undefined); setRedo(undefined); setNote('') }
  return <div className="paid">
    <div className="row" data-own>
      {first && <button className="main" disabled={blocked} onClick={() => onPhoto('front')}>{coat ? `Make it with the ${coat}` : 'Make the photo'}, {dollars(PRICE.photo)}</button>}
      {turn && !done && <button className={first ? '' : 'main'} disabled={blocked} onClick={onTurn}>{first ? 'Photo and turn' : 'Make the turn'}, {dollars(turn.usd)}</button>}
      {!first && <button disabled={blocked} aria-expanded={!!redo} onClick={() => setRedo(redo ? undefined : 'front')}>Make again</button>}
    </div>
    {redo && !first && <div className="redo">
      <div className="chips" role="group" aria-label="What to make again">
        {poses.map(p => <button key={p} aria-pressed={redo === p} onClick={() => setRedo(p)}>{cap(POSES[p])}</button>)}
        {done && <button aria-pressed={redo === 'turn'} onClick={() => setRedo('turn')}>Clips only</button>}
      </div>
      {redo !== 'turn' && <NoteField value={note} set={setNote} />}
      <p className="fine">{redo === 'front' ? 'A new front photo removes the other photos and the turn of this look.' : redo === 'turn' ? 'Removes the turn and films it again from the same photos.' : 'Removes the parts of the turn that show this photo.'}</p>
      <button className="main" disabled={blocked} onClick={go}>Make again, {dollars(redo === 'turn' ? n * SECONDS[n] * PRICE.second : PRICE.photo)}</button>
    </div>}
    <p className="fine credit">{dollars(spent)} of {dollars(limitOf(settings))} used this month.</p>
  </div>
}
