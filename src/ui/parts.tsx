import { useEffect, useState } from 'react'
import type { Garment, Outfit } from '../types'
import { store } from '../store/store'
import { GarmentArt } from './GarmentArt'

export function useBlobUrl(id?: string): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!id) { setUrl(undefined); return }
    let made: string | undefined, live = true
    store.blob(id).then(b => { if (b && live) setUrl((made = URL.createObjectURL(b))) })
    return () => { live = false; if (made) URL.revokeObjectURL(made) }
  }, [id])
  return url
}

export function Pic({ g }: { g: Garment }) {
  const url = useBlobUrl(g.imageId)
  return url ? <img className="photo" src={url} alt={g.name} /> : <GarmentArt g={g} />
}

/** Colour of a photo's own background, read from its four corners. */
function backdrop(img: HTMLImageElement): string | undefined {
  const c = document.createElement('canvas')
  c.width = c.height = 16
  const x = c.getContext('2d', { willReadFrequently: true })
  if (!x) return
  x.drawImage(img, 0, 0, 16, 16)
  const px = [[0, 0], [15, 0], [0, 15], [15, 15]].map(([a, b]) => x.getImageData(a, b, 1, 1).data)
  // A cutout has clear corners and sits on the plain tile
  if (px.some(p => p[3] < 250)) return
  return `rgb(${[0, 1, 2].map(i => Math.round(px.reduce((s, p) => s + p[i], 0) / 4)).join(' ')})`
}

/** A whole piece on a tile in the colour of its photo, so nothing is cropped and no box shows. */
export function Tile({ g }: { g: Garment }) {
  const url = useBlobUrl(g.imageId)
  const [bg, setBg] = useState<string>()
  return <span className="tile" style={{ background: url ? bg : undefined }}>
    {url ? <img src={url} alt={g.name} onLoad={e => setBg(backdrop(e.currentTarget))} /> : <GarmentArt g={g} />}</span>
}

export function OutfitCard({ o, mark }: { o: Outfit; mark?: string }) {
  return (
    <figure className="outfit">
      {o.items.map(g => <div key={g.id} data-new={g.id === mark || undefined}><Tile g={g} /></div>)}
      <figcaption>{o.items.filter(g => g.id !== mark).map(g => g.name).join(', ')}</figcaption>
    </figure>
  )
}

/** Deletes only on the second tap. */
export function SureButton({ children, sure = 'Tap again to remove', onSure }: { children: string; sure?: string; onSure: () => void }) {
  const [asked, setAsked] = useState(false)
  return <button type="button" className="danger" onBlur={() => setAsked(false)} onClick={() => { if (asked) onSure(); setAsked(!asked) }}>{asked ? sure : children}</button>
}

export function Bar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return <div className="bar" role="img" aria-label={`${label}: ${pct}%`}><i style={{ width: `${pct}%` }} /></div>
}

export const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
