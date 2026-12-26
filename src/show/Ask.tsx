import { useEffect, useMemo, useRef, useState, type PointerEvent as Touch } from 'react'
import { ADVICE, nextCard, planned, wordsOfCard, type Advice, type Card } from '../agent/advise'
import { ideaOf, type Idea } from '../agent/ideas'
import { inWords, learn, refreshed, wordsOf, type Answers, type Taste, type Why } from '../agent/taste'
import type { Look } from '../tryon/looks'
import { SureButton } from '../ui/parts'
import { Meter, PhotoButton, Piece } from './bits'
import { Page, forget } from './Page'
import { whole } from './plan'
import { Ideas, Lay, Room, euros, useRoom } from './Shop'
import { useAdvice } from './useAdvice'
import type { Data } from './useWardrobe'

const WHY: [Why, string][] = [['colour', 'Colour'], ['fabric', 'Fabric'], ['piece', 'Kind of piece'], ['much', 'Too much'], ['plain', 'Too plain'], ['own', 'I own one']]
const WHY_LOOK: [Why, string][] = [['colour', 'Colours together'], ['piece', 'One piece over the other'], ['much', 'Too much'], ['plain', 'Too plain']]
const SHOPS: [string, (i: Idea) => string | false][] = [
  ['Zara', i => `https://www.zara.com/pt/en/search?searchTerm=${encodeURIComponent(i.search)}&section=MAN`],
  ['Vinted', i => `https://www.vinted.pt/catalog?search_text=${encodeURIComponent(i.search)}&price_to=${i.cost[1]}&currency=EUR`],
  ['Nude Project', i => i.style === 'street' && `https://nude-project.com/search?q=${encodeURIComponent(i.kind)}`],
]
const small = (s: string) => s[0].toLowerCase() + s.slice(1)
const list = (l: string[]) => (l.length < 2 ? l[0] ?? '' : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`)

export interface AskProps { data: Data; urls: Map<string, string>; /** His own outfits with a finished cutout */ looks: Look[]; id?: string; go: (at: 'ask' | 'wardrobe', id?: string) => void; back: () => void; say: (t: string) => void; /** Is there a surprise further down? */ setSurprise: (on: boolean) => void }

export function Ask(p: AskProps) {
  const { data, id } = p, given = Object.values(data.answers).some(a => !a.off)
  if (id === 'cards') return <Cards {...p} />
  if (id?.startsWith('idea:') && ideaOf(id)) return <Advised key={id} {...p} only={ideaOf(id)} />
  return given || id === 'now' ? <Advised {...p} /> : <Start {...p} />
}

function Start({ data, go }: AskProps) {
  const room = useRoom(), shown = ['forest-green-cable-knit-sweater', 'burgundy-corduroy-overshirt', 'tan-suede-jacket'].map(s => ideaOf(`idea:${s}`)).filter((i): i is Idea => !!i)
  return <Page at="ask" className="verdict" style={room.style}>
    <Room room={room} word="Ask"><div className="alone fan">{shown.map(i => <Piece key={i.id} g={i} urls={NONE} />)}</div></Room>
    <div className="pad"><h1>What should I buy next?</h1>
      <p>{data.owned.length < 3 ? 'Add your clothes in Wardrobe first, then this page can advise you.' : `Show me your taste first: ${ADVICE.cards} cards, about 2 minutes. Say yes to what you would wear.`}</p>
      <div className="acts">{data.owned.length < 3 ? <button className="pill strong" onClick={() => go('wardrobe')}>Open Wardrobe</button>
        : <><button className="pill strong" onClick={() => go('ask', 'cards')}>Start the cards</button><button className="pill glass" onClick={() => go('ask', 'now')}>Advice without cards</button></>}</div></div>
  </Page>
}
const NONE = new Map<string, string>()

/** Cards to say yes or no to. The next one is always what the taste is least sure about. */
function Cards({ data, urls, looks, go, back }: AskProps) {
  const { owned, answers, settings } = data
  const given = Object.values(answers).filter(a => !a.off).length, start = useRef(given), goal = start.current < ADVICE.cards - 4 ? ADVICE.cards - start.current : 10, done = given - start.current
  const last = useRef<string[]>([]), [before, setBefore] = useState<{ card: Card; yes: boolean | null; why?: Why }>()
  const draw = (known: Answers, also?: Card) => nextCard(owned, settings.weights, looks, also ? { ...known, [also.id]: { yes: null, words: {}, at: 0 } } : known, learn(refreshed(known, data.all)), [...last.current, ...(also ? [also.id] : [])].slice(-4))
  // The card on top and the one under it, so its pictures are there in time
  const [pile, setPile] = useState<Card[]>(() => { const a = draw(answers), b = a && draw(answers, a); return [a, b].filter((c): c is Card => !!c) })
  const [gone, setGone] = useState<{ card: Card; to: number }>()
  useEffect(() => { if (!gone) return; const t = setTimeout(() => setGone(undefined), 320); return () => clearTimeout(t) }, [gone])
  const [top, next] = pile

  function say(yes: boolean | null, to = yes === null ? 0 : yes ? 1 : -1) {
    if (!top || done >= goal) return
    const a = { yes, words: wordsOfCard(top) }
    data.answer(top.id, a)
    last.current = [...last.current, top.id].slice(-6)
    setBefore({ card: top, yes }); setGone({ card: top, to })
    if (done + 1 >= goal || !next) { forget('ask'); return void setTimeout(back, 260) }
    const known: Answers = { ...answers, [top.id]: { ...a, at: 1 } }
    setPile([next, draw(known, next)].filter((c): c is Card => !!c))
  }
  const why = (w: Why) => { if (!before) return; data.answer(before.card.id, { yes: false, why: before.why === w ? undefined : w, words: wordsOfCard(before.card) }); setBefore({ ...before, why: before.why === w ? undefined : w }) }
  const undo = () => {
    if (!before) return
    data.answer(before.card.id, { yes: null, off: true, words: {} })
    last.current = last.current.filter(k => k !== before.card.id)
    setGone(undefined); setPile([before.card, top].filter(Boolean)); setBefore(undefined)
  }
  useEffect(() => {
    const f = (e: KeyboardEvent) => { const k = { ArrowRight: true, ArrowLeft: false, ArrowDown: null }[e.key]; if (k !== undefined) say(k) }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  })

  const names = before?.card.idea ? before.card.idea.name : 'that outfit'
  return <section className="view on cards">
    <div className="count"><span>{Math.min(done + 1, goal)} of {goal}</span><Meter value={done / goal} label="Cards" />{done >= 5 && <button className="text" onClick={() => { forget('ask'); back() }}>See advice</button>}</div>
    <div className="why" data-on={!!before || undefined}>{before ? <><p>{before.yes ? 'Yes to' : before.yes === false ? 'No to' : 'Not sure about'} {before.card.idea ? small(names) : names}<button className="text" onClick={undo}>Undo</button></p>
      {before.yes === false && <div key={before.card.id} className="chips" role="group" aria-label="Why not?">{(before.card.idea ? WHY : WHY_LOOK).map(([k, t]) => <button key={k} className="glass" aria-pressed={before.why === k} onClick={() => why(k)}>{t}</button>)}</div>}</>
      : <p>Would you wear it? Swipe right for yes, left for no.</p>}</div>
    <div className="pile">{next && <Face key={next.id} card={next} urls={urls} under />}{top && <Face key={top.id} card={top} urls={urls} onSwipe={say} />}{gone && <Face key={`${gone.card.id} gone`} card={gone.card} urls={urls} gone={gone.to} />}</div>
    <div className="acts centre say-it"><button className="pill glass" onClick={() => say(false)}>No</button><button className="pill glass quiet" onClick={() => say(null)}>Not sure</button><button className="pill strong" onClick={() => say(true)}>Yes</button></div>
    {!top && <div className="pad"><p>You have seen every card.</p><button className="pill strong" onClick={() => go('ask', 'now')}>See advice</button></div>}
  </section>
}

function Face({ card, urls, under, gone, onSwipe }: { card: Card; urls: Map<string, string>; under?: boolean; gone?: number; onSwipe?: (yes: boolean, to: number) => void }) {
  const ref = useRef<HTMLDivElement>(null), from = useRef<{ x: number; at: number } | undefined>(undefined)
  const move = (x: number) => { const s = ref.current!.style; s.setProperty('--x', `${x}px`); s.setProperty('--y', String(Math.max(-1, Math.min(1, x / 110)))) }
  const down = (e: Touch) => { if (!onSwipe || !e.isPrimary) return; from.current = { x: e.clientX, at: e.timeStamp }; ref.current!.setPointerCapture(e.pointerId); ref.current!.dataset.held = '' }
  const up = (e: Touch) => {
    const f = from.current
    if (!f) return
    from.current = undefined; delete ref.current!.dataset.held
    const x = e.clientX - f.x, fast = Math.abs(x) / Math.max(1, e.timeStamp - f.at) > 0.5 && Math.abs(x) > 30
    if (e.type !== 'pointercancel' && (Math.abs(x) > 96 || fast)) onSwipe!(x > 0, Math.sign(x)); else move(0)
  }
  const me = card.look && urls.get(card.look.key), others = card.idea ? card.outfit?.items.filter(g => g !== card.idea) ?? [] : []
  return <article ref={ref} className={`face ${card.look ? 'of-me' : ''}`} data-under={under || undefined} data-gone={gone} aria-hidden={under || gone !== undefined || undefined}
    onPointerDown={down} onPointerMove={e => { if (from.current) move(e.clientX - from.current.x) }} onPointerUp={up} onPointerCancel={up}>
    {card.idea ? <><div className="big" data-slot={card.idea.slot}><Piece g={card.idea} urls={urls} /></div>
      <div className="foot"><h2>{card.idea.name}</h2>{others.length > 0 && <><p>With clothes you own</p><div className="with">{others.map(g => <Piece key={g.id} g={g} urls={urls} />)}</div></>}</div></>
      : <><div className="big">{me ? <img src={me} alt="You in this outfit" draggable={false} /> : <div className="with">{card.items.map(g => <Piece key={g.id} g={g} urls={urls} />)}</div>}</div>
        <div className="foot"><h2>One of your outfits</h2><p>{whole(list(card.items.map((g, i) => (i ? small(g.name) : g.name))))}</p></div></>}
    <b className="mark yes">Yes</b><b className="mark no">No</b>
  </article>
}

/** Yes or no to a recommendation. A no asks why, because the next advice depends on it. */
function Choice({ data, a, say }: { data: Data; a: Advice; say: (t: string) => void }) {
  const [asking, setAsking] = useState(false), words = wordsOf(a.idea), wanted = data.answers[a.idea.id]?.want
  const no = (why?: Why) => { data.answer(a.idea.id, { yes: false, why, words }); setAsking(false); say(why === 'own' ? 'Counted as yours. Add its photo in Wardrobe when you can' : 'Noted. Here is something else') }
  if (wanted) return <><Links idea={a.idea} /><div className="acts"><button className="pill glass" onClick={() => { data.answer(a.idea.id, { yes: true, want: false, words }); say('Off your list') }}>Take it off my list</button></div></>
  return asking ? <div className="ask-why"><p>Why not?</p><div className="chips">{WHY.map(([k, t]) => <button key={k} className="glass" onClick={() => no(k)}>{t}</button>)}<button className="glass" onClick={() => no()}>Just no</button></div></div>
    : <div className="acts"><button className="pill strong" onClick={() => { data.answer(a.idea.id, { yes: true, want: true, words }); say('On your list. Here is what comes next') }}>Yes, I want it</button><button className="pill glass" onClick={() => setAsking(true)}>Not for me</button></div>
}

const Links = ({ idea }: { idea: Idea }) => <div className="links">{SHOPS.map(([n, f]) => { const to = f(idea); return to && <a key={n} className="pill glass" href={to} target="_blank" rel="noreferrer">{n}</a> })}</div>

const Tip = ({ a }: { a: Advice }) => <p className="tip">{a.idea.tip} Usually {euros(a.idea.cost)}.</p>
const Three = ({ a, urls }: { a: Advice; urls: Map<string, string> }) => (a.outfits.length > 0 ? <div className="rack lays">{a.outfits.map(o => <Lay key={o.items.map(x => x.id).join()} o={o} urls={urls} mark={a.idea.id} />)}</div> : null)

function Advised({ data, urls, go, say, only, setSurprise }: AskProps & { /** One piece instead of the advice */ only?: Idea }) {
  const { made, taste, busy } = useAdvice(data), room = useRoom()
  const a = useMemo(() => (only ? made?.about(only) : made?.pick), [made, only])
  const wants = useMemo(() => planned(data.answers).filter(i => data.answers[i.id].want), [data.answers])
  const more = !only && !!made?.surprise
  useEffect(() => { setSurprise(more); return () => setSurprise(false) }, [more])
  const open = (id: string) => { forget(`ask ${id}`); go('ask', id) }
  if (!a) return <Page at="ask" className="verdict" style={room.style}><Room room={room} word="Ask"><i /></Room><div className="pad"><h1>{made && !busy ? 'Nothing to advise yet' : 'Looking for your next piece'}</h1>
    <p>{made && !busy ? 'Add a few tops, bottoms and shoes in Wardrobe first.' : 'Comparing the catalogue with your wardrobe.'}</p></div></Page>
  return <Page at={only ? `ask ${only.id}` : 'ask'} className={`verdict advice ${busy ? 'busy' : ''}`} style={room.style}>
    <Room room={room} word={only ? (data.answers[only.id]?.want ? 'Wanted' : 'Look') : 'Next'}><div className="alone" data-slot={a.idea.slot} key={a.idea.id}><Piece g={a.idea} urls={urls} /></div></Room>
    <div className="pad"><h1>{a.idea.name}</h1><p>{a.reasons.join(' ')}</p><Choice key={a.idea.id} data={data} a={a} say={say} /><Tip a={a} /></div>
    {a.outfits.length > 0 && <section className="rail"><h2>Three outfits with it <span>{a.count} in all</span></h2><Three a={a} urls={urls} /></section>}
    {!only && <>
      {made!.surprise && <section className="rail surprise"><h2>A surprise</h2><div className="two"><Piece g={made!.surprise.idea} urls={urls} /><div><h3>{made!.surprise.idea.name}</h3><p>{made!.surprise.reasons.join(' ')}</p><Tip a={made!.surprise} /></div></div><div className="pad"><Choice key={made!.surprise.idea.id} data={data} a={made!.surprise} say={say} /></div><Three a={made!.surprise} urls={urls} /></section>}
      {made!.more.length > 0 && <section className="rail seen"><h2>Also worth it</h2><Ideas of={made!.more.map(m => m.idea)} onOpen={open} /></section>}
      {wants.length > 0 && <Wants wants={wants} data={data} urls={urls} open={open} say={say} />}
      <Known data={data} taste={taste} go={go} />
    </>}
  </Page>
}

function Wants({ wants, data, urls, open, say }: { wants: Idea[]; data: Data; urls: Map<string, string>; open: (id: string) => void; say: (t: string) => void }) {
  const sum = (k: 0 | 1) => wants.reduce((n, i) => n + i.cost[k], 0)
  return <section className="rail"><h2>Your list <span>{euros([sum(0), sum(1)])}</span></h2><ul className="wanted">{wants.map(i => <li key={i.id}><button className="pic" aria-label={i.name} onClick={() => open(i.id)}><Piece g={i} urls={urls} /></button>
    <div><b>{i.name}</b><Links idea={i} />
      <PhotoButton className="text" onPhotos={f => { if (!f?.length) return; data.answer(i.id, { yes: true, want: false, words: wordsOf(i) }); say('Off your list, into your wardrobe'); void data.addPhotos(f, 'owned') }}>I bought it, add a photo</PhotoButton></div></li>)}</ul></section>
}

/** What it learned, in words he can check. */
function Known({ data, taste, go }: { data: Data; taste: Taste; go: AskProps['go'] }) {
  const said = taste.opinions.filter(o => Math.abs(o.value) > 0.3), of = (up: boolean) => said.filter(o => o.value > 0 === up).slice(0, 6).map(o => inWords(o.word))
  const yes = of(true), no = of(false)
  return <section className="rail known"><h2>What I know about your taste</h2><div className="pad">
    {yes.length > 0 && <p>You like {list(yes)}.</p>}{no.length > 0 && <p>You like less: {list(no)}.</p>}
    <p>{taste.n ? `From ${taste.n} ${taste.n === 1 ? 'answer' : 'answers'}. More cards make the advice better.` : 'Nothing yet. A few cards make the advice yours.'}</p>
    <div className="acts"><button className="pill glass" onClick={() => go('ask', 'cards')}>{taste.n ? 'More cards' : 'Start the cards'}</button>{taste.n > 0 && <SureButton sure="Tap again to forget all answers" onSure={() => { forget('ask'); data.forget() }}>Start over</SureButton>}</div></div></section>
}
