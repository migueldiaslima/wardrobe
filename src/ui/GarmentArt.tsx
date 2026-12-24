import type { Garment } from '../types'
import { lab } from '../engine/color'

// Flat drawings shown until a piece has a photo.
const SLEEVES = 'M34 14 14 26 6 96l13 2 9-48v60h44V50l9 48 13-2-8-70-20-12q-16 12-32 0Z'
const SHAPES: Record<string, string> = {
  tee: 'M34 14 10 28l9 22 11-5v61h40V45l11 5 9-22-24-14q-16 14-32 0Z',
  long: SLEEVES,
  coat: 'M34 10 13 23 5 98l13 2 7-42v56h50V58l7 42 13-2-8-75-21-13q-16 10-32 0Z',
  trousers: 'M28 8h44l6 104H56L50 42l-6 70H22Z',
  shorts: 'M24 24h52l8 56H54l-4-22-4 22H16Z',
  shoe: 'M8 62q2-10 12-10l20 2 14 14q18 3 32 8 8 3 7 14H8Z',
  boot: 'M22 18h30l2 40q20 4 34 12 6 4 5 20H18Z',
}

function shape(g: Garment): keyof typeof SHAPES {
  const k = g.kind
  if (g.slot === 'shoes') return /boot/.test(k) ? 'boot' : 'shoe'
  if (g.slot === 'bottom') return /short|skirt/.test(k) ? 'shorts' : 'trousers'
  if (g.slot === 'outer') return 'coat'
  if (g.slot === 'mid') return 'long'
  return /t-shirt|tee|polo|training|camp/.test(k) ? 'tee' : 'long'
}

export function GarmentArt({ g }: { g: Garment }) {
  const s = shape(g)
  const light = lab(g.color).L > 45
  const line = light ? 'rgb(0 0 0 / .28)' : 'rgb(255 255 255 / .34)'
  const open = /shirt|blazer|coat|jacket|puffer/.test(g.kind) && g.kind !== 't-shirt'
  const p = { fill: 'none', stroke: line, strokeWidth: 1.6, strokeLinecap: 'round' as const }
  const id = `pat-${g.id.replace(/\W/g, '')}`
  return (
    <svg viewBox="0 0 100 120" role="img" aria-label={g.name}>
      {g.pattern !== 'solid' && (
        <pattern id={id} width={g.pattern === 'bold' ? 16 : 7} height={g.pattern === 'bold' ? 16 : 7} patternUnits="userSpaceOnUse">
          {g.pattern === 'bold' ? <><circle cx="4" cy="5" r="3.4" fill="#f3e3c3" /><circle cx="12" cy="12" r="2.6" fill="#2f4a3c" /></> : <path d="M1 0v7" stroke="#fff" strokeOpacity=".75" strokeWidth="1.5" />}
        </pattern>
      )}
      <path d={SHAPES[s]} fill={g.color} stroke={line} strokeWidth="1.2" strokeLinejoin="round" />
      {g.pattern !== 'solid' && <path d={SHAPES[s]} fill={`url(#${id})`} />}
      {(s === 'tee' || s === 'long') && <path d="M34 14q16 14 32 0" {...p} />}
      {open && s !== 'shoe' && <path d={s === 'coat' ? 'M50 16v98M38 13l12 22 12-22' : 'M50 21v88M38 16l-2 11 14-6 14 6-2-11'} {...p} />}
      {/hoodie/.test(g.kind) && <path d="M35 14q15 34 30 0M36 78h28l5 20H31Z" {...p} />}
      {/puffer/.test(g.kind) && <path d="M25 42h50M25 62h50M25 82h50M25 100h50" {...p} />}
      {/sweater/.test(g.kind) && <path d="M28 102h44M34 103v6M42 103v6M50 103v6M58 103v6M66 103v6" {...p} />}
      {/polo/.test(g.kind) && <path d="M50 21v18M38 16l-1 10 13-5 13 5-1-10" {...p} />}
      {s === 'trousers' && <path d="M27 16h46M50 16v26M33 17l-5 14M67 17l5 14" {...p} />}
      {s === 'shoe' && <path d="M8 82h85M40 54l-6 10M46 60l-6 9" {...p} />}
      {s === 'boot' && <path d="M18 82h75M36 18v26" {...p} />}
    </svg>
  )
}
