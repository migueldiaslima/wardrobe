import { useMemo } from 'react'
import type { Garment, Outfit, Slot } from '../types'
import { coatsOver, isHeavy, rankOwned, scoreWardrobe } from '../engine/engine'
import type { Look } from '../tryon/looks'
import { Mast, Meter, Piece, useWindow } from './bits'
import { Page } from './Page'
import { and, shortest, whole } from './plan'
import { OCC } from './Today'
import type { Data } from './useWardrobe'

const RAILS: [Slot, string][] = [['mid', 'Layers'], ['top', 'Tops'], ['bottom', 'Bottoms'], ['outer', 'Coats'], ['shoes', 'Shoes']]
export function Rail({ list, slot, urls, onOpen }: { list: Garment[]; slot?: Slot; urls: Map<string, string>; onOpen: (g: Garment) => void }) {
  return <div className="rack" data-slot={slot}>{list.map(g => <button key={g.id} aria-label={g.name} onClick={() => onOpen(g)}><Piece g={g} urls={urls} /></button>)}</div>
}

export function Wardrobe({ data, urls, onOpen }: { data: Data; urls: Map<string, string>; onOpen: (g: Garment) => void }) {
  const { owned, settings } = data, { W, H } = useWindow()
  const score = useMemo(() => scoreWardrobe(owned, settings.weights), [owned, settings.weights])
  const idle = useMemo(() => rankOwned(owned, settings.weights).filter(r => r.value < 0.5).slice(0, 3).map(r => r.garment), [owned, settings.weights])
  const n = Math.round(score.different), high = Math.max(140, Math.min(350, H * (W > H * 1.1 ? 0.33 : 0.25), W * 0.46))
  return <Page at="wardrobe" style={{ '--rh': `${high}px` }}>
    <header className="head"><Mast most={H * 0.3}>Wardrobe</Mast><h1 className="sr">Wardrobe</h1></header>
    {data.isDemo && <p className="tell pad">A sample wardrobe. Your first piece replaces it.</p>}
    {RAILS.map(([slot, label]) => {
      const list = owned.filter(g => g.slot === slot)
      return list.length > 0 && <section key={slot} className="rail"><Rail list={list} slot={slot} urls={urls} onOpen={onOpen} /><h2>{label} <span>{list.length}</span></h2></section>
    })}
    <section className="need">
      <h2>{shortest(score.contexts, settings.weights)}</h2>
      <p>You have {n} clearly different {n === 1 ? 'outfit' : 'outfits'}, from {score.outfitCount} {score.outfitCount === 1 ? 'combination' : 'combinations'}. Full means two weeks without wearing the same one twice.</p>
      {score.contexts.map(c => <div className="b" key={c.occasion + c.season}><span>{OCC[c.occasion]}, {c.season}</span><Meter value={c.coverage} label={`${OCC[c.occasion]} ${c.season}`} /><span>{Math.round(c.coverage * 100)}%</span></div>)}
    </section>
    {score.total > 0 && idle.length > 0 && <section className="rail idle"><Rail list={idle} urls={urls} onOpen={onOpen} /><h2>Adds almost nothing</h2><p className="pad">Without any one of these you could still wear nearly the same outfits.</p></section>}
  </Page>
}

/** One piece in front of the number of outfits it is in, and all photos of him wearing it. */
export function PieceView({ data, g, outfits, looks, urls, onLook, onPhotos }: {
  data: Data; g: Garment; outfits: Outfit[]; /** Looks with this piece that have a photo */ looks: Look[]; urls: Map<string, string>; onLook: (l: Look) => void; onPhotos: () => void
}) {
  const { W, H } = useWindow(), heavy = g.slot === 'outer' && isHeavy(g)
  const n = useMemo(() => (heavy ? outfits.filter(o => coatsOver(data.owned, o).some(c => c.id === g.id)) : outfits.filter(o => o.items.some(x => x.id === g.id))).length, [outfits, g, heavy])
  const total = outfits.length, missing = heavy ? 0 : n - looks.length
  return <section className="view on piece" data-slot={g.slot}>
    <div className="show"><Mast most={high => Math.max(80, (high - 84) / 0.8)} pad={W * (W > H * 1.1 ? 0.56 : 0.12)}>{String(n)}</Mast><Piece g={g} urls={urls} /></div>
    <div className="pad"><h1>{whole(g.name)}</h1>
      <p>{heavy ? `Goes over ${n} of your winter outfits. It is not counted as an outfit of its own.`
        : n ? `In ${n} of your ${total} outfits, for ${and(g.occasions.map(o => OCC[o].toLowerCase()))}, in ${and(g.seasons)} weather.` : 'In no outfit yet. Nothing you own goes well with it.'}</p></div>
    {looks.length > 0 && <div className="rack me">{looks.map(l => <button key={l.key} aria-label={`You wearing ${l.ids.map(id => data.all.find(x => x.id === id)?.name ?? l.names[id] ?? 'a removed piece').join(', ')}`} onClick={() => onLook(l)}>
      {urls.has(l.key) && <img src={urls.get(l.key)} alt="" draggable={false} decoding="async" loading="lazy" />}</button>)}</div>}
    {missing > 0 && <p className="pad more">{looks.length ? `${missing} more without a photo of you.` : 'No photo of you with it yet.'} <button className="text" onClick={onPhotos}>Make photos</button></p>}
  </section>
}
