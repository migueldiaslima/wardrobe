import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Garment, Settings } from '../types'
import { flowSteps } from '../tryon/flow'
import { deleteLook, lookKey, rivals, type Look } from '../tryon/looks'
import { makePhoto, makeTurn, remakeTurn } from '../tryon/make'
import { making } from '../tryon/making'
import { people } from '../tryon/people'
import { SLOTS } from './look/Board'
import { ByHand } from './look/ByHand'
import { Gallery, Side } from './look/Gallery'
import { Paid } from './look/Paid'
import { SaveFiles } from './look/SaveFiles'
import { Stage } from './look/Stage'
import { openShirt } from '../engine/engine'
import { useLook } from './look/useLook'
import { Pic } from './parts'
import './look/look.css'

export function TryOn({ garments, settings, wear, setWear, goSettings }: {
  garments: Garment[]; settings: Settings; wear: string[]; setWear: (ids: string[]) => void; goSettings: () => void
}) {
  const { busy, error } = useSyncExternalStore(making.subscribe, making.get)
  const on = useMemo(() => garments.filter(g => wear.includes(g.id)), [garments, wear])
  // A look opened from the gallery stays on screen even if a piece or a photo of you was removed since.
  const [opened, setOpened] = useState<{ key: string; wear: string }>()
  const pinned = opened?.wear === wear.join() ? opened.key : undefined
  const { look, has, turn, spent, waiting, looks, refresh } = useLook(on, settings, pinned)
  // Undefined = open only while something sent from here is on its way back
  const [byHand, setByHand] = useState<boolean>()
  const [versus, setVersus] = useState<string>()
  // Back from another app after Android closed this one: show the outfit that was sent.
  useEffect(() => { if (waiting && !wear.length) setWear(waiting.ids) }, [waiting])
  const alert = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (error) alert.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, [error])
  // Another outfit, not merely back from another tab
  const before = useRef(wear)
  useEffect(() => { if (before.current !== wear) { before.current = wear; making.clear() } }, [wear])

  const me = people(settings).front
  const mine = me && on.length ? lookKey(me, on.map(g => g.id)) : ''
  const names = Object.fromEntries(on.map(g => [g.id, g.name]))
  const noPhoto = on.filter(g => !g.imageId)
  const paid = !!settings.allowPaid && !!settings.geminiKey
  const steps = useMemo(() => flowSteps(on, settings, has), [on, settings, has])
  const showHand = byHand ?? (!!waiting && waiting.key === mine)
  const coat = look?.without && (look.without.kind && look.without.kind !== 'garment' ? look.without.kind : 'coat')

  const handLabel = coat ? `Make it with the ${coat} by hand, free` : !has.has(mine) ? 'Make it by hand, free'
    : steps.some(s => !s.done) ? 'Make the turn by hand, free' : 'Make again by hand, free'

  const shown = looks.find(l => l.key === look?.key)
  const others = shown ? rivals(shown, looks) : []
  const rival = others.find(o => o.look.key === versus)
  const nameIn = (l: Look, id: string) => garments.find(g => g.id === id)?.name ?? l.names[id] ?? 'Removed piece'

  const run = (label: string, job: (say: (text: string) => void) => Promise<void>) => making.run(label, job).finally(refresh)
  /** The new picture is the one to look at, not an older one opened from the gallery. */
  const make = (label: string, job: (say: (text: string) => void) => Promise<void>) => run(label, async say => { setOpened(undefined); scrollTo(0, 0); await job(say) })
  const open = (l: Look) => {
    const ids = l.ids.filter(id => garments.some(g => g.id === id))
    setOpened({ key: l.key, wear: ids.join() }); setWear(ids); setVersus(undefined); scrollTo(0, 0)
  }
  const drop = (l: Look) => run('Deleting', async () => { await deleteLook(l.key); if (opened?.key === l.key) setOpened(undefined) })
  const toggle = (g: Garment) => setWear(wear.includes(g.id) ? wear.filter(x => x !== g.id)
    // A shirt may go open over a t-shirt, everything else replaces what was there
    : [...wear.filter(id => { const x = garments.find(y => y.id === id); return x?.slot !== g.slot || (!!x && !!openShirt([x, g])) }), g.id])

  return <>
    <header><h1>Try on</h1></header>
    {rival && shown ? <div className="two figure">
      <Side id={shown.key} name={nameIn(shown, rival.mine)} /><Side id={rival.look.key} name={nameIn(rival.look, rival.theirs)} />
    </div> : <Stage look={look} on={on} busy={busy} />}
    {coat && <p className="note">Shown without the {coat}.</p>}
    {look && !rival && <SaveFiles look={look} busy={!!busy} run={run} />}
    {error && <p ref={alert} className="note bad" role="alert">{error}</p>}
    {!me && <p className="note">Try-on needs a photo of you from the front. <button className="link" onClick={goSettings}>Open Settings</button></p>}
    {noPhoto.length > 0 && <p className="note">No photo yet: {noPhoto.map(g => g.name).join(', ')}.</p>}
    {mine && !noPhoto.length && <>
      {paid && <Paid key={mine} settings={settings} look={mine} has={has} turn={turn} spent={spent} coat={coat} blocked={!!busy}
        onPhoto={(pose, note) => make('Making the photo, usually under a minute', () => makePhoto(on, pose, settings, note))}
        onTurn={() => make('Starting', say => makeTurn(on, settings, say))}
        onClips={() => make('Starting', say => remakeTurn(on, settings, say))} />}
      <div className="row" data-own><button className={paid || showHand || !steps.some(s => !s.done) ? '' : 'main'} aria-expanded={showHand} onClick={() => setByHand(!showHand)}>
        {showHand ? 'Hide the steps' : handLabel}</button></div>
      {showHand && <ByHand key={`hand ${mine}`} steps={steps} look={mine} ids={on.map(g => g.id)} names={names} waiting={waiting} busy={busy}
        run={(label, job) => run(label, async () => { await job(); setOpened(undefined) })} />}
    </>}
    <p className="fine">Shows style and colour, not size.</p>
    {others.length > 0 && <section><h3>Compare with</h3><div className="chips">
      {others.map(o => <button key={o.look.key} aria-pressed={o === rival} onClick={() => { setVersus(o === rival ? undefined : o.look.key); scrollTo(0, 0) }}>{nameIn(o.look, o.theirs)}</button>)}
    </div></section>}
    {SLOTS.map(([slot, label]) => {
      const list = garments.filter(g => g.slot === slot)
      return list.length > 0 && <section key={slot}><h3>{label}</h3><div className="scroller">{list.map(g =>
        <button key={g.id} className="hang small" aria-pressed={wear.includes(g.id)} onClick={() => toggle(g)}><Pic g={g} /><span>{g.name}</span></button>)}</div></section>
    })}
    <Gallery looks={looks} nameIn={nameIn} onOpen={open} onDelete={drop} />
  </>
}
