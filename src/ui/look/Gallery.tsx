import { useState } from 'react'
import type { Look } from '../../tryon/looks'
import { SureButton, useBlobUrl } from '../parts'

export function Side({ id, name }: { id: string; name: string }) {
  const url = useBlobUrl(id)
  return <figure className="shot"><div className="stage tall">{url && <img src={url} alt={`You wearing ${name}`} />}</div><figcaption>{name}</figcaption></figure>
}

function Saved({ look, text, onOpen, onDelete }: { look: Look; text: string; onOpen: () => void; onDelete: () => void }) {
  const url = useBlobUrl(look.key)
  return <figure className="shot">
    <button className="stage tall" onClick={onOpen} aria-label={`Open ${text}`}>{url && <img src={url} alt="" />}</button>
    <figcaption>{text}{look.at > 0 && <small className="fine">{new Date(look.at).toLocaleDateString()}</small>}</figcaption>
    <SureButton sure="Tap again to delete" onSure={onDelete}>Delete</SureButton>
  </figure>
}

export function Gallery({ looks, nameIn, onOpen, onDelete }: {
  looks: Look[]; nameIn: (l: Look, id: string) => string; onOpen: (l: Look) => void; onDelete: (l: Look) => void
}) {
  const [open, setOpen] = useState(false)
  if (!looks.length) return null
  return <section className="gallery">
    <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide saved looks' : `Saved looks (${looks.length})`}</button>
    {open && <div className="two">{looks.map(l =>
      <Saved key={l.key + l.at} look={l} text={l.ids.map(id => nameIn(l, id)).join(', ')} onOpen={() => onOpen(l)} onDelete={() => onDelete(l)} />)}</div>}
  </section>
}
