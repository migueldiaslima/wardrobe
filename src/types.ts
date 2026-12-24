// THE CONTRACT. Only the orchestrator edits this file.
// Every module imports its types from here and nothing else crosses folders.

export type Slot = 'top' | 'mid' | 'outer' | 'bottom' | 'shoes'
export type Occasion = 'work' | 'casual' | 'evening' | 'sport'
export type Season = 'warm' | 'cold'
export type Pattern = 'solid' | 'subtle' | 'bold'

export interface Garment {
  id: string
  name: string
  slot: Slot
  /** e.g. "oxford shirt", "straight jeans" */
  kind: string
  /** Main colour, #rrggbb */
  color: string
  pattern: Pattern
  /** 1 = gym, 2 = relaxed, 3 = smart casual, 4 = smart, 5 = formal */
  formality: number
  fit?: 'slim' | 'regular' | 'loose'
  /** Thin or cheap fabric: fine under a layer, weak on its own at the office */
  thin?: boolean
  occasions: Occasion[]
  seasons: Season[]
  price?: number
  /** Key of the photo in the image store */
  imageId?: string
  /** owned = in the wardrobe, candidate = considering buying */
  status: 'owned' | 'candidate'
  createdAt: number
}

export interface Outfit {
  items: Garment[]
  /** 0 to 1 */
  quality: number
}

/** How often each occasion happens, days per typical week */
export type Weights = Record<Occasion, number>

export interface ContextScore {
  occasion: Occasion
  season: Season
  /** Outfits you can actually build */
  count: number
  /** Same, after discounting near duplicates and weak matches */
  effective: number
  /** 0 to 1, how well this context is covered */
  coverage: number
}

export interface WardrobeScore {
  /** 0 to 100 */
  total: number
  contexts: ContextScore[]
  outfitCount: number
}

export interface PurchaseReport {
  candidate: Garment
  verdict: 'buy' | 'maybe' | 'skip'
  before: WardrobeScore
  after: WardrobeScore
  /** Points added to the wardrobe score */
  gain: number
  /** gain divided by the gain of the best generic purchase, 0 to 1+ */
  efficiency: number
  newOutfits: Outfit[]
  /** Owned pieces that already do the same job */
  duplicates: { garment: Garment; similarity: number }[]
  /** Price divided by new outfits, when a price is known */
  costPerOutfit?: number
  reasons: string[]
}

export interface Suggestion {
  label: string
  candidate: Garment
  gain: number
  newOutfits: number
  helps: string
}

export interface TryOnRequest {
  /** Body photos first, then a face close-up */
  person: Blob[]
  garments: { garment: Garment; image: Blob }[]
  size: '1K' | '2K'
}

export interface Settings {
  geminiKey: string
  weights: Weights
  personImageIds: string[]
  /** Off by default. Stills and clips through the API cost money. */
  allowPaid?: boolean
}
