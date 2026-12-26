import { useMemo, useState } from 'react'
import type { Garment, Outfit } from '../types'
import { differentText, evaluatePurchase, finished, suggest, varied } from '../engine/engine'
import type { Look } from '../tryon/looks'
import { Compare } from '../ui/Compare'
import { GarmentArt } from '../ui/GarmentArt'
import { SureButton, cap } from '../ui/parts'
import { Mast, Meter, OnRing, PhotoButton, Piece, useWindow } from './bits'
import { Page } from './Page'
import { whole } from './plan'
import type { Data } from './useWardrobe'

const WORD = { buy: 'Buy it', maybe: 'Maybe', skip: 'Skip it' }

export function Shop({ data, urls, onOpen, onNew, onCompare }: { data: Data; urls: Map<string, string>; onOpen: (id: string) => void; onNew: () => void; onCompare: () => void }) {
  const { owned, candidates, settings } = data, { H } = useWindow()
  const next = useMemo(() => suggest(owned, settings.weights), [owned, settings.weights])
  const add = (f: FileList | null) => void data.addPhotos(f, 'candidate')
  return <Page at="shop">
    <header className="head shop"><Mast most={H * 0.3}>Buy it?</Mast><h1 className="sr">Should I buy it?</h1></header>
    <PhotoButton className={`lens ${data.shopping ? 'scan' : ''}`} label="Take or choose a photo of the piece" onPhotos={add} />
    <p className="under" role="status">{data.shopping ? 'Reading the photo' : 'Photo or screenshot of the piece'}</p>
    <div className="acts centre"><button className="pill glass" onClick={onNew}>Describe it</button>{candidates.length > 1 && <button className="pill glass" onClick={onCompare}>Compare</button>}</div>
    {candidates.length > 0 && <section className="rail seen"><h2>You looked at <span>{candidates.length}</span></h2>
      <div className="rack">{candidates.map(g => <button key={g.id} onClick={() => onOpen(g.id)}><Piece g={g} urls={urls} /><b>{g.name}</b></button>)}</div></section>}
    {next.length > 0 ? <section className="rail"><h2>Worth looking for</h2>
      <div className="rack wants">{next.map(s => <div className="want" key={s.label}><GarmentArt g={s.candidate} /><b>{cap(s.label)}</b>
        <span>{s.need ? `Newly covers ${s.need.fresh} of ${s.need.total} winter outfits` : `${Math.round(s.different) ? cap(differentText(s.different)).replace('clearly different', 'more') : 'A little more variety'}, mostly ${s.helps}`}</span></div>)}</div></section>
      : <p className="tell pad">Add a few tops, bottoms and shoes in Wardrobe first. Then this page tells you what is worth buying.</p>}
  </Page>
}

/** An outfit laid out flat, from the cutouts. */
function Lay({ o, urls, mark }: { o: Outfit; urls: Map<string, string>; mark: string }) {
  return <figure className="lay"><div>{o.items.map(g => <span key={g.id} data-slot={g.slot} data-n={o.items.filter(x => x.slot !== 'bottom' && x.slot !== 'shoes').findIndex(x => x === g)}><Piece g={g} urls={urls} /></span>)}</div>
    <figcaption>{o.items.filter(g => g.id !== mark).map(g => g.name).join(', ')}</figcaption></figure>
}

export function Verdict({ data, g, look, urls, onBought, onDrop, onTry }: {
  data: Data; g: Garment; /** A photo of him with it */ look?: Look; urls: Map<string, string>; onBought: () => void; onDrop: () => void; onTry: (ids: string[]) => void
}) {
  const { owned, settings } = data, { W, H } = useWindow(), wide = W > H * 1.1, big = W >= 760
  const r = useMemo(() => evaluatePurchase(owned, g, settings.weights), [owned, g, settings.weights])
  const best = useMemo(() => suggest(owned, settings.weights)[0], [owned, settings.weights])
  const shown = useMemo(() => varied(r.newOutfits, 12).map(o => finished(o, owned)), [r, owned])
  const me = look && urls.get(look.key), share = Math.round(Math.min(1, r.efficiency) * 100)
  // The same room as on the Today screen: he stands on the ring, the word behind him
  const F = H - (wide ? 150 : big ? 400 : 358), fh = Math.max(120, Math.min(F - (big ? 150 : 122), W * 1.2)), fw = (fh * 800) / 1776, half = (wide ? W * 0.54 : W) / 2
  return <Page at={`verdict ${g.id}`} className={`verdict ${r.verdict}`} style={{ '--floor': `${F}px`, '--fh': `${fh}px`, '--fw': `${fw}px` }}>
    <div className="room"><Mast most={F * 0.4} pad={wide ? W - half * 2 + 60 : undefined}>{WORD[r.verdict]}</Mast>
      <OnRing rx={fh * 0.27} ry={fh * 0.054} x={half} y={F - fh * 0.012} tall={fh}>
        <div className={me ? 'on-me' : 'alone'} data-slot={g.slot}>{me ? <><i /><img src={me} alt={`You wearing ${g.name}`} /></> : <Piece g={g} urls={urls} />}</div>
      </OnRing></div>
    <div className="pad"><h1>{whole(g.name)}</h1><p>{r.reasons.join(' ')}</p>
      <div className="scale">{r.need ? `Newly covers ${r.need.fresh} of your ${r.need.total} winter outfits` : best ? `${share}% as useful as the best buy: ${best.label}` : 'How useful it is'}<Meter value={r.efficiency} label="Useful" /></div>
      <div className="acts"><button className="pill strong" onClick={onBought}>I bought it</button>
        {!me && r.newOutfits.length > 0 && <button className="pill glass" onClick={() => onTry((shown[0]?.items ?? [g]).map(x => x.id))}>See it on me</button>}
        <SureButton sure="Tap again to remove" onSure={onDrop}>Not for me</SureButton></div>
      <dl>{r.need ? <div><dt>Winter outfits</dt><dd>{r.need.suits} of {r.need.total}</dd></div> : <><div><dt>Different outfits</dt><dd>+{Math.round(r.different)}</dd></div><div><dt>Coverage</dt><dd>{Math.round(r.before.total)} to {Math.round(r.after.total)}</dd></div></>}
        <div><dt>Per outfit</dt><dd>{r.costPerOutfit ? r.costPerOutfit.toFixed(2) : 'No price'}</dd></div></dl></div>
    {shown.length > 0 && <section className="rail"><h2>{r.need ? 'Goes over' : 'Combinations'} <span>{r.newOutfits.length}</span></h2><div className="rack lays">{shown.map(o => <Lay key={o.items.map(x => x.id).join()} o={o} urls={urls} mark={g.id} />)}</div></section>}
  </Page>
}

export function CompareView({ data, urls, onOpen }: { data: Data; urls: Map<string, string>; onOpen: (id: string) => void }) {
  const { candidates, owned, settings } = data, { H } = useWindow()
  const [picked, setPicked] = useState(() => candidates.slice(0, 3).map(g => g.id))
  const pieces = useMemo(() => candidates.filter(g => picked.includes(g.id)), [candidates, picked])
  return <Page at="compare">
    <header className="head low"><Mast most={H * 0.3}>Compare</Mast><h1 className="sr">Compare</h1></header>
    <div className="rack seen">{candidates.map(g => <button key={g.id} aria-pressed={picked.includes(g.id)} onClick={() => setPicked(picked.includes(g.id) ? picked.filter(x => x !== g.id) : [...picked, g.id].slice(-3))}><Piece g={g} urls={urls} /><b>{g.name}</b></button>)}</div>
    <div className="sheet"><Compare owned={owned} pieces={pieces} weights={settings.weights} onOpen={onOpen} onPrice={(g, price) => data.change(g.id, { price })} /></div>
  </Page>
}
