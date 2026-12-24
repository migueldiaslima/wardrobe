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

export function OutfitCard({ o, mark }: { o: Outfit; mark?: string }) {
  return (
    <figure className="outfit">
      {o.items.map(g => <span key={g.id} data-slot={g.slot} data-new={g.id === mark || undefined}><Pic g={g} /></span>)}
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
