import type { Garment, PersonRole, Pose, Settings } from '../types'
import { lookKey } from './looks'
import { TURNS, legKey, legsOf, photoKey } from './parts'
import { people, shotsFor } from './people'
import { SECONDS } from './spend'
import { POSES, clipText, photoText, worn } from './texts'

// The same work by hand in Google Flow, as a list of steps. Each step makes exactly one photo or one clip.

export interface FlowFile { name: string; /** Store key */ key: string; label: string }
export interface FlowStep {
  id: string
  /** Set for a photo */
  pose?: Pose
  /** Set for a clip */
  leg?: [Pose, Pose]
  title: string
  makes: string
  /** What to choose in Flow, in order */
  pick: string[]
  files: FlowFile[]
  text: (note?: string) => string
  done: boolean
  /** What must be there first */
  needs?: string
}

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'piece'
const YOU: Record<PersonRole, string> = { front: 'You, front', turned: 'You, slightly turned', face: 'Your face', back: 'You, back', left: 'You, left side', right: 'You, right side' }
const CREDITS = 3

/** `has` knows every key already saved. */
export function flowSteps(pieces: Garment[], settings: Settings, has: Set<string>): FlowStep[] {
  const me = people(settings).front
  if (!me || !pieces.length) return []
  const key = lookKey(me, pieces.map(g => g.id)), n = settings.turnPhotos ?? 2, order = worn(pieces)
  const ready = (p: Pose) => has.has(photoKey(key, p))
  const photos = TURNS[n].map((pose, i): FlowStep => {
    const shots = shotsFor(pose, settings)
    const files = [
      ...(pose === 'front' ? [] : [{ name: 'front-look.jpg', key, label: 'Finished front photo' }]),
      ...shots.map(([role, id]) => ({ name: `you-${role}.jpg`, key: id, label: YOU[role] })),
      ...order.filter(g => g.imageId).map(g => ({ name: `${slug(g.name)}.jpg`, key: g.imageId!, label: g.name })),
    ].map((f, j) => ({ ...f, name: `${j + 1}-${f.name}` }))
    return {
      id: pose, pose, files, title: `Photo ${i + 1} of ${n}: ${POSES[pose]}`,
      makes: pose === 'front' ? 'Makes one photo of you in the outfit, from the front. Free in Flow.' : `Makes one photo of the same look, ${pose === 'back' ? 'from the back' : `your ${POSES[pose]}`}. Free in Flow.`,
      pick: ['Agent off', 'Image', 'Nano Banana 3', '9:16', '2K', 'x1'],
      text: note => photoText(pose, pieces, shots.some(([r]) => r === pose), note),
      done: ready(pose), needs: pose === 'front' || ready('front') ? undefined : 'Needs the front photo first.',
    }
  })
  const clips = legsOf(n).map(([from, to], i): FlowStep => {
    const missing = [from, to].filter(p => !ready(p)), s = SECONDS[n]
    return {
      id: `leg-${from}-${to}`, leg: [from, to], title: `Clip ${i + 1} of ${n}: ${POSES[from]} to ${POSES[to]}`,
      makes: `Makes one ${s} second clip, ${n === 2 ? 'half' : 'a quarter'} of the turn. The full turn is ${n} separate clips, one per step. Uses ${s * CREDITS} Flow credits.`,
      pick: ['Agent off', 'Video', 'Frames', 'Omni Flash 1.2', `${s} s`, '720p', '9:16', 'x1'],
      files: [
        { name: `start-${from}.jpg`, key: photoKey(key, from), label: `Start frame: ${POSES[from]}` },
        { name: `end-${to}.jpg`, key: photoKey(key, to), label: `End frame: ${POSES[to]}` },
      ],
      text: () => clipText(from, to), done: has.has(legKey(key, from, to)),
      needs: missing.length ? `Needs the ${missing.map(p => POSES[p]).join(' and ')} photo first.` : undefined,
    }
  })
  return [...photos, ...clips]
}
