import type { Garment, Occasion, Season, Slot } from '../types'

// Pieces the adviser may recommend, from plain to daring and from smart to streetwear. No tight cuts.
// The picture of each one is public/ideas/<slug>.webp, drawn by tools/ideas. A photo under the same name replaces it.

export type Fabric = 'plain' | 'corduroy' | 'suede' | 'leather' | 'wool' | 'cable' | 'rib' | 'brushed' | 'waffle' | 'denim' | 'linen' | 'canvas' | 'fleece' | 'nylon' | 'poplin' | 'knit'
export type Style = 'smart' | 'base' | 'street'
export interface Idea extends Garment {
  slug: string
  /** Silhouette of the drawing, see tools/ideas */
  shape: string
  fabric: Fabric
  style: Style
  /** 0 to 1: how much the cut and the fabric stand out, before the colour */
  loud: number
  /** Euros, from high street to better high street */
  cost: [number, number]
  /** One thing a good shop assistant would add */
  tip: string
  /** What to type into the search of a shop */
  search: string
}

type Row = [kind: string, slot: Slot, shape: string, fabric: Fabric, style: Style, formality: number, occasions: Occasion[], seasons: Season[], loud: number, cost: [number, number],
  colours: Record<string, string>, tip: string, extra?: { search?: string; pattern?: Garment['pattern']; coat?: Garment['coat'] }]

const both: Season[] = ['warm', 'cold'], cold: Season[] = ['cold'], warm: Season[] = ['warm']
const all: Occasion[] = ['work', 'casual', 'evening'], day: Occasion[] = ['work', 'casual'], off: Occasion[] = ['casual'], free: Occasion[] = ['casual', 'evening'], smart: Occasion[] = ['work', 'evening']
const C = {
  black: '#1f1f21', 'washed black': '#3a3a3d', white: '#f3f1eb', cream: '#ebe1cd', ecru: '#e2d8c4', stone: '#bdb3a0', beige: '#c8b494', camel: '#b08a58', tan: '#a9713f', tobacco: '#8a5a33', rust: '#99492a',
  'dark brown': '#4a3226', chocolate: '#4b3329', 'washed brown': '#7a6151', burgundy: '#5a1f2b', navy: '#232f46', 'light blue': '#b9cde3', blue: '#4a6a94', indigo: '#33476a', 'light wash': '#93aac3', grey: '#8f9194', charcoal: '#3d3f43',
  'forest green': '#2f4637', olive: '#5d6146', sage: '#97a188', 'dusty green': '#6d7a66', 'pale pink': '#e3c6c4', oatmeal: '#d3c5ac',
}
const pick = (...n: (keyof typeof C)[]) => Object.fromEntries(n.map(k => [k, C[k]]))

const ROWS: Row[] = [
  // Tops
  ['relaxed oxford shirt', 'top', 'shirt', 'poplin', 'smart', 3.7, all, both, 0.1, [30, 60], pick('light blue', 'white', 'pale pink'), 'Leave the top button open and the sleeves rolled once. It also works open over a white t-shirt.', { search: 'relaxed oxford shirt' }],
  ['striped poplin shirt', 'top', 'shirt', 'poplin', 'smart', 3.7, all, both, 0.3, [30, 60], pick('blue', 'burgundy'), 'Fine stripes read as smart from close and as a colour from far. Keep the rest plain.', { search: 'striped poplin shirt', pattern: 'subtle' }],
  ['linen shirt', 'top', 'shirt', 'linen', 'base', 3, all, warm, 0.2, [30, 60], pick('white', 'sage', 'navy'), 'Creases belong to linen. Wear it untucked with wide trousers.', { search: 'relaxed linen shirt' }],
  ['open collar shirt', 'top', 'camp', 'linen', 'base', 2.8, free, warm, 0.45, [25, 50], pick('cream', 'rust', 'forest green'), 'Boxy and short, so it sits well over wide trousers.', { search: 'camp collar textured shirt' }],
  ['checked flannel shirt', 'top', 'shirt', 'brushed', 'street', 2.5, day, cold, 0.4, [25, 45], pick('rust', 'forest green'), 'Best open over a plain t-shirt, with nothing else patterned.', { search: 'checked flannel shirt', pattern: 'bold' }],
  ['denim shirt', 'top', 'shirt', 'denim', 'base', 2.6, day, both, 0.3, [30, 50], pick('blue', 'washed black'), 'Wear it with trousers that are clearly lighter or darker, not with jeans of the same blue.', { search: 'relaxed denim shirt' }],
  ['heavy boxy t-shirt', 'top', 'tee', 'plain', 'street', 2.2, day, both, 0.2, [15, 35], pick('washed brown', 'olive', 'burgundy', 'cream'), 'Dense cotton, over 220 grams. It holds its shape on its own at the office.', { search: 'heavyweight boxy t-shirt' }],
  ['knitted t-shirt', 'top', 'tee', 'knit', 'smart', 3.2, all, warm, 0.3, [25, 50], pick('navy', 'cream', 'camel'), 'As easy as a t-shirt, but it reads as a knit. Good for warm office days.', { search: 'knitted t-shirt' }],
  ['open collar knit polo', 'top', 'polo', 'knit', 'smart', 3.3, all, warm, 0.4, [25, 50], pick('chocolate', 'sage', 'cream'), 'No buttons, short sleeves. Smart enough for dinner without a layer.', { search: 'short sleeve knit polo' }],
  ['waffle long sleeve top', 'top', 'longtee', 'waffle', 'street', 2.3, day, cold, 0.35, [20, 40], pick('cream', 'rust'), 'Let it show under an open overshirt.', { search: 'waffle long sleeve t-shirt' }],
  // Layers
  ['corduroy overshirt', 'mid', 'overshirt', 'corduroy', 'base', 2.9, all, cold, 0.55, [35, 70], pick('burgundy', 'rust', 'olive', 'camel'), 'Wear it open over a t-shirt. The ribs catch the light, so keep the trousers smooth.', { search: 'corduroy overshirt' }],
  ['wool overshirt', 'mid', 'overshirt', 'wool', 'smart', 3.4, all, cold, 0.4, [45, 90], pick('charcoal', 'forest green', 'navy'), 'Between a shirt and a jacket. At the office it replaces the blazer.', { search: 'wool blend overshirt' }],
  ['cable knit sweater', 'mid', 'knit', 'cable', 'base', 3, all, cold, 0.55, [35, 80], pick('cream', 'forest green', 'burgundy'), 'The pattern is in the knit, so a plain t-shirt and plain trousers are enough.', { search: 'cable knit sweater' }],
  ['ribbed half zip', 'mid', 'halfzip', 'rib', 'smart', 3.2, all, cold, 0.35, [35, 70], pick('oatmeal', 'navy', 'forest green'), 'Zip half open over a white t-shirt.', { search: 'ribbed half zip sweater' }],
  ['textured zip knit', 'mid', 'zipknit', 'rib', 'street', 2.6, day, cold, 0.5, [40, 110], pick('chocolate', 'charcoal', 'sage'), 'A jacket and a sweater in one. It stays on indoors.', { search: 'knit zip cardigan' }],
  ['brushed knit sweater', 'mid', 'knit', 'brushed', 'street', 2.5, free, cold, 0.7, [35, 110], pick('light blue', 'rust', 'sage'), 'Soft and a bit hairy. The one loud piece of an outfit.', { search: 'mohair blend sweater' }],
  ['heavy boxy hoodie', 'mid', 'hoodie', 'fleece', 'street', 2, off, cold, 0.3, [35, 100], pick('washed brown', 'washed black', 'dusty green'), 'Short and wide, so the trousers still look long. A plain hem of t-shirt may show.', { search: 'boxy heavyweight hoodie' }],
  ['striped rugby shirt', 'mid', 'rugby', 'plain', 'street', 2.4, day, cold, 0.65, [30, 80], pick('navy', 'forest green'), 'Wide stripes, white collar. Wear it over a t-shirt with plain trousers.', { search: 'striped rugby polo', pattern: 'bold' }],
  ['fine roll neck', 'mid', 'rollneck', 'knit', 'smart', 3.8, all, cold, 0.3, [30, 70], pick('black', 'cream', 'forest green'), 'The quickest way to look dressed under a coat.', { search: 'merino roll neck' }],
  ['unstructured blazer', 'mid', 'blazer', 'wool', 'smart', 4, smart, both, 0.4, [80, 180], pick('navy', 'chocolate', 'charcoal'), 'Without padding it hangs like a cardigan. A plain t-shirt underneath is enough.', { search: 'unstructured blazer relaxed' }],
  // Jackets and coats
  ['suede jacket', 'outer', 'trucker', 'suede', 'smart', 3.4, all, cold, 0.65, [60, 250], pick('tan', 'dark brown'), 'Second hand is the way to get real suede for this money.', { search: 'suede jacket', coat: 'light' }],
  ['harrington jacket', 'outer', 'bomber', 'canvas', 'base', 2.9, day, cold, 0.35, [45, 90], pick('olive', 'navy', 'burgundy'), 'Short, so it goes well with a high waist and wide legs.', { search: 'harrington jacket', coat: 'light' }],
  ['denim jacket', 'outer', 'trucker', 'denim', 'street', 2.4, day, cold, 0.35, [40, 80], pick('indigo', 'washed black'), 'Not with jeans of the same colour.', { search: 'relaxed denim jacket', coat: 'light' }],
  ['work jacket', 'outer', 'chore', 'canvas', 'base', 2.7, day, cold, 0.4, [40, 90], pick('ecru', 'navy', 'tobacco'), 'Square, three pockets, stiff cotton. It gets better with wear.', { search: 'chore jacket', coat: 'light' }],
  ['varsity jacket', 'outer', 'varsity', 'wool', 'street', 2.1, off, cold, 0.9, [60, 150], pick('forest green', 'navy'), 'The outfit is about the jacket, so the rest stays plain.', { search: 'varsity jacket', coat: 'light' }],
  ['wool overcoat', 'outer', 'coat', 'wool', 'smart', 4.3, all, cold, 0.4, [100, 250], pick('camel', 'charcoal', 'dark brown'), 'Long and a little wide, so it closes over a sweater.', { search: 'wool blend overcoat', coat: 'heavy' }],
  // Bottoms
  ['wide wool trousers', 'bottom', 'pleated', 'wool', 'smart', 4, smart, both, 0.35, [40, 90], pick('grey', 'dark brown', 'navy'), 'One pleat, high waist, full length. They also work with a t-shirt.', { search: 'wide leg pleated trousers wool' }],
  ['wide corduroy trousers', 'bottom', 'pleated', 'corduroy', 'base', 2.9, all, cold, 0.6, [35, 70], pick('camel', 'olive', 'burgundy'), 'Texture below, smooth knit above.', { search: 'wide leg corduroy trousers' }],
  ['cargo trousers', 'bottom', 'cargo', 'canvas', 'street', 2, off, both, 0.55, [35, 70], pick('olive', 'stone', 'washed black'), 'Keep the top short or tucked, or everything looks wide.', { search: 'wide cargo trousers' }],
  ['relaxed straight jeans', 'bottom', 'jeans', 'denim', 'base', 2.5, all, both, 0.2, [30, 60], pick('light wash', 'ecru', 'washed black'), 'A light pair changes every dark sweater you put with it.', { search: 'relaxed straight jeans' }],
  ['relaxed chinos', 'bottom', 'pleated', 'plain', 'base', 3.3, all, both, 0.1, [30, 60], pick('beige', 'olive'), 'Lighter than your knit, so the two do not melt into one block.', { search: 'relaxed fit chinos' }],
  ['wide linen trousers', 'bottom', 'pleated', 'linen', 'smart', 3.4, all, warm, 0.35, [30, 60], pick('cream', 'navy'), 'For warm office days and evenings outside.', { search: 'wide linen trousers' }],
  // Shoes
  ['suede loafers', 'shoes', 'loafer', 'suede', 'smart', 3.9, all, both, 0.35, [50, 130], pick('dark brown', 'tan'), 'They dress up jeans at once. Thin socks in the colour of the trousers.', { search: 'suede loafers' }],
  ['leather loafers', 'shoes', 'loafer', 'leather', 'smart', 4.1, smart, both, 0.4, [60, 150], pick('black', 'burgundy'), 'With a slightly thick sole they carry wide trousers.', { search: 'chunky leather loafers' }],
  ['derby shoes', 'shoes', 'derby', 'leather', 'smart', 4, smart, both, 0.3, [60, 150], pick('black', 'dark brown'), 'A rounded toe looks right under a wide leg.', { search: 'leather derby shoes' }],
  ['chelsea boots', 'shoes', 'chelsea', 'suede', 'smart', 3.7, all, cold, 0.35, [60, 160], pick('dark brown', 'black'), 'No laces, so the trouser falls clean over them.', { search: 'chelsea boots' }],
  ['lace-up boots', 'shoes', 'lacer', 'leather', 'base', 3, day, cold, 0.45, [70, 180], pick('tan', 'dark brown'), 'For snow and rain, with jeans or corduroy.', { search: 'moc toe lace-up boots' }],
  ['retro runners', 'shoes', 'runner', 'nylon', 'street', 2.3, day, both, 0.5, [60, 130], pick('grey', 'navy', 'dusty green'), 'Suede and mesh in two tones. They break up a plain outfit.', { search: 'retro running sneakers suede' }],
  ['suede low sneakers', 'shoes', 'lowtop', 'suede', 'base', 2.6, day, both, 0.45, [50, 110], pick('forest green', 'dark brown', 'navy'), 'With a gum sole. The easy step away from white sneakers.', { search: 'suede sneakers gum sole' }],
  ['chunky skate sneakers', 'shoes', 'skate', 'suede', 'street', 2, off, both, 0.6, [50, 120], pick('black', 'stone'), 'They need a wide leg on top of them.', { search: 'chunky skate sneakers' }],
]

const dash = (s: string) => s.replace(/[^a-z]+/g, '-')
export const IDEAS: Idea[] = ROWS.flatMap(([kind, slot, shape, fabric, style, formality, occasions, seasons, loud, cost, colours, tip, extra = {}]) =>
  Object.entries(colours).map(([label, color]): Idea => ({
    id: `idea:${dash(label)}-${dash(kind)}`, slug: `${dash(label)}-${dash(kind)}`, name: `${label[0].toUpperCase()}${label.slice(1)} ${kind}`,
    slot, kind, color, pattern: extra.pattern ?? 'solid', formality, fit: 'loose', occasions, seasons, status: 'candidate', createdAt: 0, coat: extra.coat,
    shape, fabric, style, loud, cost, tip, search: `${label} ${extra.search ?? kind}`,
  })))
export const isIdea = (g: Garment): g is Idea => g.id.startsWith('idea:')
export const ideaOf = (id: string): Idea | undefined => IDEAS.find(i => i.id === id)
