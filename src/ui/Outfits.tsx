import { useMemo, useState } from 'react'
import type { Garment, Occasion, Outfit, Season, Weights } from '../types'
import { OCCASIONS, SEASONS, outfitsFor } from '../engine/engine'
import { Pic, cap } from './parts'
import { bestToday, occasionFor, seasonFor, swaps } from './today'

export function Outfits({ owned, weights, onTry }: { owned: Garment[]; weights: Weights; onTry: (ids: string[]) => void }) {
  const now = new Date()
  const [occasion, setOccasion] = useState<Occasion>(() => occasionFor(now, weights))
  const [season, setSeason] = useState<Season>(() => seasonFor(now))
  const all = useMemo(() => outfitsFor(owned, occasion, season), [owned, occasion, season])
  const best = useMemo(() => bestToday(all, now.toDateString()), [all])
  return <>
    <header>
      <h1>What to wear</h1>
      <div className="chips" role="group" aria-label="Occasion">{OCCASIONS.map(o =>
        <button key={o} aria-pressed={o === occasion} onClick={() => setOccasion(o)}>{cap(o)}</button>)}</div>
      <div className="chips" role="group" aria-label="Weather">{SEASONS.map(s =>
        <button key={s} aria-pressed={s === season} onClick={() => setSeason(s)}>{cap(s)}</button>)}</div>
    </header>
    {!best.length && <p className="note">No {occasion} outfit for {season} weather yet. It takes a top, a bottom and shoes{season === 'cold' ? ', plus a layer or coat' : ''} that go together.</p>}
    {best.map(o => <Look key={o.items.map(g => g.id).join()} first={o} all={all} onTry={onTry} />)}
  </>
}

function Look({ first, all, onTry }: { first: Outfit; all: Outfit[]; onTry: (ids: string[]) => void }) {
  const [o, setOutfit] = useState(first)
  const [slot, setSlot] = useState<number>()
  const options = slot === undefined ? [] : swaps(all, o, slot)
  return <section className="panel look">
    <div className="pieces">{o.items.map((g, i) =>
      <button key={i} className="hang" aria-pressed={slot === i} aria-label={`Swap ${g.name}`} onClick={() => setSlot(slot === i ? undefined : i)}>
        <Pic g={g} /><span>{g.name}</span></button>)}</div>
    {slot !== undefined && (options.length
      ? <><h3>Swap {o.items[slot].name}</h3><div className="scroller">{options.map(x =>
          <button key={x.items[slot].id} className="hang small" onClick={() => { setOutfit(x); setSlot(undefined) }}>
            <Pic g={x.items[slot]} /><span>{x.items[slot].name}</span></button>)}</div></>
      : <p className="fine">Nothing else goes with the other pieces.</p>)}
    <div className="row"><button className="main grow" onClick={() => onTry(o.items.map(g => g.id))}>Try it on</button></div>
    {slot === undefined && <p className="fine">Tap a piece to swap it.</p>}
  </section>
}
