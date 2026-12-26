import type { Garment, Pose, Slot } from '../types'
import { openShirt } from '../engine/engine'

// The words sent with the photos, by the app or by hand. The structure and the short sentences are proven: change with care.

/** What a photo of a look shows, for the screens. */
export const POSES: Record<Pose, string> = { front: 'front', left: 'left side', back: 'back', right: 'right side' }

/** As someone looking at you sees it: outside first, then down to the shoes. The proven texts use this order. */
const SEEN: Slot[] = ['outer', 'mid', 'top', 'bottom', 'shoes']
export const worn = (pieces: Garment[]): Garment[] => [...pieces].sort((a, b) => SEEN.indexOf(a.slot) - SEEN.indexOf(b.slot))

/** A shirt worn open is a layer, whatever it is on other days. */
const laid = (pieces: Garment[]): Garment[] => { const shirt = openShirt(pieces); return shirt ? pieces.map(g => (g === shirt ? { ...g, slot: 'mid' } : g)) : pieces }

const line = (s: string) => s.replace(/\s+/g, ' ').trim()
const sentence = (s: string) => line(s).replace(/[.,;:\s]+$/, '') + '.'
const lower = (s: string) => s[0].toLowerCase() + s.slice(1)

const words = (g: Garment) => `${g.kind} ${g.name}`.toLowerCase()
const isPolo = (g: Garment) => /\bpolo\b(?![ -]?neck)|\brugby\b/.test(words(g))
/** Layers that are worn open, so the piece below shows down the front. */
const opens = (g: Garment) => g.slot === 'outer'
  || (!isPolo(g) && /cardigan|blazer|overshirt|shacket|waistcoat|gilet|vest|jacket|\bzip|(^| )shirt\b/.test(words(g).replace(/sweat ?shirt|\bt[ -]shirt|half[ -]zip|quarter[ -]zip/g, '')))

/** "the t-shirt", or the name when there is no type. */
const call = (g: Garment) => 'the ' + (g.kind && g.kind !== 'garment' ? g.kind.toLowerCase() : lower(g.name))

function how(g: Garment, on: Garment[]): string {
  const under = on.filter(x => SEEN.indexOf(x.slot) > SEEN.indexOf(g.slot) && ['mid', 'top'].includes(x.slot))
  const over = on.filter(x => SEEN.indexOf(x.slot) < SEEN.indexOf(g.slot))
  if (g.slot === 'outer') return under.length ? `worn open over ${call(worn(under)[0])}` : 'worn closed'
  if (g.slot === 'mid') return under.length ? `worn ${opens(g) ? 'open ' : ''}over ${call(under[0])}` : ''
  if (g.slot !== 'top' || !over.length) return ''
  return over.every(opens) ? 'visible at the neck and down the open front' : 'visible only at the neck'
}

const fit = (g: Garment) => (g.fit && g.slot !== 'shoes' ? `${g.fit} fit` : '')
/** "White oxford" needs "oxford shirt" next to it, "Navy crew sweater" does not need "crew sweater". */
const kind = (g: Garment) => (!g.kind || g.kind === 'garment' || g.name.toLowerCase().includes(g.kind.toLowerCase()) ? '' : g.kind)

const front = (g: Garment, on: Garment[]) => {
  const details = line(g.details ?? '')
  // The details describe the cut better than one word. Said twice, it reads as two different things
  const size = g.fit && details.toLowerCase().includes(g.fit) ? '' : fit(g)
  const parts = [[kind(g), how(g, on), size].filter(Boolean).join(', '), details].filter(Boolean)
  return `${line(g.name)}: ${(parts.length ? parts : ['as in the photo']).map(sentence).join(' ')}`
}

/** From behind and from the side, buttons and chest logos would only invite mistakes. Cut and pattern stay. */
const FRONT_ONLY = /button|placket|zip|fly\b|logo|badge|patch|pocket|loop|chest|print|graphic|embroider|collar|neckline|lace|\bleft\b|\bright\b|\bfront\b/i
const cut = (g: Garment) => line(g.details ?? '').split(/[.,;]\s+/).filter(s => s && !FRONT_ONLY.test(s)).join(', ')
const again = (g: Garment) => {
  const same = g.slot === 'shoes' ? 'same shoes as in the front photo' : `same ${g.fit ? `${g.fit} fit` : 'cut'}, length, colour and pattern as in the front photo`
  return `${line(g.name)}: ${[same, cut(g)].filter(Boolean).map(sentence).join(' ')}`
}

/** One sentence from him about what was wrong. Used for one attempt. */
const fix = (note?: string) => (note && line(note) ? `\nImportant: ${sentence(line(note).slice(0, 240))}` : '')

export function frontText(clothes: Garment[], note?: string): string {
  const pieces = laid(clothes)
  return `Photorealistic full-body studio photo of the person in the attached photos, facing the camera, arms relaxed slightly away from the body. The person wears exactly the attached clothes, nothing else.
${worn(pieces).map(g => front(g, pieces)).join('\n')}
Copy colours, stripes, buttons, stitching and logos exactly from the photos. Keep the face, hair, height and body exactly. Do not slim the clothes. The clothes hang clean and pressed, with only a few soft natural folds. Copy no clothes, creases or wrinkles from the photos of the person. Background: plain warm beige studio wall and floor, clearly sand coloured, never white, grey or cream like the walls in the attached photos. Soft light, head to shoes in frame, no text.${fix(note)}`
}

const VIEW = {
  back: 'now seen exactly from behind',
  left: 'now seen exactly from the side, facing the left edge of the picture',
  right: 'now seen exactly from the side, facing the right edge of the picture',
}

/** own: a photo of him from that side goes along. It shows other clothes, so its use is spelled out. */
function otherText(pose: Exclude<Pose, 'front'>, pieces: Garment[], own: boolean, note?: string): string {
  return `The same person in the same outfit as in the front photo, same studio, light, camera distance and size in frame, ${VIEW[pose]}. Arms relaxed slightly away from the body.
${worn(laid(pieces)).map(again).join('\n')}
${own ? `The photo of the person ${pose === 'back' ? 'from behind' : 'from the side'} in other clothes only shows hair and body shape. ` : ''}Do not slim the clothes, add no logos. Head to shoes in frame, no text.${fix(note)}`
}
export const backText = (pieces: Garment[], own: boolean, note?: string) => otherText('back', pieces, own, note)
export const sideText = (side: 'left' | 'right', pieces: Garment[], own: boolean, note?: string) => otherText(side, pieces, own, note)

export const photoText = (pose: Pose, pieces: Garment[], own: boolean, note?: string): string =>
  pose === 'front' ? frontText(pieces, note) : pose === 'back' ? backText(pieces, own, note) : sideText(pose, pieces, own, note)

const AT: Record<Pose, string> = {
  front: 'facing the camera', left: 'facing the left edge of the picture', back: 'with the back to the camera', right: 'facing the right edge of the picture',
}

/** The turn always goes front, left edge, back, right edge, front. */
export function clipText(from: Pose, to: Pose): string {
  const half = (from === 'front' && to === 'back') || (from === 'back' && to === 'front')
  const past = half ? `, passes ${AT[from === 'front' ? 'left' : 'right']}` : ''
  return `The person turns slowly and smoothly on the spot, about ${half ? 'half' : 'a quarter'} of a full turn: starts ${AT[from]}${past}, and ends ${AT[to]}. Small steps, one direction only, never back. Eyes open, looking straight ahead in the direction the body faces. Locked camera, constant speed, no motion blur. Face, body, clothes, patterns and fabric texture stay identical from every angle. Same background, no cuts, no text, no speech.`
}
