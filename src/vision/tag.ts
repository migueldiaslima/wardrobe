import type { Garment } from '../types'
import { GeminiError, MODELS, imagePart, post } from '../gemini/client'
import { DETAILS_RULES, cleanDetails } from './details'
import { instructionForIssue, type PhotoIssue } from './quality'

/** Normalized bounding box in 0..1 image coordinates. */
export interface CropBox {
  x: number
  y: number
  width: number
  height: number
}

export type TagMode = 'auto' | 'wardrobe' | 'shop'

export interface TagOptions {
  mode?: TagMode
}

export type Tags = Pick<
  Garment,
  'name' | 'slot' | 'kind' | 'color' | 'pattern' | 'formality' | 'fit' | 'occasions' | 'seasons' | 'coat' | 'details'
> & {
  price?: number
  cropBox?: CropBox
  issue?: PhotoIssue
  instruction?: string
}

const en = (...v: string[]) => ({ type: 'STRING', enum: v })

export const TAG_SCHEMA = {
  type: 'OBJECT',
  required: ['name', 'slot', 'kind', 'color', 'pattern', 'formality', 'fit', 'occasions', 'seasons', 'details'],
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
    coat: en('light', 'heavy'),
    price: { type: 'NUMBER' },
    box_2d: { type: 'ARRAY', items: { type: 'INTEGER' } },
    photo_issue: en('ok', 'blurry', 'cutoff', 'multiple', 'none'),
    details: { type: 'STRING' },
  },
}

export const TAG_PROMPT = `Describe the single main garment in this photo. Return JSON matching the schema.

If this is an online shop screenshot, product page, or a photo of a model wearing several pieces:
- Tag ONLY the single product being sold. Use the product title, breadcrumb, active thumbnail, or central focus to identify which piece is for sale.
- Ignore other clothes the model is styled with (for example, ignore jeans or shoes when the listing is for a sweater).
- Ignore "Complete the look", "Similar items", and recommendation thumbnails.

name: 2 to 4 words, colour first, plain English, like "Navy crew sweater" or "Beige chinos".
slot:
- top: base layer worn directly on skin (t-shirt, tank, polo, oxford shirt, dress shirt, linen shirt, flannel shirt, long-sleeve tee).
- mid: second layer worn indoors over a top (sweater, jumper, cardigan, sweatshirt, hoodie, fleece, overshirt, shacket, blazer, waistcoat).
  Sweatshirts are always mid, with or without a hood, zip or print. Signs of a sweatshirt or sweater: thick or brushed fabric, ribbed cuffs and hem, visible knit. A long sleeve alone does not make a piece a top. If you cannot tell whether a long-sleeve piece without a shirt collar is thin or thick, choose mid.
- outer: outdoor coat or weather jacket (wool coat, trench, parka, puffer, down jacket, rain jacket, bomber, leather jacket, denim jacket, field jacket).
- bottom: trousers, jeans, chinos, shorts, joggers, sweatpants, skirt.
- shoes: sneakers, trainers, boots, loafers, derbies, oxfords, sandals.
kind: generic garment type in lowercase with no colour, like "crew sweater", "straight jeans", "oxford shirt", "white leather sneakers".
color: true daylight #rrggbb hex of the main fabric area of the target garment itself. Ignore hangers, tags, skin, floor, bed, web UI, other garments and background. Mentally white-balance warm indoor bulbs or cool shadows. Distinguish true black (#1b1b1d), charcoal (#383a3e), navy (#232f46), indigo denim (#2f415e) and off-white (#f2f0ea). Do not output pure #000000 or #ffffff unless truly extreme.
pattern:
- solid: uniform colour, including normal fabric weave (denim twill, pique, linen slub, light heather/marl) or a tiny chest logo.
- subtle: fine stripes, pinstripes, micro-check, herringbone, houndstooth, cable knit, ribbed texture pattern or muted small motifs.
- bold: large or high-contrast prints, graphics, slogans, wide stripes, tartan/plaid, floral, camo or strong colour-blocking.
formality: 1 gym/sport, 2 relaxed casual (tee, hoodie, shorts, puffer), 2.5 denim/everyday casual (jeans, joggers, cargo), 3 smart casual (polo, sweater, linen shirt, clean sneakers, overshirt), 3.5 smart casual plus (chinos, linen trousers, and any non-denim trousers with a clean, tapered or pleated cut), 4 smart/office (oxford shirt, blazer, tailored trousers, wool coat, loafers, chelsea boots), 5 formal. Halves allowed. Never rate non-denim trousers below 3 unless they are sweatpants, joggers or cargo.
coat: only for slot outer. light = worn like a layer, thin or medium fabric (denim jacket, bomber, thin zip jacket, short wool jacket, leather jacket, rain jacket). heavy = goes over a whole outfit for warmth (overcoat, long wool coat, puffer, parka, down jacket).
fit: slim, regular, or loose based on cut and drape (use regular for shoes).
occasions: every occasion it genuinely suits. work = smart-casual office (exclude gymwear and loud party pieces). casual = everyday wear. evening = dinner or night out. sport = athletic or gym wear only.
- Plain t-shirts in any colour, without a large print: work, casual and evening, because they are worn as the base layer.
- Jeans in good condition, carpenter jeans included: work, casual and evening. Only ripped or heavily distressed jeans are casual only.
- Linen trousers, chinos and other neat trousers: work, casual and evening.
seasons:
- ["warm"] only: lightweight or summer-only pieces (shorts, linen shirt, polo, tank top, sandals, suede loafers).
- ["cold"] only: insulating or winter pieces (sweater, hoodie, sweatshirt, cardigan, fleece, flannel shirt, wool coat, puffer, parka, boots).
- ["warm", "cold"]: year-round staples (t-shirt, cotton or oxford shirt, jeans, chinos, tailored trousers, unstructured blazer, overshirt, sneakers, running shoes, training top).
price: only if a price tag or store listing price for the main product is visible. Return the current selling price as a plain number without currency symbol. If there is a crossed-out original price and a lower sale price, return the lower sale price. Ignore shipping fees and prices on recommended items.
box_2d: [ymin, xmin, ymax, xmax] integers from 0 to 1000 tightly enclosing ONLY the target garment (exclude web page chrome, text, price labels, thumbnails, and other garments worn by a model).
photo_issue:
- "none": no garment or shoe is the subject of the photo (a room, a landscape, food, a document).
- "ok": the target garment is reasonably sharp, complete, and clearly identifiable (including a shop listing or model shot where one single product is clearly the item being sold).
- "blurry": too blurred or out of focus to see fabric colour, pattern, or shape clearly.
- "cutoff": a substantial part of the target garment is cut off outside the image edge.
- "multiple": several separate garments are shown together with no single clear product being sold (such as a pile of clothes, closet rack, or flat-lay of multiple pieces).
${DETAILS_RULES}`

const SHOP_ADDENDUM = `
This image is from a shop or product listing. Focus strictly on the product being sold, extract its current selling price if visible, and always return a tight box_2d around that product only.`

export function buildTagPrompt(mode: TagMode = 'auto'): string {
  return mode === 'shop' ? `${TAG_PROMPT}\n${SHOP_ADDENDUM}` : TAG_PROMPT
}

/** The free key allows a limited number of photos per minute. Waits and tries again instead of failing. */
async function patiently<T>(job: () => Promise<T>, waits = [15, 30, 45]): Promise<T> {
  for (const seconds of waits) {
    try { return await job() } catch (e) {
      if (!(e instanceof GeminiError) || (e.status !== 429 && e.status !== 503)) throw e
      await new Promise(r => setTimeout(r, seconds * 1000))
    }
  }
  return job()
}

/** One photo and one question to the free model, answered as JSON. */
async function ask(photo: Blob, key: string, prompt: string, schema: object): Promise<any> {
  const data = await post(`models/${MODELS.tag}:generateContent`, key, {
    contents: [{ parts: [{ text: prompt }, await imagePart(photo)] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: schema,
    },
  })
  const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('')
  if (!text) throw new GeminiError('Google returned no description for this photo.')
  try { return JSON.parse(text) } catch { throw new GeminiError('Google returned a description that could not be read.') }
}

export async function tagGarment(photo: Blob, key: string, options?: TagOptions): Promise<Tags> {
  return clean(await patiently(() => ask(photo, key, buildTagPrompt(options?.mode), TAG_SCHEMA)))
}

export const DETAILS_SCHEMA = { type: 'OBJECT', required: ['details'], properties: { details: { type: 'STRING' } } }

/** One call, no waiting: useDetails decides when to try again. `piece` says which one to describe when a photo shows several. */
export async function askDetails(photo: Blob, key: string, piece?: Pick<Garment, 'name' | 'kind'>): Promise<string> {
  const which = piece ? ` The owner saved it as ${JSON.stringify(`${piece.name} (${piece.kind})`)}. If the photo shows several pieces, describe that one.` : ''
  const answer = await ask(photo, key, `Describe the single main garment or pair of shoes in this photo.${which} Return JSON matching the schema.\n\n${DETAILS_RULES}`, DETAILS_SCHEMA)
  return cleanDetails(answer?.details) ?? ''
}

/** Tags a shop screenshot or model photo, focusing on the item being sold, its price, and crop box. */
export function tagShopScreenshot(photo: Blob, key: string): Promise<Tags> {
  return tagGarment(photo, key, { mode: 'shop' })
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

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
const round4 = (n: number) => Math.round(n * 10000) / 10000

/** Parses Gemini [ymin, xmin, ymax, xmax] (0..1000) or normalized {x, y, width, height} into a valid CropBox. */
export function parseCropBox(rawBox2d: unknown, rawCropBox?: unknown): CropBox | undefined {
  if (Array.isArray(rawBox2d) && rawBox2d.length === 4) {
    const nums = rawBox2d.map(Number)
    if (nums.every(Number.isFinite)) {
      const [y0, x0, y1, x1] = nums
      const scale = Math.max(Math.abs(y0), Math.abs(x0), Math.abs(y1), Math.abs(x1)) > 1 ? 1000 : 1
      const xmin = clamp01(Math.min(x0, x1) / scale)
      const xmax = clamp01(Math.max(x0, x1) / scale)
      const ymin = clamp01(Math.min(y0, y1) / scale)
      const ymax = clamp01(Math.max(y0, y1) / scale)
      const width = xmax - xmin
      const height = ymax - ymin
      if (width >= 0.03 && height >= 0.03) {
        return { x: round4(xmin), y: round4(ymin), width: round4(width), height: round4(height) }
      }
    }
  }
  if (rawCropBox && typeof rawCropBox === 'object') {
    const c = rawCropBox as Record<string, unknown>
    const x = Number(c.x)
    const y = Number(c.y)
    const width = Number(c.width)
    const height = Number(c.height)
    if ([x, y, width, height].every(Number.isFinite)) {
      const cx = clamp01(x)
      const cy = clamp01(y)
      const cw = clamp01(cx + width) - cx
      const ch = clamp01(cy + height) - cy
      if (cw >= 0.03 && ch >= 0.03) {
        return { x: round4(cx), y: round4(cy), width: round4(cw), height: round4(ch) }
      }
    }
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
  const cropBox = parseCropBox(src.box_2d, src.cropBox)
  const rawIssue = src.photo_issue ?? src.issue
  const issue: PhotoIssue | undefined =
    rawIssue === 'blurry' || rawIssue === 'cutoff' || rawIssue === 'multiple' || rawIssue === 'none' ? rawIssue : undefined
  const kind = String(src.kind || 'garment').trim().toLowerCase().slice(0, 40) || 'garment'
  // The model sometimes names a sweatshirt correctly and still files it as a top
  const layer = /sweat ?shirt|hoodie|hooded|sweater|jumper|pullover|cardigan|fleece|overshirt|shacket|blazer|waistcoat/.test(`${kind} ${String(src.name).toLowerCase()}`)
  const slot = pick(src.slot, ['top', 'mid', 'outer', 'bottom', 'shoes'], 'top')
  const out: Tags = {
    name: String(src.name || 'New piece').trim().slice(0, 60) || 'New piece',
    slot: slot === 'top' && layer ? 'mid' : slot,
    kind,
    color: normalizeHex(src.color),
    pattern: pick(src.pattern, ['solid', 'subtle', 'bold'], 'solid'),
    formality: Math.min(5, Math.max(1, Math.round((Number(src.formality) || 3) * 2) / 2)),
    fit: pick(src.fit, ['slim', 'regular', 'loose'], 'regular'),
    occasions: list(src.occasions, ['work', 'casual', 'evening', 'sport'], ['casual']),
    seasons: list(src.seasons, ['warm', 'cold'], ['warm', 'cold']),
    price: parsePrice(src.price),
  }
  if (out.slot === 'outer' && (src.coat === 'light' || src.coat === 'heavy')) out.coat = src.coat
  const details = cleanDetails(src.details)
  if (details !== undefined) out.details = details
  if (cropBox) out.cropBox = cropBox
  if (issue) {
    out.issue = issue
    out.instruction = instructionForIssue(issue)
  }
  return out
}
