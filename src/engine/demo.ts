import type { Garment, Occasion, Season, Slot, Weights } from '../types'

export const DEFAULT_WEIGHTS: Weights = { work: 5, casual: 2, evening: 1, sport: 0 }

const w: Season[] = ['warm'], c: Season[] = ['cold'], b: Season[] = ['warm', 'cold']
type Row = [string, string, Slot, string, number, Occasion[], Season[], Garment['pattern']?]
const rows: Row[] = [
  ['Black tee', 't-shirt', 'top', '#1b1b1d', 2, ['casual', 'work'], b],
  ['Black tee, second', 't-shirt', 'top', '#1d1d20', 2, ['casual', 'work'], b],
  ['Grey tee', 't-shirt', 'top', '#8f9092', 2, ['casual'], b],
  ['White oxford', 'oxford shirt', 'top', '#f4f4f0', 4, ['work', 'evening', 'casual'], b],
  ['Striped linen shirt', 'linen shirt', 'top', '#b5c4d2', 3, ['casual', 'evening'], w, 'subtle'],
  ['Burgundy polo', 'polo', 'top', '#5e2430', 3, ['work', 'casual'], w],
  ['Grey hoodie', 'hoodie', 'mid', '#8d8f91', 2, ['casual'], c],
  ['Navy crew sweater', 'crew sweater', 'mid', '#232f46', 3, ['work', 'casual', 'evening'], c],
  ['Black puffer', 'puffer jacket', 'outer', '#1a1a1c', 2, ['casual', 'work'], c],
  ['Indigo jeans', 'straight jeans', 'bottom', '#2f3e57', 2.5, ['work', 'casual', 'evening'], b],
  ['Black jeans', 'straight jeans', 'bottom', '#202022', 2.5, ['work', 'casual', 'evening'], b],
  ['White sneakers', 'white leather sneakers', 'shoes', '#f1f0ec', 3, ['work', 'casual', 'evening'], b],
]
export const DEMO: Garment[] = rows.map(([name, kind, slot, color, formality, occasions, seasons, pattern], i) => ({
  id: `demo-${i}`, name, kind, slot, color, formality, occasions, seasons, pattern: pattern ?? 'solid', status: 'owned', createdAt: i,
}))

const cand = (id: string, r: Row, price: number): Garment => ({
  id, name: r[0], kind: r[1], slot: r[2], color: r[3], formality: r[4], occasions: r[5], seasons: r[6],
  pattern: r[7] ?? 'solid', status: 'candidate', price, createdAt: 0,
})
export const DEMO_CANDIDATES: Garment[] = [
  cand('demo-c1', ['Beige chinos', 'chinos', 'bottom', '#c9b594', 3.5, ['work', 'casual', 'evening'], b], 39.95),
  cand('demo-c2', ['Black tee, heavyweight', 't-shirt', 'top', '#1c1c1e', 2, ['casual', 'work'], b], 19.95),
  cand('demo-c3', ['Floral shirt', 'camp collar shirt', 'top', '#c2503f', 3, ['casual', 'evening'], w, 'bold'], 35.95),
]
