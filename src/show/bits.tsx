import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Garment } from '../types'
import { isIdea } from '../agent/ideas'
import { GarmentArt } from '../ui/GarmentArt'
import { ringPaths } from './stage'

export function Segments<T extends string>({ label, of, value, set }: { label: string; of: [T, string][]; value: T; set: (v: T) => void }) {
  return <div className="seg" role="group" aria-label={label}>{of.map(([k, t]) => <button key={k} aria-pressed={k === value} onClick={() => set(k)}>{t}</button>)}</div>
}

/** A button that opens the photos of the phone. On Android that includes the camera. */
export function PhotoButton({ children, onPhotos, multiple, className, label }: { children?: ReactNode; onPhotos: (f: FileList | null) => void; multiple?: boolean; className?: string; label?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  return <>
    <button type="button" data-own className={className} aria-label={label} onClick={() => ref.current?.click()}>{children}</button>
    <input ref={ref} hidden type="file" accept="image/*" multiple={multiple} onChange={e => { onPhotos(e.target.files); e.target.value = '' }} />
  </>
}

/** The size of the window, and again after it changed. */
export function useWindow(): { W: number; H: number } {
  const [s, set] = useState({ W: innerWidth, H: innerHeight })
  useEffect(() => { const f = () => set({ W: innerWidth, H: innerHeight }); addEventListener('resize', f); return () => removeEventListener('resize', f) }, [])
  return s
}

/** A word as wide as the screen. Gives its height to `--s` of the parent, so what follows can stand in front of it.
 * `most` is the largest size, or how to get it from the height of the parent. */
export function Mast({ children, most, pad }: { children: string; most: number | ((high: number) => number); pad?: number }) {
  const ref = useRef<HTMLDivElement>(null), { W, H } = useWindow()
  useLayoutEffect(() => {
    const e = ref.current!
    const fit = () => {
      e.style.fontSize = '100px'
      const s = Math.min(((W - (pad ?? (W >= 760 ? 80 : 28))) / (e.offsetWidth || 1)) * 100, typeof most === 'number' ? most : most(e.parentElement!.clientHeight))
      e.style.fontSize = `${s}px`
      e.parentElement!.style.setProperty('--s', `${s}px`)
    }
    fit()
    let live = true
    void document.fonts?.load('620 100px Mona').then(() => { if (live) fit() }, () => undefined)
    return () => { live = false }
  }, [children, typeof most === 'number' ? most : 0, pad, W, H])
  return <div className="mast" ref={ref} aria-hidden="true">{children}</div>
}

/** A piece without its background. Until that is made, or without a photo, a drawing in its colour. */
/** Raise it when a drawing changes or a photo replaces it, or devices keep the one they have */
const PICTURES = 1

export function Piece({ g, urls }: { g: Garment; urls: Map<string, string> }) {
  // Without signal a picture that was never shown before is missing
  const [lost, setLost] = useState('')
  if (isIdea(g) && lost !== g.id) return <img src={`./ideas/${g.slug}.webp?v=${PICTURES}`} alt="" draggable={false} decoding="async" onError={() => setLost(g.id)} />
  const url = g.imageId && urls.get(g.imageId)
  return url ? <img src={url} alt="" draggable={false} decoding="async" /> : <span className="art" aria-hidden="true"><GarmentArt g={g} /></span>
}

/** The ring on the floor, around whatever stands on it. */
export function OnRing({ rx, ry, x, y, tall, children }: { rx: number; ry: number; x: number; y: number; tall: number; children: ReactNode }) {
  const [back, front] = ringPaths({ rx, ry, x, y }, tall)
  return <><svg className="ring" aria-hidden="true" dangerouslySetInnerHTML={{ __html: back }} />{children}<svg className="ring" aria-hidden="true" dangerouslySetInnerHTML={{ __html: front }} /></>
}

export function Meter({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return <div className="t" role="img" aria-label={`${label}: ${pct}%`}><i style={{ width: `${pct}%` }} /></div>
}
