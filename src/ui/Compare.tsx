import { useMemo } from 'react'
import type { Garment, Weights } from '../types'
import { evaluatePurchase } from '../engine/engine'
import { Pic } from './parts'
import { rankReports } from './rank'

export const VERDICT = { buy: 'Buy it', maybe: 'Think about it', skip: 'Skip it' }

export function Compare({ owned, pieces, weights, onOpen, onPrice }: {
  owned: Garment[]; pieces: Garment[]; weights: Weights; onOpen: (id: string) => void; onPrice: (g: Garment, price?: number) => void
}) {
  const ranked = useMemo(() => rankReports(pieces.map(c => evaluatePurchase(owned, c, weights))), [owned, pieces, weights])
  if (pieces.length < 2) return <p className="note">Pick two or three pieces above.</p>
  return <ol className="compare">{ranked.map((r, i) => <li key={r.candidate.id} className={`panel report ${r.verdict}`}>
    <div className="verdict"><button className="hang" onClick={() => onOpen(r.candidate.id)} aria-label={`Open ${r.candidate.name}`}><Pic g={r.candidate} /></button>
      <div className="grow"><h2>{i + 1}. {VERDICT[r.verdict]}</h2><p>{r.candidate.name}</p></div></div>
    <dl>
      <div><dt>Points</dt><dd>+{r.gain.toFixed(1)}</dd></div>
      <div><dt>New outfits</dt><dd>{r.newOutfits.length}</dd></div>
      <div><dt>Price per outfit</dt><dd>{r.costPerOutfit ? r.costPerOutfit.toFixed(2) : '-'}</dd></div>
    </dl>
    <label className="price">Price<input type="number" inputMode="decimal" min="0" step="0.01" value={r.candidate.price ?? ''}
      onChange={e => onPrice(r.candidate, e.target.value ? +e.target.value : undefined)} /></label>
  </li>)}</ol>
}
