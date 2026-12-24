import type { Garment } from '../types'
import { GeminiError, MODELS, imagePart, post } from '../gemini/client'

export type Tags = Pick<Garment, 'name' | 'slot' | 'kind' | 'color' | 'pattern' | 'formality' | 'fit' | 'occasions' | 'seasons'> & { price?: number }

const en = (...v: string[]) => ({ type: 'STRING', enum: v })
const SCHEMA = {
  type: 'OBJECT',
  required: ['name', 'slot', 'kind', 'color', 'pattern', 'formality', 'fit', 'occasions', 'seasons'],
  properties: {
    name: { type: 'STRING' },
    slot: en('top', 'mid', 'outer', 'bottom', 'shoes'),
    kind: { type: 'STRING' },
    color: { type: 'STRING' },
    pattern: en('solid', 'subtle', 'bold'),
    formality: { type: 'NUMBER' },
    fit: en('slim', 'regular', 'loose'),
    occasions: { type: 'ARRAY', items: en('work', 'casual', 'evening', 'sport') },
    seasons: { type: 'ARRAY', items: en('warm', 'cold') },
    price: { type: 'NUMBER' },
  },
}

const PROMPT = `Describe the single main garment in this photo.
name: 2 to 4 words, colour first, like "Navy crew sweater".
slot: top = worn on skin (t-shirt, shirt, polo). mid = second layer worn indoors (sweater, hoodie, overshirt, blazer). outer = coat or jacket for outdoors. bottom. shoes.
kind: generic type, lowercase, no colour, like "crew sweater" or "straight jeans".
color: main fabric colour as #rrggbb. Correct for warm or dim lighting. Ignore the background.
pattern: solid, subtle (fine stripe, texture) or bold (large print, strong check).
formality: 1 gym, 2 relaxed, 3 smart casual, 4 smart, 5 formal. Halves allowed.
occasions: every one it suits. work = office with a smart casual dress code.
seasons: warm, cold, or both.
price: only if a price tag or web price is visible, number only.`

export async function tagGarment(photo: Blob, key: string): Promise<Tags> {
  const data = await post(`models/${MODELS.tag}:generateContent`, key, {
    contents: [{ parts: [{ text: PROMPT }, await imagePart(photo)] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0 },
  })
  const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('')
  if (!text) throw new GeminiError('Google returned no description for this photo.')
  return clean(JSON.parse(text))
}

/** Model output is untrusted: force it into the contract. */
export function clean(t: any): Tags {
  const pick = <T extends string>(v: any, allowed: T[], fallback: T): T => (allowed.includes(v) ? v : fallback)
  const list = <T extends string>(v: any, allowed: T[], fallback: T[]): T[] => {
    const out = allowed.filter(a => Array.isArray(v) && v.includes(a))
    return out.length ? out : fallback
  }
  return {
    name: String(t.name || 'New piece').slice(0, 60),
    slot: pick(t.slot, ['top', 'mid', 'outer', 'bottom', 'shoes'], 'top'),
    kind: String(t.kind || 'garment').toLowerCase().slice(0, 40),
    color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color.toLowerCase() : '#888888',
    pattern: pick(t.pattern, ['solid', 'subtle', 'bold'], 'solid'),
    formality: Math.min(5, Math.max(1, Math.round((Number(t.formality) || 3) * 2) / 2)),
    fit: pick(t.fit, ['slim', 'regular', 'loose'], 'regular'),
    occasions: list(t.occasions, ['work', 'casual', 'evening', 'sport'], ['casual']),
    seasons: list(t.seasons, ['warm', 'cold'], ['warm', 'cold']),
    price: Number(t.price) > 0 ? Number(t.price) : undefined,
  }
}
