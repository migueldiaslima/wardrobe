import { describe, expect, it } from 'vitest'
import { DEFAULT_WEIGHTS as W } from '../engine/demo'
import type { Garment, Occasion, Season } from '../types'
import { advise, nextCard, owns, planned, wordsOfCard } from './advise'
import { IDEAS, ideaOf } from './ideas'
import { learn, loudness, familyOf, wordsOf, type Answers } from './taste'

let n = 0
const own = (name: string, slot: Garment['slot'], kind: string, color: string, formality = 3, seasons: Season[] = ['warm', 'cold'], occasions: Occasion[] = ['work', 'casual', 'evening']): Garment =>
  ({ id: `o${n++}`, name, slot, kind, color, pattern: 'solid', formality, seasons, occasions, status: 'owned', createdAt: n })
const mine = [
  own('White t-shirt', 'top', 't-shirt', '#f7f7f5', 2), own('Black t-shirt', 'top', 't-shirt', '#1b1b1d', 2), own('Brown knit polo', 'top', 'knit polo', '#3b2a26'),
  own('Grey crew sweater', 'mid', 'crewneck sweater', '#8d9096', 3, ['cold']), own('Green crew sweater', 'mid', 'crewneck sweater', '#3c4a38', 3, ['cold']),
  own('Blue jeans', 'bottom', 'straight jeans', '#4a6a94', 2.5), own('Black trousers', 'bottom', 'trousers', '#181818', 3.5), own('White sneakers', 'shoes', 'leather sneakers', '#f3f0e4'),
]
const yes = (slug: string, more = {}): Answers => ({ [`idea:${slug}`]: { yes: true, words: wordsOf(ideaOf(`idea:${slug}`)!), at: 1, ...more } })
const no = (slug: string, more = {}): Answers => ({ [`idea:${slug}`]: { yes: false, words: wordsOf(ideaOf(`idea:${slug}`)!), at: 1, ...more } })
const ask = (a: Answers, list = mine) => advise(list, W, a, learn(a), 'cold')

// The wardrobe and the answers are made up
describe('advice', () => {
  it('closes a gap first and says so with numbers', () => {
    const r = ask({})
    expect(r.gap?.occasion).toBe('work')
    expect(r.pick!.reasons[0]).toMatch(/work days: about \d+ clearly different outfits? for 10 days\. This adds \d/)
    expect(r.pick!.outfits).toHaveLength(3)
    for (const o of r.pick!.outfits) expect(o.items.some(g => g.id === r.pick!.idea.id)).toBe(true)
  })
  it('surprises with something bold, elsewhere on the body, that is still easy to wear', () => {
    const { pick, surprise } = ask({})
    expect(surprise!.idea.slot).not.toBe(pick!.idea.slot)
    expect(loudness(surprise!.idea)).toBeGreaterThanOrEqual(0.5)
    expect(surprise!.count).toBeGreaterThanOrEqual(4)
  })
  it('follows his taste', () => {
    const a = { ...yes('burgundy-corduroy-overshirt'), ...yes('olive-corduroy-overshirt'), ...yes('camel-wide-corduroy-trousers'), ...no('blue-denim-shirt'), ...no('white-relaxed-oxford-shirt'), ...no('white-linen-shirt') }, r = ask(a)
    expect(familyOf(r.pick!.idea)).not.toBe('shirt')
    expect([r.pick, r.surprise, ...r.more].some(x => x!.idea.fabric === 'corduroy')).toBe(true)
    expect([r.pick, r.surprise, ...r.more].flatMap(x => x!.reasons).join(' ')).toMatch(/You said yes to [^.]*corduroy/)
  })
  it('never shows a no again, and counts a yes as bought', () => {
    const first = ask({}).pick!.idea, after = ask(no(first.slug))
    expect([after.pick, after.surprise, ...after.more].map(x => x!.idea.id)).not.toContain(first.id)
    const wanted = yes(first.slug, { want: true })
    expect(planned(wanted)).toEqual([first])
    expect(ask(wanted).pick!.idea.kind).not.toBe(first.kind)
    expect(planned(yes(first.slug, { want: false }))).toEqual([])
  })
  it('takes "I own one" as owned, and learns nothing from it', () => {
    const a = no('dark-brown-suede-loafers', { why: 'own' }), r = ask(a)
    expect(planned(a)).toHaveLength(1)
    expect(learn(a).n).toBe(1); expect(learn(a).opinions).toEqual([])
    expect(r.pick!.outfits.flatMap(o => o.items).some(g => g.id === 'idea:dark-brown-suede-loafers')).toBe(false)
  })
  it('stays quiet while the wardrobe is empty', () => { expect(ask({}, []).pick).toBeUndefined(); expect(ask({}, [mine[0]]).pick).toBeUndefined() })
})

describe('what he owns', () => {
  const has = (g: Garment, slug: string) => owns([g], ideaOf(`idea:${slug}`)!)
  it('is recognised although the words and the colour of a photo differ', () => {
    expect(has(own('White Oxford shirt', 'top', 'oxford shirt', '#eceef2', 4), 'white-relaxed-oxford-shirt')).toBe(true)
    expect(has(own('Brown loafers', 'shoes', 'loafers', '#50382c', 4), 'dark-brown-suede-loafers')).toBe(true)
    expect(has(own('Navy crew t-shirt', 'top', 't-shirt', '#222c40', 2), 'navy-knitted-t-shirt')).toBe(false)
  })
  it('is not confused with another colour, cloth or kind', () => {
    const shirt = own('White Oxford shirt', 'top', 'oxford shirt', '#eceef2', 4)
    for (const s of ['light-blue-relaxed-oxford-shirt', 'white-linen-shirt', 'blue-striped-poplin-shirt', 'cream-heavy-boxy-t-shirt', 'cream-open-collar-shirt']) expect(has(shirt, s)).toBe(false)
    expect(has(own('Dark green crew neck sweater', 'mid', 'crewneck sweater', '#33473a'), 'forest-green-fine-roll-neck')).toBe(false)
    expect(has(own('Brown suede loafers', 'shoes', 'suede loafers', '#4a3226', 4), 'dark-brown-derby-shoes')).toBe(false)
  })
  it('never comes as a card or as advice', () => {
    const list = [...mine, own('White Oxford shirt', 'top', 'oxford shirt', '#eceef2', 4)], a: Answers = {}, last: string[] = []
    for (let i = 0; i < 60; i++) { const c = nextCard(list, W, [], a, learn(a), last.slice(-4)); if (!c) break; a[c.id] = { yes: null, words: {}, at: i }; last.push(c.id) }
    expect(last).not.toContain('idea:white-relaxed-oxford-shirt')
    const r = ask({}, list); expect([r.pick, r.surprise, ...r.more].map(x => x!.idea.slug)).not.toContain('white-relaxed-oxford-shirt')
    expect(r.pick!.reasons.join(' ')).not.toContain('no shirt')
  })
})

describe('cards', () => {
  const looks = [[0, 5, 7], [2, 4, 6, 7], [1, 3, 5, 7]].map((l, i) => ({ key: `look:v2:p:${i}`, ids: l.map(x => mine[x].id), names: {}, people: 'p', at: i }))
  it('never repeat, mix pieces with his own outfits, and vary', () => {
    const a: Answers = {}, last: string[] = []
    for (let i = 0; i < 25; i++) { const c = nextCard(mine, W, looks, a, learn(a), last.slice(-4))!; expect(a[c.id]).toBeUndefined(); a[c.id] = { yes: i % 2 === 0, words: wordsOfCard(c), at: i }; last.push(c.id) }
    expect(last.filter(k => k.startsWith('look:'))).toHaveLength(3)
    const kinds = last.map(k => ideaOf(k)).filter(i => !!i).map(i => i!.kind)
    expect(new Set(kinds).size).toBeGreaterThan(17)
    expect(loudness(ideaOf(last[0])!)).toBeLessThan(0.5)
  })
  it('stop when everything is answered', () => { const a = Object.assign({}, ...IDEAS.map(i => yes(i.slug))); expect(nextCard(mine, W, [], a, learn(a), [])).toBeUndefined() })
})
