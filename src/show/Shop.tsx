import { useCallback, useMemo, useState, type ReactNode } from 'react'
import type { Garment, Outfit, PurchaseReport } from '../types'
import type { Idea } from '../agent/ideas'
import { withTaste } from '../agent/advise'
import { evaluatePurchase, finished, openShirt, suggest, varied } from '../engine/engine'
import type { Look } from '../tryon/looks'
import { Compare } from '../ui/Compare'
import { SureButton } from '../ui/parts'
import { Mast, Meter, OnRing, PhotoButton, Piece, useWindow } from './bits'
import { Page } from './Page'
import { nameIn, whole } from './plan'
import { useAdvice, useTaste } from './useAdvice'
import type { Data } from './useWardrobe'

const WORD = { buy: 'Buy it', maybe: 'Maybe', skip: 'Skip it' }

export function Shop({ data, urls, onOpen, onIdea, onNew, onCompare }: { data: Data; urls: Map<string, string>; onOpen: (id: string) => void; onIdea: (id: string) => void; onNew: () => void; onCompare: () => void }) {
  const { candidates } = data, { H } = useWindow(), { made } = useAdvice(data)
  const next = made?.pick ? [made.pick, made.surprise, ...made.more].filter(a => !!a) : []
  const add = (f: FileList | null) => void data.addPhotos(f, 'candidate')
  return <Page at="shop">
    <header className="head shop"><Mast most={H * 0.3}>Buy it?</Mast><h1 className="sr">Should I buy it?</h1></header>
    <PhotoButton className={`lens ${data.shopping ? 'scan' : ''}`} label="Take or choose a photo of the piece" onPhotos={add} />
    <p className="under" role="status">{data.shopping ? 'Reading the photo' : 'Photo or screenshot of the piece'}</p>
    <div className="acts centre"><button className="pill glass" onClick={onNew}>Describe it</button>{candidates.length > 1 && <button className="pill glass" onClick={onCompare}>Compare</button>}</div>
    {candidates.length > 0 && <section className="rail seen"><h2>You looked at <span>{candidates.length}</span></h2>
      <div className="rack">{candidates.map(g => <button key={g.id} onClick={() => onOpen(g.id)}><Piece g={g} urls={urls} /><b>{g.name}</b></button>)}</div></section>}
    {next.length > 0 ? <section className="rail seen"><h2>Worth looking for</h2><Ideas of={next.map(a => a.idea)} onOpen={onIdea} /></section>
      : made && <p className="tell pad">Add a few tops, bottoms and shoes in Wardrobe first. Then this page tells you what is worth buying.</p>}
  </Page>
}

/** Pieces from the catalogue in a row, with what they usually cost. */
export function Ideas({ of, onOpen }: { of: Idea[]; onOpen: (id: string) => void }) {
  return <div className="rack">{of.map(i => <button key={i.id} onClick={() => onOpen(i.id)}><Piece g={i} urls={NONE} /><b>{i.name}</b><small>{euros(i.cost)}</small></button>)}</div>
}
export const euros = ([a, b]: [number, number]) => `${a} to ${b}\u00a0€`
const NONE = new Map<string, string>()

/** An outfit laid out flat, from the cutouts. */
export function Lay({ o, urls, mark }: { o: Outfit; urls: Map<string, string>; mark: string }) {
  return <figure className="lay"><div>{o.items.map(g => <span key={g.id} data-slot={g.slot} data-n={o.items.filter(x => x.slot !== 'bottom' && x.slot !== 'shoes').findIndex(x => x === g)}><Piece g={g} urls={urls} /></span>)}</div>
    <figcaption>{openShirt(o.items)?.id === mark ? 'Open over ' : ''}{o.items.filter(g => g.id !== mark).map(g => nameIn(g, o.items)).join(', ')}</figcaption></figure>
}

/** The same room as on the Today screen: something stands on the ring, the word behind it. */
export function useRoom() {
  const { W, H } = useWindow(), wide = W > H * 1.1, big = W >= 760
  const F = H - (wide ? 150 : big ? 400 : 358), fh = Math.max(120, Math.min(F - (big ? 150 : 122), W * 1.2)), fw = (fh * 800) / 1776, half = (wide ? W * 0.54 : W) / 2
  return { style: { '--floor': `${F}px`, '--fh': `${fh}px`, '--fw': `${fw}px` } as Record<`--${string}`, string>, F, fh, half, pad: wide ? W - half * 2 + 60 : undefined }
}
export function Room({ room: { F, fh, half, pad }, word, children }: { room: ReturnType<typeof useRoom>; word: string; children: ReactNode }) {
  return <div className="room"><Mast most={F * 0.4} pad={pad}>{word}</Mast><OnRing rx={fh * 0.27} ry={fh * 0.054} x={half} y={F - fh * 0.012} tall={fh}>{children}</OnRing></div>
}

export function Verdict({ data, g, look, urls, onBought, onDrop, onTry }: {
  data: Data; g: Garment; /** A photo of him with it */ look?: Look; urls: Map<string, string>; onBought: () => void; onDrop: () => void; onTry: (ids: string[]) => void
}) {
  const { owned, settings } = data, room = useRoom()
  const r = useMemo(() => evaluatePurchase(owned, g, settings.weights), [owned, g, settings.weights])
  const { said, taste } = useTaste(data), v = useMemo(() => withTaste(r, taste, said), [r, taste, said])
  // One with an open shirt among the first, when there is one: nobody thinks of it by himself
  const over = useMemo(() => {
    const l = r.over ? varied(r.over.outfits, 12) : [], open = r.over?.outfits.find(o => openShirt(o.items))
    return !open || l.slice(0, 3).some(o => openShirt(o.items)) ? l : [...l.slice(0, 1), open, ...l.slice(1).filter(o => o !== open)]
  }, [r])
  const best = useMemo(() => suggest(owned, settings.weights)[0], [owned, settings.weights])
  const shown = useMemo(() => varied(r.newOutfits, 12).map(o => finished(o, owned)), [r, owned])
  const small = r.after.total - r.before.total < 3
  const me = look && urls.get(look.key), share = Math.round(Math.min(1, r.efficiency) * 100)
  return <Page at={`verdict ${g.id}`} className={`verdict ${v.verdict}`} style={room.style}>
    <Room room={room} word={WORD[v.verdict]}>
      <div className={me ? 'on-me' : 'alone'} data-slot={g.slot}>{me ? <><i /><img src={me} alt={`You wearing ${g.name}`} /></> : <Piece g={g} urls={urls} />}</div>
    </Room>
    <div className="pad"><h1>{whole(g.name)}</h1><p>{v.reasons.join(' ')}</p>
      <div className="scale">{r.need ? `Newly covers ${r.need.fresh} of your ${r.need.total} winter outfits` : best ? `${share}% as useful as the best buy: ${best.label}` : 'How useful it is'}<Meter value={r.efficiency} label="Useful" /></div>
      <div className="acts"><button className="pill strong" onClick={onBought}>I bought it</button>
        {!me && r.newOutfits.length > 0 && <button className="pill glass" onClick={() => onTry((shown[0]?.items ?? [g]).map(x => x.id))}>See it on me</button>}
        <SureButton sure="Tap again to remove" onSure={onDrop}>Not for me</SureButton></div>
      <dl>{r.need ? <div><dt>Winter outfits</dt><dd>{r.need.suits} of {r.need.total}</dd></div> : <><div><dt>Different outfits</dt><dd>+{Math.round(r.different)}</dd></div><div><dt>Coverage</dt><dd>{r.before.total.toFixed(small ? 1 : 0)} to {r.after.total.toFixed(small ? 1 : 0)}</dd></div></>}
        <div><dt>Per outfit</dt><dd>{r.costPerOutfit ? r.costPerOutfit.toFixed(2) : 'No price'}</dd></div></dl></div>
    {shown.length > 0 && <section className="rail"><h2>{r.need ? 'Goes over' : 'Combinations'} <span>{r.newOutfits.length}</span></h2><div className="rack lays">{shown.map(o => <Lay key={o.items.map(x => x.id).join()} o={o} urls={urls} mark={g.id} />)}</div></section>}
    {over.length > 0 && <section className="rail"><h2>Over a layer <span>{r.over!.outfits.length}</span></h2><div className="rack lays">{over.map(o => <Lay key={o.items.map(x => x.id).join()} o={o} urls={urls} mark={g.id} />)}</div></section>}
  </Page>
}

export function CompareView({ data, urls, onOpen }: { data: Data; urls: Map<string, string>; onOpen: (id: string) => void }) {
  const { candidates, owned, settings } = data, { H } = useWindow()
  const { said, taste } = useTaste(data), see = useCallback((r: PurchaseReport) => withTaste(r, taste, said).verdict, [taste, said])
  const [picked, setPicked] = useState(() => candidates.slice(0, 3).map(g => g.id))
  const pieces = useMemo(() => candidates.filter(g => picked.includes(g.id)), [candidates, picked])
  return <Page at="compare">
    <header className="head low"><Mast most={H * 0.3}>Compare</Mast><h1 className="sr">Compare</h1></header>
    <div className="rack seen">{candidates.map(g => <button key={g.id} aria-pressed={picked.includes(g.id)} onClick={() => setPicked(picked.includes(g.id) ? picked.filter(x => x !== g.id) : [...picked, g.id].slice(-3))}><Piece g={g} urls={urls} /><b>{g.name}</b></button>)}</div>
    <div className="sheet"><Compare owned={owned} pieces={pieces} weights={settings.weights} onOpen={onOpen} onPrice={(g, price) => data.change(g.id, { price })} see={see} /></div>
  </Page>
}
