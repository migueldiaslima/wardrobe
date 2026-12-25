import { useEffect, useMemo, useState } from 'react'
import type { Garment, Occasion, Outfit, Season, Settings } from '../types'
import { OCCASIONS, SEASONS, coatsOver, outfitsFor, withCoat } from '../engine/engine'
import { onStoreChange } from '../store/store'
import { findLook } from '../tryon/make'
import { Pic, cap } from './parts'
import { bestToday, occasionFor, seasonFor, swaps } from './today'

/** The picture of you in this outfit, when one was made. */
function usePhoto(items: Garment[], settings: Settings): { url?: string; without?: Garment } {
  const [found, setFound] = useState<{ ids: string; url?: string; without?: Garment }>()
  const ids = items.map(g => g.id).join()
  useEffect(() => {
    let live = true, url: string | undefined, size = -1, timer = 0
    const load = () => findLook(items, settings).then(l => {
      const front = l?.photos.front
      if (!live || (front?.size ?? 0) === size) return
      size = front?.size ?? 0
      if (url) URL.revokeObjectURL(url)
      url = front && URL.createObjectURL(front)
      setFound({ ids, url, without: l?.without })
    }, () => {})
    load()
    // The preparation list may be making this one right now
    const off = onStoreChange(key => { if (key.startsWith('look:')) { clearTimeout(timer); timer = window.setTimeout(load, 500) } })
    return () => { live = false; off(); clearTimeout(timer); if (url) URL.revokeObjectURL(url) }
  }, [ids, settings])
  return found?.ids === ids ? found : {}
}

export function Outfits({ owned, settings, onTry }: { owned: Garment[]; settings: Settings; onTry: (ids: string[]) => void }) {
  const { weights } = settings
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
    {!best.length && <p className="note">No {occasion} outfit for {season} weather yet. It takes a top, a bottom and shoes{season === 'cold' ? ', plus a layer or light jacket' : ''} that go together.</p>}
    {best.map(o => <Look key={o.items.map(g => g.id).join()} first={o} all={all} owned={owned} settings={settings} onTry={onTry} />)}
  </>
}

function Look({ first, all, owned, settings, onTry }: { first: Outfit; all: Outfit[]; owned: Garment[]; settings: Settings; onTry: (ids: string[]) => void }) {
  const [o, setOutfit] = useState(first)
  const [coatId, setCoat] = useState<string>()
  const [slot, setSlot] = useState<number>()
  // The coat goes over the finished outfit: the one you picked if it still suits, else the best one
  const coats = coatsOver(owned, o)
  const coat = coats.find(c => c.id === coatId) ?? coats[0]
  const { items } = withCoat(o, coat)
  const { url: photo, without } = usePhoto(items, settings)
  const tapped = slot === undefined ? undefined : items[slot]
  const options: { g: Garment; pick: () => void }[] = !tapped ? []
    : tapped === coat ? coats.filter(c => c !== coat).map(c => ({ g: c, pick: () => setCoat(c.id) }))
    : swaps(all, o, o.items.indexOf(tapped)).map(x => ({ g: x.items.find(g => !o.items.includes(g))!, pick: () => setOutfit(x) }))
  return <section className={`panel look ${photo ? 'worn' : ''}`}>
    {photo && <button className="me" onClick={() => onTry(items.map(g => g.id))}><img src={photo} alt="You in this outfit. Opens Try on" /></button>}
    <div className="pieces">{items.map((g, i) =>
      <button key={i} className="hang" aria-pressed={slot === i} aria-label={`Swap ${g.name}`} onClick={() => setSlot(slot === i ? undefined : i)}>
        <Pic g={g} /><span>{g.name}</span></button>)}</div>
    {tapped && (options.length
      ? <><h3>Swap {tapped.name}</h3><div className="scroller">{options.map(x =>
          <button key={x.g.id} className="hang small" onClick={() => { x.pick(); setSlot(undefined) }}>
            <Pic g={x.g} /><span>{x.g.name}</span></button>)}</div></>
      : <p className="fine">Nothing else goes with the other pieces.</p>)}
    <div className="row"><button className="main grow" onClick={() => onTry(items.map(g => g.id))}>{photo ? 'Open' : 'Try it on'}</button></div>
    {slot === undefined && <p className="fine">{photo && without ? `Photo without the ${without.kind || 'coat'}. ` : ''}Tap a piece to swap it.</p>}
  </section>
}
