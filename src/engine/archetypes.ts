import type { Garment, Occasion, Season, Slot } from '../types'

// Generic pieces used to answer "what is the best thing I could buy next?"
// Menswear starter set. Extend freely: [kind, slot, formality, occasions, seasons, colours]
type Row = [string, Slot, number, Occasion[], Season[], Record<string, string>]

const both: Season[] = ['warm', 'cold']
const day: Occasion[] = ['work', 'casual']
const all: Occasion[] = ['work', 'casual', 'evening']

const ROWS: Row[] = [
  ['t-shirt', 'top', 2, all, both, { white: '#f4f3ef', black: '#1b1b1d', navy: '#232f46', olive: '#5d6146' }],
  ['polo', 'top', 3, day, ['warm'], { white: '#f2f1ec', navy: '#232f46', burgundy: '#5e2430' }],
  ['oxford shirt', 'top', 4, all, both, { white: '#f5f5f2', 'light blue': '#b9cde3' }],
  ['linen shirt', 'top', 3, all, ['warm'], { white: '#f3f0e8', sage: '#a3ad94' }],
  ['flannel shirt', 'top', 3, day, ['cold'], { rust: '#8f4a2f', forest: '#3a4d3f' }],
  ['crew sweater', 'mid', 3, all, ['cold'], { navy: '#232f46', oatmeal: '#d5c9b3', charcoal: '#3b3d41' }],
  ['overshirt', 'mid', 3, day, both, { olive: '#5d6146', navy: '#2a3547' }],
  ['hoodie', 'mid', 2, ['casual'], ['cold'], { grey: '#9a9b9c', black: '#1b1b1d' }],
  ['unstructured blazer', 'mid', 4, ['work', 'evening'], both, { navy: '#222c40', grey: '#7a7c80' }],
  ['wool coat', 'outer', 4, all, ['cold'], { camel: '#b08d5f', charcoal: '#37393d' }],
  ['bomber jacket', 'outer', 3, day, ['cold'], { navy: '#232f46', olive: '#5d6146' }],
  ['denim jacket', 'outer', 2.5, day, ['cold'], { indigo: '#3b5273' }],
  ['puffer jacket', 'outer', 2, day, ['cold'], { black: '#1b1b1d', olive: '#5d6146' }],
  ['straight jeans', 'bottom', 2.5, all, both, { indigo: '#2f3e57', black: '#1f1f21', 'light wash': '#8fa6bf' }],
  ['chinos', 'bottom', 3.5, all, both, { beige: '#c9b594', navy: '#232f46', olive: '#5d6146' }],
  ['linen trousers', 'bottom', 3.5, all, ['warm'], { white: '#f1eee6', navy: '#232f46' }],
  ['tailored trousers', 'bottom', 4, ['work', 'evening'], both, { grey: '#73757a', charcoal: '#37393d' }],
  ['white leather sneakers', 'shoes', 3, all, both, { white: '#f1f0ec' }],
  ['suede loafers', 'shoes', 4, all, ['warm'], { brown: '#6d4c36' }],
  ['chelsea boots', 'shoes', 4, all, ['cold'], { brown: '#5a3d2c', black: '#1b1b1d' }],
  ['training top', 'top', 1, ['sport'], both, { black: '#1b1b1d' }],
  ['training shorts', 'bottom', 1, ['sport'], both, { black: '#1b1b1d' }],
  ['running shoes', 'shoes', 1, ['sport'], both, { grey: '#a9abad' }],
  ['training jacket', 'mid', 1, ['sport'], ['cold'], { navy: '#232f46' }],
]

export const ARCHETYPES: Garment[] = ROWS.flatMap(([kind, slot, formality, occasions, seasons, colors]) =>
  Object.entries(colors).map(([label, color]) => ({
    id: `arch:${kind}:${label}`,
    name: kind === 't-shirt' ? `${label} t-shirt, dense cotton` : kind.startsWith(label) ? kind : `${label} ${kind}`,
    slot, kind, color, pattern: 'solid' as const, formality, occasions, seasons,
    status: 'candidate' as const, createdAt: 0,
  })),
)
