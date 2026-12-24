import type { Garment, TryOnRequest } from '../types'
import { GeminiError, MODELS, fromBase64, imagePart, post, toBase64 } from '../gemini/client'

/** Bump when the prompt changes. New looks are saved under the new version, older ones stay visible. */
export const PROMPT_VERSION = 1

const ORDER = ['top', 'mid', 'outer', 'bottom', 'shoes']
const WEAR: Record<string, string> = {
  top: 'as the base layer', mid: 'open or closed over the base layer, base layer visible at the neck',
  outer: 'as the outermost layer, worn open', bottom: 'at the natural waist', shoes: 'on the feet',
}

export const inOrder = <T extends { garment: Garment }>(g: T[]): T[] =>
  [...g].sort((a, b) => ORDER.indexOf(a.garment.slot) - ORDER.indexOf(b.garment.slot))

/** Also used by the manual route: copy this into the Gemini app with the same photos. */
export function tryOnPrompt(people: number, garments: Garment[]): string {
  const lines = garments.map((g, i) =>
    `Image ${people + i + 1}: ${g.name} (${[g.fit && `${g.fit} fit`, g.kind].filter(Boolean).join(' ')}), ${WEAR[g.slot]}.`)
  return `Photorealistic full-body photograph of the exact person in image 1 wearing the garments listed below.

${people > 1 ? `Images 1 to ${people}: the same person. Image 1 sets pose and body. The others only confirm face and proportions.` : 'Image 1: the person.'}
${lines.join('\n')}

Person: keep face, hair, skin tone, height, shoulder width, waist and limb proportions exactly as in image 1. Do not slim, lengthen or beautify.
Garments: replace all clothing from image 1. Copy each garment's colour, fabric, pattern, collar, buttons, pockets, logos and length exactly. Show natural drape, folds and tension for the stated fit. Add no garment or accessory that is not listed.
Photo: standing, facing camera, head to shoes in frame with a small margin, plain light grey studio background, soft even daylight, eye-level camera, no text.`
}

export async function tryOn(req: TryOnRequest, key: string): Promise<Blob> {
  if (!req.person.length) throw new GeminiError('Add a full-body photo of yourself in Settings first.')
  const garments = inOrder(req.garments)
  const parts = [
    { text: tryOnPrompt(req.person.length, garments.map(g => g.garment)) },
    ...(await Promise.all([...req.person, ...garments.map(g => g.image)].map(imagePart))),
  ]
  const data = await post(`models/${MODELS.image}:generateContent`, key, {
    contents: [{ parts }],
    generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '9:16', imageSize: req.size } },
  })
  const found = data?.candidates?.[0]?.content?.parts?.find((p: any) => !p.thought && (p.inlineData ?? p.inline_data))
  const img = found?.inlineData ?? found?.inline_data
  if (!img) {
    const why = data?.promptFeedback?.blockReason ?? data?.candidates?.[0]?.finishReason ?? 'no reason given'
    throw new GeminiError(`Google returned no image (${why}).`)
  }
  return fromBase64(img.data, img.mimeType ?? img.mime_type ?? 'image/png')
}

export const TURN = `The person in this photo turns slowly through one full 360 degree rotation on the spot, then stops facing the camera again. Relaxed posture, arms slightly away from the body. Face, body, clothing, colours and fabric stay identical from every angle, and the fabric moves naturally. Locked camera, head to shoes always in frame, same plain background, no cuts, no text.`

/** Animates a finished still. Returns a playable video. */
export async function turnaround(still: Blob, key: string, seconds = 6): Promise<Blob> {
  const data = await post('interactions', key, {
    model: MODELS.video,
    input: [
      { type: 'image', data: await toBase64(still), mime_type: still.type || 'image/png' },
      { type: 'text', text: TURN },
    ],
    response_format: { type: 'video', aspect_ratio: '9:16', resolution: '720p', duration: `${seconds}s` },
  })
  const video = (data?.steps ?? [])
    .filter((s: any) => s.type === 'model_output')
    .flatMap((s: any) => s.content ?? [])
    .find((c: any) => c.type === 'video')
  if (video?.data) return fromBase64(video.data, video.mime_type ?? 'video/mp4')
  if (video?.uri) {
    const res = await fetch(video.uri, { headers: { 'x-goog-api-key': key } })
    if (res.ok) return res.blob()
  }
  throw new GeminiError('Google returned no video. Try again, or use a different still.')
}

export function lookKey(ids: string[], personIds: string[], size: string, version = PROMPT_VERSION): string {
  return `look:v${version}:${size}:${[...personIds].join(',')}:${[...ids].sort().join('+')}`
}

/** Every key this outfit may be saved under, best first: newest prompt, then the chosen size. */
export function lookKeys(ids: string[], personIds: string[], size: '1K' | '2K', version = PROMPT_VERSION): string[] {
  const sizes = size === '1K' ? ['1K', '2K'] : ['2K', '1K']
  return Array.from({ length: version }, (_, i) => version - i).flatMap(v => sizes.map(s => lookKey(ids, personIds, s, v)))
}
