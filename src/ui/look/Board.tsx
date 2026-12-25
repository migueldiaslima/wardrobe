import type { Garment, Slot } from '../../types'
import { Tile } from '../parts'

export const SLOTS: [Slot, string][] = [['top', 'Top'], ['mid', 'Layer'], ['outer', 'Coat'], ['bottom', 'Bottom'], ['shoes', 'Shoes']]
const ORDER = SLOTS.map(([s]) => s)
const LOW: Slot[] = ['bottom', 'shoes']

/** Both columns fill the same height: 6 rows shared by the pieces in each. Trousers get twice the height of shoes. */
function place(g: Garment, on: Garment[]): { gridRow: string; gridColumn?: string } | undefined {
  if (on.length === 1) return
  const low = LOW.includes(g.slot)
  const mine = ORDER.filter(s => LOW.includes(s) === low && on.some(x => x.slot === s))
  const sizes = mine.length === 2 && low ? [4, 2] : mine.map(() => 6 / mine.length)
  const i = mine.indexOf(g.slot), start = 1 + sizes.slice(0, i).reduce((a, b) => a + b, 0)
  return { gridRow: `${start} / span ${sizes[i]}`, gridColumn: on.every(x => LOW.includes(x.slot) === low) ? '1 / -1' : undefined }
}

/** The pieces laid out like an outfit, before there is a picture. */
export function Board({ on }: { on: Garment[] }) {
  const order = [...on].sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot))
  return <div className="board" data-n={on.length} style={{ gridTemplateRows: `repeat(${on.length === 1 ? 1 : 6}, minmax(0, 1fr))` }}>{order.map(g =>
    <figure key={g.id} data-slot={g.slot} style={place(g, on)}><Tile g={g} /></figure>)}</div>
}
