import { useEffect, useMemo, useRef, useState } from 'react'
import type { City, Garment, Occasion, Season, Settings } from '../types'
import { OCCASIONS } from '../engine/engine'
import { store } from '../store/store'
import { cutOut, madeWith, sweep } from '../cutout'
import { savedLooks } from '../tryon/looks'
import { people } from '../tryon/people'
import { occasionFor } from '../ui/today'
import { accent } from './colour'
import { lineUp, pinsOf, rest, week, whole, type Shown } from './plan'
import { Stage, type Figure } from './stage'
import { useCuts } from './useCuts'
import { WARM, dayKey, findCity, forecast, seasonOn, type Forecast } from './weather'
import './show.css'

const OCC: Record<Occasion, string> = { work: 'Work', casual: 'Casual', evening: 'Evening', sport: 'Sport' }
const SEA: Record<Season, string> = { cold: 'Cold', warm: 'Warm' }
const NONE: never[] = [], HINT = 'Tap to turn, double tap for the pieces'

function Segments<T extends string>({ label, of, value, set }: { label: string; of: [T, string][]; value: T; set: (v: T) => void }) {
  return <div className="seg" role="group" aria-label={label}>{of.map(([k, t]) => <button key={k} aria-pressed={k === value} onClick={() => set(k)}>{t}</button>)}</div>
}

/** The city he types. Several places may have that name, so he picks one. */
function CityField({ city, set }: { city?: City; set: (c?: City) => void }) {
  const [text, setText] = useState(''), [found, setFound] = useState<Awaited<ReturnType<typeof findCity>>>(), [msg, setMsg] = useState('')
  if (city) return <div className="split"><span>{city.name}</span><button className="flat" onClick={() => set(undefined)}>Change</button></div>
  return <form onSubmit={async e => {
    e.preventDefault(); setMsg('Looking'); setFound(undefined)
    try { const r = await findCity(text); setFound(r); setMsg(r.length ? '' : 'No city with this name.') } catch (err) { setMsg((err as Error).message) }
  }}>
    <div className="split"><input id="city" type="text" value={text} placeholder="Your city" autoComplete="off" aria-label="Your city" onChange={e => setText(e.target.value)} /><button className="flat">Find</button></div>
    {found?.map(c => <button type="button" className="place" key={`${c.lat},${c.lon}`} onClick={() => set({ name: c.name, lat: c.lat, lon: c.lon })}>{c.name}<small>{c.where}</small></button>)}
    {msg && <p role="status">{msg}</p>}
  </form>
}

/** Cuts one photo out twice, the second time against the clock: the first also loads the model. */
function SpeedTest({ look }: { look: string }) {
  const [msg, setMsg] = useState('')
  return <><button className="flat" disabled={msg === 'Testing'} onClick={async () => {
    setMsg('Testing')
    try {
      const photo = await store.blob(look)
      if (!photo) return setMsg('')
      await cutOut('person', photo)
      const t = performance.now()
      await cutOut('person', photo)
      setMsg(`${((performance.now() - t) / 1000).toFixed(1)} s for one photo. ${madeWith}.`)
    } catch (e) { setMsg((e as Error).message) }
  }}>{msg === 'Testing' ? 'Testing' : 'Test the speed'}</button>{msg && msg !== 'Testing' && <p role="status">{msg}</p>}</>
}

export function Show() {
  const [garments, setGarments] = useState<Garment[]>()
  const [settings, setSettings] = useState<Settings>()
  const [has, setHas] = useState<Set<string>>(new Set())
  const [every, setEvery] = useState<string[]>(NONE)
  const [today, setToday] = useState(() => new Date())
  const [sky, setSky] = useState<Forecast>()
  /** What he chose by hand, for the day on screen */
  const [mine, setMine] = useState<{ occasion?: Occasion; season?: Season; day: number; look?: Shown }>({ day: 0 })
  const [panel, setPanel] = useState<'' | 'day' | 'set'>('')
  const [zoomed, setZoomed] = useState(false), [pieces, setPieces] = useState(false), [knows, setKnows] = useState(false), [mid, setMid] = useState<string>()
  const [toast, setToast] = useState('')
  const room = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), stage = useRef<Stage>(null)

  useEffect(() => {
    Promise.all([store.garments(), store.settings(), store.looks(), savedLooks()]).then(([g, s, keys, looks]) => {
      setGarments(g ?? []); setSettings(s); setHas(new Set(keys))
      const me = people(s).front
      // Only looks made with the photo of him that is in use
      setEvery(looks.filter(l => l.people === me && keys.includes(l.key)).map(l => l.key))
      void sweep(new Set([...keys, ...(g ?? []).flatMap(x => (x.imageId ? [x.imageId] : []))]))
    })
    // Open since yesterday
    const seen = () => { if (!document.hidden) setToday(d => (dayKey(d) === dayKey(new Date()) ? d : new Date())) }
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [])
  const city = settings?.city
  useEffect(() => {
    let live = true
    setSky(undefined)
    if (city) void forecast(city).then(f => { if (live) setSky(f) })
    return () => { live = false }
  }, [city?.lat, city?.lon, dayKey(today)])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2800); return () => clearTimeout(t) }, [toast])

  const owned = useMemo(() => (garments ?? NONE).filter(g => g.status === 'owned'), [garments])
  const date = useMemo(() => new Date(today.getFullYear(), today.getMonth(), today.getDate() + mine.day), [today, mine.day])
  const occasion = mine.occasion ?? (settings ? occasionFor(date, settings.weights) : 'work'), season = mine.season ?? seasonOn(date, sky)

  const list = useMemo(() => {
    if (!settings) return NONE
    const l = lineUp(owned, settings, has, occasion, season, date)
    // The look of the day he tapped in the week stands in the middle
    return mine.look ? [mine.look, ...l.filter(s => s.key !== mine.look!.key)].slice(0, 9) : l
  }, [owned, settings, has, occasion, season, date, mine.look])
  const days = useMemo(() => {
    if (!settings) return NONE
    const o = occasionFor(today, settings.weights)
    return week(owned, settings, has, settings.weights, today, d => seasonOn(d, sky), lineUp(owned, settings, has, o, seasonOn(today, sky), today, 1)[0])
  }, [owned, settings, has, today, sky])

  const looks = useMemo(() => new Map([...days.flatMap(d => (d.look ? [d.look] : [])), ...list].map(s => [s.key, s])), [days, list])
  // A turn is only loaded once he stands still for a moment
  const [stands, setStands] = useState<string>()
  useEffect(() => { const t = setTimeout(() => setStands(mid), 450); return () => clearTimeout(t) }, [mid])
  const cuts = useCuts(every, [...looks.keys()], stands)

  useEffect(() => {
    const s = stage.current = new Stage(box.current!, room.current!, {
      look: k => { setMid(k); setPieces(false) },
      pieces: setPieces, zoom: z => { setZoomed(z); setPanel('') }, moved: () => setKnows(true),
      day: i => pick.current(i), still: () => setToast('No turn for this outfit yet'), pace: (fps, late) => { flow.current = { fps, late } },
      touch: () => { let was = false; setPanel(p => { was = !!p; return '' }); return was || !!panelNow.current },
    })
    return () => { s.destroy(); stage.current = null }
  }, [])
  const flow = useRef<{ fps: number; late: number }>(undefined), panelNow = useRef('')
  panelNow.current = panel
  const pick = useRef((_: number) => {})
  pick.current = i => { setMine({ day: i, look: days[i]?.look, occasion: days[i]?.occasion, season: days[i]?.season }); stage.current?.zoom(false) }

  const figure = (s: Shown): Figure[] => {
    const url = cuts.urls.get(s.key)
    return url ? [{ key: s.key, url, label: `You wearing ${s.items.map(g => g.name).join(', ')}`, accent: accent(s.main.color), pins: pinsOf(s.items).map(p => ({ ...p, name: whole(p.name) })), turn: cuts.turns.get(s.key) }] : []
  }
  const colours = settings?.look ?? 'sand'
  useEffect(() => {
    const l = list.flatMap(figure), in_ = new Set(l.map(f => f.key)), seen = new Set<string>()
    // A look that comes twice in the week stands there twice
    const marks = days.map((d, i) => { const k = d.look?.key, again = !!k && seen.has(k); if (k) seen.add(k); return { d, i, key: again ? `${k}#${i}` : k, again } })
    const twice = marks.flatMap(m => (m.again ? figure(m.d.look!).map(f => ({ ...f, key: m.key!, turn: undefined })) : []))
    stage.current?.set({
      list: l, extra: [...looks.values()].filter(s => !in_.has(s.key)).flatMap(figure).concat(twice), colours,
      headline: date.toLocaleDateString('en-GB', { weekday: 'long' }),
      week: marks.map(({ d, i, key }) => ({ name: i ? d.date.toLocaleDateString('en-GB', { weekday: 'short' }) : 'Today', date: String(d.date.getDate()), key })),
    }, mine.look && in_.has(mine.look.key) && shownFor.current !== mine ? mine.look.key : undefined)
    if (l.length) shownFor.current = mine
    if (!l.length) setMid(undefined)
  }, [list, days, cuts.urls, cuts.turns, colours, date])
  const shownFor = useRef<object>(undefined)

  // Turns once by itself, so he sees that it can
  useEffect(() => {
    if (knows || !mid || !cuts.turns.has(mid)) return
    const t = setInterval(() => { if (stage.current?.canSpin && !document.hidden) { stage.current.spin(); setKnows(true) } }, 700)
    return () => clearInterval(t)
  }, [knows, mid, cuts.turns])

  const save = async (p: Partial<Settings>) => { const s = { ...(await store.settings()), ...p }; await store.saveSettings(s); setSettings(s) }
  const middle = list.find(s => s.key === mid), turns = !!mid && cuts.turns.has(mid), me = settings && people(settings).front
  const warmth = sky?.days[dayKey(date)]
  const left = cuts.total - cuts.done
  const status = !settings || !garments ? '' : cuts.making === 'look' ? `Cutting you out of the photos, ${cuts.done} of ${cuts.total}` : cuts.making === 'turn' ? `Preparing the turn, ${Math.round(cuts.part * 100)}%` : ''
  const occasions = settings ? OCCASIONS.filter(o => settings.weights[o] || o === occasion) : OCCASIONS

  return <div className="show" ref={room} data-colours={colours}>
    <div className="light" /><div className="floor" />
    <div className="stage" ref={box} tabIndex={0} role="group" aria-label="Your outfits. Arrow keys change the outfit, Space turns, Enter shows the pieces." />
    <p className={`hint ${middle && !zoomed && !pieces && (status || (turns && !knows)) ? '' : 'hush'}`} role="status">{turns && !knows ? HINT : status || HINT}</p>
    <div className={`cap ${zoomed || pieces ? 'hush' : ''}`} aria-live="polite">
      {middle ? <><h1>{whole(middle.main.name)}</h1><p>{rest(middle)}</p></>
        : garments && settings && (!me ? <><h1>No photo of you yet</h1><p>Add one in the Settings of the current app.</p></>
          : !list.length ? <><h1>Nothing to show yet</h1><p>No photo of you in {occasion === 'evening' ? 'an' : 'a'} {OCC[occasion].toLowerCase()} outfit for {season} weather.</p></>
          : cuts.problem ? <><h1>That did not work</h1><p>{cuts.problem}</p></> : <><h1>One moment</h1><p>{status || 'Getting your looks ready'}</p></>)}
    </div>
    <div className="top">
      <button className="glass" style={{ visibility: zoomed ? 'hidden' : undefined }} aria-expanded={panel === 'day'} onClick={() => setPanel(panel === 'day' ? '' : 'day')}>{OCC[occasion]}, {SEA[season].toLowerCase()}</button>
      <button className="glass" onClick={() => stage.current?.zoom(!zoomed)}>{zoomed ? 'Back' : 'Week'}</button>
      <button className="glass gear" aria-label="Settings" aria-expanded={panel === 'set'} onClick={() => setPanel(panel === 'set' ? '' : 'set')}><svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 7h7M16 7h3M3 15h3M12 15h7" /><circle cx="13" cy="7" r="2.6" /><circle cx="9" cy="15" r="2.6" /></svg></button>
    </div>
    {panel === 'day' && <div className="panel glass left">
      <Segments label="Occasion" of={occasions.map(o => [o, OCC[o]])} value={occasion} set={o => setMine({ day: mine.day, season: mine.season, occasion: o })} />
      <Segments label="Weather" of={[['cold', 'Cold'], ['warm', 'Warm']]} value={season} set={s => setMine({ day: mine.day, occasion: mine.occasion, season: s })} />
      <p>{warmth !== undefined ? `Feels like ${Math.round(warmth)}° at most in ${city?.name}. Warm starts at ${WARM}°.` : city ? 'No forecast right now, so the month decides.' : 'The month decides. Add your city in Settings to use the forecast.'}</p>
    </div>}
    {panel === 'set' && settings && <div className="panel glass right">
      <h2>Colours</h2><Segments label="Colours" of={[['sand', 'Sand'], ['outfit', 'From the outfit']]} value={colours} set={look => save({ look })} />
      <h2>City for the forecast</h2><CityField key={city?.name ?? ''} city={city} set={c => { setMine({ day: mine.day }); save({ city: c }) }} />
      <p>Sends only the city. Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo.com</a></p>
      <h2>This device</h2><p>{left > 0 && cuts.making ? `${cuts.done} of ${cuts.total} looks cut out` : `All ${cuts.done} looks cut out`}{cuts.pace ? `, ${(cuts.pace / 1000).toFixed(1)} s each` : ''}.{cuts.making === 'turn' ? ` ${status}.` : cuts.turnTime ? ` The last turn took ${Math.round(cuts.turnTime / 1000)} s.` : ''}{cuts.how ? ` ${cuts.how}.` : ''}{flow.current ? ` Last movement: ${flow.current.fps} frames per second, ${Math.round(100 * flow.current.late)}% late.` : ''}{cuts.problem && ` ${cuts.problem}`}</p>
      {mid && <SpeedTest look={mid} />}
      <a className="flat wide" href="./">Open the current app</a>
    </div>}
    <div className="bar">
      <nav className="glass"><button aria-current="page" onClick={() => { setPanel(''); setMine({ day: 0 }); if (zoomed) stage.current?.zoom(false); stage.current?.first() }}>Today</button>
        <button onClick={() => setToast('Comes next. The current app still has it')}>Wardrobe</button><button onClick={() => setToast('Comes next. The current app still has it')}>Shop</button></nav>
      <button className="glass ask" onClick={() => setToast('Keeps this place for the fashion agent')}>Ask</button>
    </div>
    <p className={`glass say ${toast ? '' : 'hush'}`} role="status">{toast}</p>
  </div>
}
