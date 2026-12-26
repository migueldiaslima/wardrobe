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
  /** Coats only. Light = worn like a layer. Heavy = goes over a finished outfit. Guessed from the type when missing */
  coat?: 'light' | 'heavy'
  /**
   * What a tailor would say about the piece, for the try-on text: cut, length, buttons, stripes, stitching, logos.
   * Read from the photo. Missing = never read. Empty = read, nothing to say.
   */
  details?: string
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
  /** Every combination, without counting coats on top */
  outfitCount: number
  /** Outfits a person would call different */
  different: number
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
  /** Clearly different outfits added */
  different: number
  /** Heavy coats are judged by need: winter outfits it suits, those among them without a heavy coat yet, and all */
  need?: { suits: number; fresh: number; total: number }
  /** Light jackets only: finished outfits with a sweater or an open shirt they go over, and how many such outfits there are */
  over?: { outfits: Outfit[]; total: number }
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
  /** Clearly different outfits added */
  different: number
  helps: string
  /** Set for a heavy coat, see PurchaseReport */
  need?: { suits: number; fresh: number; total: number }
}

/** left = he faces the left edge of the picture, so his left side shows. A turn goes front, left, back, right, front. */
export type Pose = 'front' | 'left' | 'back' | 'right'

/** What a photo of the person shows. turned = slightly turned, face = close-up */
export type PersonRole = Pose | 'turned' | 'face'

/** One stretch of a turn, already cut into frames by src/turn */
export interface Leg { from: Pose; to: Pose; frames: Blob }

/** Everything saved for one outfit */
export interface SavedLook {
  /** Store key of the front photo. The other parts add a suffix, see tryon/parts.ts */
  key: string
  /** Garment ids */
  ids: string[]
  photos: Partial<Record<Pose, Blob>>
  /** In turning order. Empty until the turn is complete */
  legs: Leg[]
  /** A clip from before turns could be dragged */
  clip?: Blob
}

export interface City { name: string; lat: number; lon: number }

export interface Settings {
  geminiKey: string
  weights: Weights
  personImageIds: string[]
  /** What each photo of the person shows. Missing = by order: front, turned, face */
  personRoles?: Record<string, PersonRole>
  /** Off by default. Stills and clips through the API cost money. */
  allowPaid?: boolean
  /** Photos per turn: 2 = front and back, 4 = with both sides */
  turnPhotos?: 2 | 4
  /** Dollars per calendar month the app may spend by itself. Never leaves the device */
  monthlyLimit?: number
  /** Where the forecast is for. He typed it. Not synced */
  city?: City
  /** Colours of the showroom: the sand of the photos, or taken from the outfit */
  look?: 'sand' | 'outfit'
}
