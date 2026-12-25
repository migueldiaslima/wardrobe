import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Garment, Outfit, Settings } from '../types'
import { onStoreChange, store } from '../store/store'
import { people } from '../tryon/people'
import { FIRST, currentPlan, feed, preparer, type Plan } from '../tryon/prepare'
import { PRICE, dollars, limitOf, spent } from '../tryon/spend'
import { Batch } from './look/Batch'
import { Bar } from './parts'
import './look/look.css'

/** Makes looks ahead of time. `outfits` comes in the order worth making. Changing tabs does not stop it. */
export function Prepare({ garments, outfits, settings }: { garments: Garment[]; outfits: Outfit[]; settings: Settings }) {
  const state = useSyncExternalStore(preparer.subscribe, preparer.get)
  const [plan, setPlan] = useState<Plan>()
  const [usd, setUsd] = useState(0)
  const [has, setHas] = useState<Set<string>>(new Set())
  useEffect(() => {
    feed(outfits)
    let live = true, timer = 0
    const load = () => Promise.all([currentPlan(settings), spent(), store.looks()]).then(([p, s, l]) => { if (live) { setPlan(p); setUsd(s); setHas(new Set(l)) } }, () => undefined)
    load()
    const off = onStoreChange(key => { if (/^(look|tryon):/.test(key)) timer ||= window.setTimeout(() => { timer = 0; load() }, 400) })
    return () => { live = false; off(); clearTimeout(timer) }
  }, [outfits, garments, settings, state.running])

  const allowed = !!settings.allowPaid && !!settings.geminiKey, me = people(settings).front
  const limit = limitOf(settings), left = Math.max(0, limit - usd)
  if (!plan) return null
  return <section className="panel prepare">
    <h2>Prepare looks</h2>
    <p>A photo of you in every outfit, then turns of the best {FIRST}.</p>
    {!me ? <p className="note">Add a photo of you from the front in Settings first.</p>
      : !plan.total ? <p className="note">No outfits to prepare yet.{plan.waiting > 0 && ' Every piece needs a photo.'}</p>
      : <>
        <div className="list-count"><span>{plan.done} of {plan.total} done</span><span>{dollars(usd)} of {dollars(limit)} this month</span></div>
        <Bar value={plan.done / plan.total} label="Looks done" />
        {state.running && state.job && <div className="making" role="status"><b>{state.pausing ? 'Pausing after this step' : state.step}</b><small>{state.job.pieces.map(g => g.name).join(', ')}</small></div>}
        {state.message && !state.running && <p className={`note ${/^Stopped/.test(state.message) ? 'bad' : ''}`} role="status">{state.message}</p>}
        {!state.running && <Batch outfits={outfits} settings={settings} has={has} />}
        {plan.todo.length > 0 && <div className="row" data-own>
          {state.running && !state.pausing ? <button className="main grow" onClick={preparer.pause}>Pause</button>
            : <button className="grow" disabled={!allowed} onClick={preparer.start}>{state.pausing ? 'Keep going' : 'Start with credit'}</button>}
        </div>}
        {!allowed ? <p className="fine">Starting with credit needs paid try-on and a key in Settings.</p>
          : plan.todo.length > 0 && <p className="fine">What is left costs about {dollars(plan.usd)}. {left < PRICE.photo ? 'The limit of this month is used up. Raise it in Settings to go on.'
            : `${plan.usd > left ? `It stops when the ${dollars(left)} left of this month's limit is used. ` : ''}Keep the app on screen while it runs.`}</p>}
        {plan.waiting > 0 && <p className="fine">{plan.waiting} {plan.waiting === 1 ? 'outfit waits' : 'outfits wait'} for a photo of a piece.</p>}
      </>}
  </section>
}
