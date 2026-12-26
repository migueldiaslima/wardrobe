import { useEffect, useRef, useState } from 'react'
import type { Occasion, Season } from '../types'
import { OCCASIONS } from '../engine/engine'
import { people } from '../tryon/people'
import { Segments } from './bits'
import { accent, type Rgb } from './colour'
import { pinsOf, rest, whole, type Shown } from './plan'
import { Stage, type Figure } from './stage'
import type { Cuts } from './useCuts'
import type { Day } from './useToday'
import type { Data } from './useWardrobe'
import { WARM } from './weather'

export const OCC: Record<Occasion, string> = { work: 'Work', casual: 'Casual', evening: 'Evening', sport: 'Sport' }
export const SEA: Record<Season, string> = { cold: 'Cold', warm: 'Warm' }
const HINT = 'Tap to turn, double tap for the pieces'

/** What the buttons above and below may ask of the stage. */
export interface TodayHandle { zoom: (week: boolean) => void; home: () => void; /** The colour of the room while another screen is in front */ lend: (colour?: Rgb) => void }

export function Today({ data, day, cuts, on, status, room, say, setMid, handle, go, panel, setPanel, zoomed, setZoomed, setFlow }: {
  data: Data; day: Day; cuts: Cuts; /** On screen */ on: boolean; status: string; room: React.RefObject<HTMLDivElement | null>; say: (text: string) => void
  setMid: (key?: string) => void; handle: React.RefObject<TodayHandle | null>; go: (at: 'settings' | 'photos') => void
  panel: boolean; setPanel: (open: boolean) => void; zoomed: boolean; setZoomed: (week: boolean) => void; setFlow: (fps: number, late: number) => void
}) {
  const { list, days, looks, mine, setMine, date, occasion, season } = day, { settings } = data
  const [mid, setMiddle] = useState<string>(), [pieces, setPieces] = useState(false), [knows, setKnows] = useState(false)
  const box = useRef<HTMLDivElement>(null), stage = useRef<Stage>(null), shownFor = useRef<object>(undefined)
  // The stage lives longer than one drawing of this component
  const now = useRef({ panel, pick: (_: number) => {}, say, setPanel })
  now.current = { panel, say, setPanel, pick: i => { const d = days[i]; setMine({ day: i, look: d?.look, occasion: d?.occasion, season: d?.season }); stage.current?.zoom(false) } }

  useEffect(() => {
    const s = stage.current = new Stage(box.current!, room.current!, {
      look: k => { setMiddle(k); setMid(k); setPieces(false) }, pieces: setPieces, zoom: z => { setZoomed(z); now.current.setPanel(false) }, moved: () => setKnows(true),
      day: i => now.current.pick(i), still: () => now.current.say('No turn for this outfit yet'), pace: setFlow,
      touch: () => { const was = now.current.panel; if (was) now.current.setPanel(false); return was },
    })
    handle.current = { zoom: z => s.zoom(z), lend: c => s.lend(c), home: () => { setMine({ day: 0 }); if (s.inWeek) s.zoom(false); s.first() } }
    return () => { s.destroy(); stage.current = null }
  }, [])

  const figure = (s: Shown): Figure[] => {
    const url = cuts.urls.get(s.key)
    return url ? [{ key: s.key, url, label: `You wearing ${s.items.map(g => g.name).join(', ')}`, accent: accent(s.main.color), pins: pinsOf(s.items).map(p => ({ ...p, name: whole(p.name) })), turn: cuts.turns.get(s.key) }] : []
  }
  const colours = settings.look ?? 'sand'
  useEffect(() => {
    const l = list.flatMap(figure), in_ = new Set(l.map(f => f.key)), seen = new Set<string>()
    // A look that comes twice in the week stands there twice
    const marks = days.map((d, i) => { const k = d.look?.key, again = !!k && seen.has(k); if (k) seen.add(k); return { d, i, key: again ? `${k}#${i}` : k, again } })
    const twice = marks.flatMap(m => (m.again ? figure(m.d.look!).map(f => ({ ...f, key: m.key!, turn: undefined })) : []))
    stage.current?.set({
      list: l, extra: [...looks.values()].filter(s => !in_.has(s.key)).flatMap(figure).concat(twice), colours, headline: date.toLocaleDateString('en-GB', { weekday: 'long' }),
      week: marks.map(({ d, i, key }) => ({ name: i ? d.date.toLocaleDateString('en-GB', { weekday: 'short' }) : 'Today', date: String(d.date.getDate()), key })),
    }, mine.look && in_.has(mine.look.key) && shownFor.current !== mine ? mine.look.key : undefined)
    if (l.length) shownFor.current = mine; else { setMiddle(undefined); setMid(undefined) }
  }, [list, days, cuts.urls, cuts.turns, colours, date])

  // Turns once by itself, so he sees that it can
  useEffect(() => {
    if (!on || knows || !mid || !cuts.turns.has(mid)) return
    const t = setInterval(() => { if (stage.current?.canSpin && !document.hidden) { stage.current.spin(); setKnows(true) } }, 700)
    return () => clearInterval(t)
  }, [on, knows, mid, cuts.turns])

  const middle = list.find(s => s.key === mid), turns = !!mid && cuts.turns.has(mid), me = people(settings).front
  const occasions = OCCASIONS.filter(o => settings.weights[o] || o === occasion)
  const hint = turns && !knows ? HINT : status
  return <section className={`view ${on ? 'on' : ''}`} inert={!on}>
    <div className="stage" ref={box} tabIndex={0} role="group" aria-label="Your outfits. Arrow keys change the outfit, Space turns, Enter shows the pieces." />
    <p className={`hint ${middle && !zoomed && !pieces && hint ? '' : 'hush'}`} role="status">{hint || HINT}</p>
    <div className={`cap ${zoomed || pieces ? 'hush' : ''} ${middle ? '' : 'empty'}`} aria-live="polite">
      {middle ? <><h1>{whole(middle.main.name)}</h1><p>{rest(middle)}</p></>
        : !data.loaded ? null
        : !me ? <><h1>No photo of you yet</h1><p>The outfits are shown on you. Add a photo from the front.</p><button className="pill strong" onClick={() => go('settings')}>Add a photo</button></>
        : !list.length ? <><h1>Nothing to show yet</h1><p>No photo of you in {occasion === 'evening' ? 'an' : 'a'} {OCC[occasion].toLowerCase()} outfit for {season} weather.</p><button className="pill strong" onClick={() => go('photos')}>Make photos</button></>
        : cuts.problem ? <><h1>That did not work</h1><p>{cuts.problem}</p></> : <><h1>One moment</h1><p>{status || 'Getting your looks ready'}</p></>}
    </div>
    {panel && <div className="drop glass left">
      <Segments label="Occasion" of={occasions.map(o => [o, OCC[o]])} value={occasion} set={o => setMine({ day: mine.day, season: mine.season, occasion: o })} />
      <Segments label="Weather" of={[['cold', 'Cold'], ['warm', 'Warm']]} value={season} set={s => setMine({ day: mine.day, occasion: mine.occasion, season: s })} />
      <p>{day.warmth !== undefined ? `Feels like ${Math.round(day.warmth)}° at most in ${day.city?.name}. Warm starts at ${WARM}°.` : day.city ? 'No forecast right now, so the month decides.' : 'The month decides. Add your city in Settings to use the forecast.'}</p>
    </div>}
  </section>
}
