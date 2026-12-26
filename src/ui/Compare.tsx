import { useMemo } from 'react'
import type { Garment, PurchaseReport, Weights } from '../types'
import { evaluatePurchase } from '../engine/engine'
import { Pic } from './parts'
import { rankReports } from './rank'

export const VERDICT = { buy: 'Buy it', maybe: 'Think about it', skip: 'Skip it' }

export function Compare({ owned, pieces, weights, onOpen, onPrice, see }: {
  owned: Garment[]; pieces: Garment[]; weights: Weights; onOpen: (id: string) => void; onPrice: (g: Garment, price?: number) => void
  /** Says the same as the page of the piece, his taste included */
  see?: (r: PurchaseReport) => PurchaseReport['verdict']
}) {
  const ranked = useMemo(() => rankReports(pieces.map(c => evaluatePurchase(owned, c, weights))).map(r => (see ? { ...r, verdict: see(r) } : r)), [owned, pieces, weights, see])
  if (pieces.length < 2) return <p className="note">Pick two or three pieces above.</p>
  return <ol className="compare">{ranked.map((r, i) => <li key={r.candidate.id} className={`panel report ${r.verdict}`}>
    <div className="verdict"><button className="hang" onClick={() => onOpen(r.candidate.id)} aria-label={`Open ${r.candidate.name}`}><Pic g={r.candidate} /></button>
      <div className="grow"><h2>{i + 1}. {VERDICT[r.verdict]}</h2><p>{r.candidate.name}</p></div></div>
    <dl>
      {r.need ? <div><dt>No coat yet</dt><dd>{r.need.fresh}</dd></div> : <div><dt>Points</dt><dd>+{r.gain.toFixed(1)}</dd></div>}
      <div><dt>{r.need ? 'Winter outfits' : 'Different outfits'}</dt><dd>{r.need ? `${r.need.suits} of ${r.need.total}` : `+${Math.round(r.different)}`}</dd></div>
      <div><dt>Per outfit</dt><dd>{r.costPerOutfit ? r.costPerOutfit.toFixed(2) : '-'}</dd></div>
    </dl>
    <label className="price">Price<input type="number" inputMode="decimal" min="0" step="0.01" value={r.candidate.price ?? ''}
      onChange={e => onPrice(r.candidate, e.target.value ? +e.target.value : undefined)} /></label>
  </li>)}</ol>
}
