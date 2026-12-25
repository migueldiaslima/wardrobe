import { useEffect, useRef, useState } from 'react'
import type { Leg, Pose } from '../types'
import { Viewer } from './viewer'
import './turn.css'

export interface TurnProps {
  photos: Partial<Record<Pose, Blob>>
  /** In turning order. Empty = only the front photo, nothing to drag */
  legs: Leg[]
  /** For screen readers */
  label: string
  /** Turn once by itself when it opens. Default true */
  auto?: boolean
}

const sameLegs = (a: Leg[], b: Leg[]) => a.length === b.length && a.every((l, i) => l.from === b[i].from && l.to === b[i].to && l.frames === b[i].frames)

/** The photo, the first turn and the drag. Fills the width of its parent, 9 by 16. */
export function Turn({ photos, legs, label, auto = true }: TurnProps) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), img = useRef<HTMLImageElement>(null)
  const viewer = useRef<Viewer>(null)
  const [state, setState] = useState<'photo' | 'ready' | 'broken'>('photo')
  // A new list with the same frames in it is not a new turn
  const [held, setHeld] = useState(legs)
  if (held !== legs && !sameLegs(held, legs)) setHeld(legs)

  const { front, left, back, right } = photos
  useEffect(() => {
    const v = viewer.current = new Viewer({ box: box.current!, canvas: canvas.current!, img: img.current! }, { photos: { front, left, back, right }, legs: held, auto }, setState)
    return () => { v.destroy(); viewer.current = null; setState('photo') }
    // `auto` only matters when it opens
  }, [front, left, back, right, held])

  const slider = state === 'ready' ? { role: 'slider', tabIndex: 0, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 360, 'aria-valuenow': 0, 'aria-valuetext': 'front' } : {}
  return <div ref={box} className="turn" {...slider}
    onPointerDown={e => viewer.current?.down(e.nativeEvent)} onPointerMove={e => viewer.current?.moved(e.nativeEvent)}
    onPointerUp={e => viewer.current?.up(e.nativeEvent)} onPointerCancel={e => viewer.current?.cancel(e.nativeEvent)}
    onKeyDown={e => viewer.current?.key(e.nativeEvent)}>
    <canvas ref={canvas} aria-hidden="true" />
    <img ref={img} alt={state === 'ready' ? '' : label} draggable={false} />
    {state === 'broken' && <p className="turn-note" role="status">Could not open the turn.</p>}
  </div>
}
