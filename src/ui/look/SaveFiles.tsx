import type { SavedLook } from '../../types'
import { TURNS } from '../../tryon/parts'
import { legsToVideo } from '../../turn'
import { saveFile as save } from './save'

/** The photos and the turn of a look as ordinary files in Downloads. Nothing is sent anywhere. */
export function SaveFiles({ look, busy, run }: {
  look: SavedLook; busy: boolean; run: (label: string, job: (say: (text: string) => void) => Promise<void>) => void
}) {
  const turn = look.legs.length > 0
  const go = () => run('Saving the photos', async say => {
    for (const p of TURNS[4]) { const b = look.photos[p]; if (b) await save(b, `look-${p}`) }
    if (turn) await save(await legsToVideo(look.legs, d => say(`Making the video, ${Math.round(d * 100)}%. Keep the app open`)), 'look-turn')
    else if (look.clip) await save(look.clip, 'look-turn')
  })
  return <div className="row" data-own><button disabled={busy} onClick={go}>{turn || look.clip ? 'Save photos and video' : 'Save photos'}</button></div>
}
