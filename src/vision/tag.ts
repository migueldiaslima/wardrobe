import type { Garment } from '../types'
import { GeminiError, MODELS, imagePart, post } from '../gemini/client'

export type Tags = Pick<Garment, 'name' | 'slot' | 'kind' | 'color' | 'pattern' | 'formality' | 'fit' | 'occasions' | 'seasons'> & { price?: number }

const en = (...v: string[]) => ({ type: 'STRING', enum: v })

export const TAG_SCHEMA = {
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

export const TAG_PROMPT = `Describe the single main garment in this photo. Return JSON matching the schema.

name: 2 to 4 words, colour first, plain English, like "Navy crew sweater" or "Beige chinos".
slot:
- top: base layer worn directly on skin (t-shirt, tank, polo, oxford shirt, dress shirt, linen shirt, flannel shirt, long-sleeve tee).
- mid: second layer worn indoors over a top (sweater, jumper, cardigan, sweatshirt, hoodie, fleece, overshirt, shacket, blazer, waistcoat).
- outer: outdoor coat or weather jacket (wool coat, trench, parka, puffer, down jacket, rain jacket, bomber, leather jacket, denim jacket, field jacket).
- bottom: trousers, jeans, chinos, shorts, joggers, sweatpants, skirt.
- shoes: sneakers, trainers, boots, loafers, derbies, oxfords, sandals.
kind: generic garment type in lowercase with no colour, like "crew sweater", "straight jeans", "oxford shirt", "white leather sneakers".
color: true daylight #rrggbb hex of the main fabric area of the garment itself. Ignore hangers, tags, skin, floor, bed and background. Mentally white-balance warm indoor bulbs or cool shadows. Distinguish true black (#1b1b1d), charcoal (#383a3e), navy (#232f46), indigo denim (#2f415e) and off-white (#f2f0ea). Do not output pure #000000 or #ffffff unless truly extreme.
pattern:
- solid: uniform colour, including normal fabric weave (denim twill, pique, linen slub, light heather/marl) or a tiny chest logo.
- subtle: fine stripes, pinstripes, micro-check, herringbone, houndstooth, cable knit, ribbed texture pattern or muted small motifs.
- bold: large or high-contrast prints, graphics, slogans, wide stripes, tartan/plaid, floral, camo or strong colour-blocking.
formality: 1 gym/sport, 2 relaxed casual (tee, hoodie, shorts, puffer), 2.5 denim/everyday casual, 3 smart casual (polo, sweater, linen shirt, clean sneakers, overshirt), 3.5 smart casual plus (chinos), 4 smart/office (oxford shirt, blazer, tailored trousers, wool coat, loafers, chelsea boots), 5 formal. Halves allowed.
fit: slim, regular, or loose based on cut and drape (use regular for shoes).
occasions: every occasion it genuinely suits. work = smart-casual office (exclude gymwear and loud party pieces). casual = everyday wear. evening = dinner or night out. sport = athletic or gym wear only.
seasons:
- ["warm"] only: lightweight or summer-only pieces (shorts, linen shirt, polo, tank top, sandals, suede loafers).
- ["cold"] only: insulating or winter pieces (sweater, hoodie, sweatshirt, cardigan, fleece, flannel shirt, wool coat, puffer, parka, boots).
- ["warm", "cold"]: year-round staples (t-shirt, cotton or oxford shirt, jeans, chinos, tailored trousers, unstructured blazer, overshirt, sneakers, running shoes, training top).
price: only if a price tag or web price is clearly visible, plain number without currency symbol.`

export async function tagGarment(photo: Blob, key: string): Promise<Tags> {
  const data = await post(`models/${MODELS.tag}:generateContent`, key, {
    contents: [{ parts: [{ text: TAG_PROMPT }, await imagePart(photo)] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: TAG_SCHEMA,
    },
  })
  const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('')
  if (!text) throw new GeminiError('Google returned no description for this photo.')
  return clean(JSON.parse(text))
}

function normalizeHex(v: unknown): string {
  if (typeof v !== 'string') return '#888888'
  const raw = v.trim().replace(/^#/, '')
  if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw.toLowerCase()}`
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw
      .split('')
      .map(c => c + c)
      .join('')
      .toLowerCase()}`
  }
  return '#888888'
}

function parsePrice(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : undefined
  if (typeof v === 'string') {
    const cleaned = v.replace(/[^0-9.,]/g, '').trim()
    if (!cleaned) return undefined
    // The last separator followed by one or two digits is the decimal one: 39,95 and 1.299,00 and 1,299.00
    const m = /^(.*)[.,](\d{1,2})$/.exec(cleaned)
    const normalized = m ? `${m[1].replace(/[.,]/g, '')}.${m[2]}` : cleaned.replace(/[.,]/g, '')
    const n = Number(normalized)
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined
  }
  return undefined
}

/** Model output is untrusted: force it into the contract. */
export function clean(t: any): Tags {
  const src = t && typeof t === 'object' ? t : {}
  const pick = <T extends string>(v: any, allowed: T[], fallback: T): T => (allowed.includes(v) ? v : fallback)
  const list = <T extends string>(v: any, allowed: T[], fallback: T[]): T[] => {
    const out = allowed.filter(a => Array.isArray(v) && v.includes(a))
    return out.length ? out : fallback
  }
  return {
    name: String(src.name || 'New piece').trim().slice(0, 60) || 'New piece',
    slot: pick(src.slot, ['top', 'mid', 'outer', 'bottom', 'shoes'], 'top'),
    kind: String(src.kind || 'garment').trim().toLowerCase().slice(0, 40) || 'garment',
    color: normalizeHex(src.color),
    pattern: pick(src.pattern, ['solid', 'subtle', 'bold'], 'solid'),
    formality: Math.min(5, Math.max(1, Math.round((Number(src.formality) || 3) * 2) / 2)),
    fit: pick(src.fit, ['slim', 'regular', 'loose'], 'regular'),
    occasions: list(src.occasions, ['work', 'casual', 'evening', 'sport'], ['casual']),
    seasons: list(src.seasons, ['warm', 'cold'], ['warm', 'cold']),
    price: parsePrice(src.price),
  }
}
