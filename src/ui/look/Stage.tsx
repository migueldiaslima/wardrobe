import { useEffect, useState } from 'react'
import type { Garment, Pose, SavedLook } from '../../types'
import { TURNS } from '../../tryon/parts'
import { POSES } from '../../tryon/texts'
import { Turn } from '../../turn'
import { cap } from '../parts'
import { Board } from './Board'
import { useObjectUrl } from './useLook'

type View = 'turn' | Pose

function Still({ photo, label }: { photo?: Blob; label: string }) {
  const url = useObjectUrl(photo)
  return <div className="stage tall">{url && <img src={url} alt={label} />}</div>
}
function OldClip({ clip, label }: { clip: Blob; label: string }) {
  const url = useObjectUrl(clip), [bad, setBad] = useState(false)
  return <div className="stage tall">{bad ? <p>This phone cannot play the clip.</p> : url && <video src={url} autoPlay loop muted playsInline aria-label={label} onError={() => setBad(true)} />}</div>
}

/** The look as well as it exists: a turn to drag, an old clip, a photo, or the pieces laid out. */
export function Stage({ look, on, busy }: { look?: SavedLook; on: Garment[]; busy: string }) {
  const [view, setView] = useState<View>('turn')
  useEffect(() => setView('turn'), [look?.key])
  const label = `You wearing ${on.map(g => g.name).join(', ')}`
  const moves = !!look && (look.legs.length > 0 || !!look.clip)
  const views: View[] = look ? [...(moves ? ['turn' as const] : []), ...TURNS[4].filter(p => look.photos[p])] : []
  const now = views.includes(view) ? view : views[0]
  return <div className="figure">
    <div className="figure-in">
      {!look ? <div className={`stage ${on.length ? 'pieces-only' : ''}`}>{on.length ? <Board on={on} /> : <p>Pick pieces below to build an outfit.</p>}</div>
        : now !== 'turn' ? <Still photo={look.photos[now]} label={`${label}, ${POSES[now]}`} />
        : look.legs.length ? <Turn photos={look.photos} legs={look.legs} label={label} /> : <OldClip clip={look.clip!} label={label} />}
      {busy && <p className="busy" role="status">{busy}</p>}
    </div>
    {views.length > 1 && <div className="chips views" role="group" aria-label="View">{views.map(v =>
      <button key={v} aria-pressed={v === now} onClick={() => setView(v)}>{cap(v)}</button>)}</div>}
  </div>
}
