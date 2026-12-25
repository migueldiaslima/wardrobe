import type { Garment, PersonRole } from '../types'
import { GeminiError, MODELS, ask, download, fromBase64, imagePart, post, toBase64 } from '../gemini/client'
import { worn } from './texts'

// Requests for photos and clips. Nothing here checks permission or money: only make.ts may call these.

export interface Shot { role: PersonRole | 'look'; image: Blob }

const SHOWS: Record<Shot['role'], string> = {
  look: 'The front photo of this look, to match exactly:',
  front: 'The person, from the front:', turned: 'The person, slightly turned:', face: 'The face of the person:',
  back: 'The person from behind, in other clothes:', left: 'The person from the side, in other clothes:', right: 'The person from the other side, in other clothes:',
}

/** Each photo goes with a line that says what it is, so pieces are never mixed up. */
export async function photoBody(text: string, shots: Shot[], garments: { garment: Garment; image: Blob }[]): Promise<unknown> {
  const order = worn(garments.map(g => g.garment)).map(g => garments.find(x => x.garment === g)!)
  const labelled = [...shots.map(s => [SHOWS[s.role], s.image] as const), ...order.map(g => [`${g.garment.name}:`, g.image] as const)]
  const parts = [{ text }, ...(await Promise.all(labelled.map(async ([label, image]) => [{ text: label }, await imagePart(image)]))).flat()]
  return { contents: [{ parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '9:16', imageSize: '2K' } } }
}

export const askPhoto = (body: unknown, key: string): Promise<any> => post(`models/${MODELS.image}:generateContent`, key, body)

export function readPhoto(data: any): Blob {
  const found = data?.candidates?.[0]?.content?.parts?.find((p: any) => !p.thought && (p.inlineData ?? p.inline_data))
  const img = found?.inlineData ?? found?.inline_data
  if (!img) {
    const why = data?.promptFeedback?.blockReason ?? data?.candidates?.[0]?.finishReason ?? 'no reason given'
    throw new GeminiError(`Google returned no picture (${why}).`, 200)
  }
  return fromBase64(img.data, img.mimeType ?? img.mime_type ?? 'image/png')
}

/** First picture = first frame, second picture = last frame. */
export async function clipBody(text: string, start: Blob, end: Blob, seconds: number): Promise<object> {
  const image = async (b: Blob) => ({ type: 'image', data: await toBase64(b), mime_type: b.type || 'image/jpeg' })
  return {
    model: MODELS.video,
    input: [await image(start), await image(end), { type: 'text', text }],
    response_format: { type: 'video', aspect_ratio: '9:16', resolution: '720p', duration: `${seconds}s` },
  }
}

/**
 * Starts a clip that Google makes in the background and keeps, so it can be asked for again by id.
 * If the model ever refuses to work in the background, the clip is made while waiting. Google still keeps it then.
 */
export async function startClip(body: object, key: string): Promise<any> {
  try { return await post('interactions', key, { ...body, background: true, store: true }) } catch (e) {
    if (!(e instanceof GeminiError && e.status === 400 && /background/i.test(e.message))) throw e
    return post('interactions', key, { ...body, store: true })
  }
}
export const askClip = (id: string, key: string): Promise<any> => ask(`interactions/${encodeURIComponent(id)}`, key)

/** Undefined while there is no video in the answer. */
export async function readClip(data: any, key: string): Promise<Blob | undefined> {
  const video = (data?.steps ?? []).filter((s: any) => s.type === 'model_output').flatMap((s: any) => s.content ?? []).find((c: any) => c.type === 'video')
  if (video?.data) return fromBase64(video.data, video.mime_type ?? 'video/mp4')
  if (video?.uri) return download(video.uri, key)
}

/** Any other word means Google is still working on it. */
export const OVER = ['failed', 'cancelled', 'incomplete', 'budget_exceeded', 'requires_action']
