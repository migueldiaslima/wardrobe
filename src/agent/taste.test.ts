import { describe, expect, it } from 'vitest'
import { IDEAS, ideaOf } from './ideas'
import { colourOf, learn, wordsOf, type Answers } from './taste'

const id = (s: string) => ideaOf(`idea:${s}`)!
const say = (yes: string[], no: [string, any?][] = []): Answers => Object.fromEntries([
  ...yes.map(s => [id(s).id, { yes: true, words: wordsOf(id(s)), at: 1 }]), ...no.map(([s, why]) => [id(s).id, { yes: false, why, words: wordsOf(id(s)), at: 1 }])])

describe('taste', () => {
  it('names colours as a person would', () => {
    expect(['#1f1f21', '#f3f1eb', '#ebe1cd', '#c8b494', '#4a3226', '#99492a', '#5a1f2b', '#232f46', '#b9cde3', '#4a6a94', '#2f4637', '#5d6146', '#8f9194', '#e3c6c4', '#97a188'].map(colourOf))
      .toEqual(['black', 'white', 'white', 'beige', 'brown', 'rust', 'burgundy', 'navy', 'light blue', 'blue', 'green', 'green', 'grey', 'pink', 'green'])
  })
  it('knows nothing before the first answer', () => {
    const t = learn({})
    expect(t.n).toBe(0)
    expect(t.like(wordsOf(IDEAS[0]))).toBeCloseTo(t.like(wordsOf(IDEAS[50])))
    expect(t.doubt(wordsOf(IDEAS[0]))).toBeGreaterThan(1)
  })
  it('carries a yes over to pieces that share its words', () => {
    const t = learn(say(['burgundy-corduroy-overshirt', 'rust-corduroy-overshirt'], [['navy-striped-rugby-shirt']]))
    const like = (s: string) => t.like(wordsOf(id(s)))
    expect(like('olive-wide-corduroy-trousers')).toBeGreaterThan(like('olive-relaxed-chinos'))
    expect(like('forest-green-striped-rugby-shirt')).toBeLessThan(like('forest-green-wool-overshirt'))
  })
  it('blames only what he blames', () => {
    const bare = learn(say([], [['burgundy-corduroy-overshirt']])), colour = learn(say([], [['burgundy-corduroy-overshirt', 'colour']]))
    const cord = wordsOf(id('olive-corduroy-overshirt')), red = wordsOf(id('burgundy-heavy-boxy-t-shirt')), start = learn({}).like(cord)
    expect(bare.like(cord)).toBeLessThan(start - 0.05)
    expect(colour.like(cord)).toBeCloseTo(start, 5)
    expect(colour.like(red)).toBeLessThan(bare.like(red))
  })
  it('"too much" turns down loud pieces and leaves quiet ones alone', () => {
    const t = learn(say([], [['forest-green-varsity-jacket', 'much'], ['rust-brushed-knit-sweater', 'much']]))
    expect(t.like(wordsOf(id('navy-striped-rugby-shirt')))).toBeLessThan(t.like(wordsOf(id('navy-knitted-t-shirt'))))
  })
  it('is surer about what it has seen, and learns in a few milliseconds', () => {
    const many = say(IDEAS.filter((_, i) => i % 3 === 0).map(i => i.slug), IDEAS.filter((_, i) => i % 3 === 1).map(i => [i.slug])), t0 = performance.now(), t = learn(many)
    expect(performance.now() - t0).toBeLessThan(250)
    const rest = IDEAS.filter((_, i) => i % 3 === 2), unsure = (m: typeof t) => rest.reduce((n, i) => n + m.doubt(wordsOf(i)), 0) / rest.length
    expect(unsure(t)).toBeLessThan(unsure(learn({})) * 0.7)
  })
})
