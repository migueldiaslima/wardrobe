export type Rgb = [number, number, number]
export const rgb = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => a.map((v, i) => v + (b[i] - v) * t) as Rgb
export const css = (c: Rgb) => `rgb(${c.map(Math.round).join(' ')})`

/** The colour a piece lends to the room: its own hue, clearer and light enough to read as a colour, dark enough for a headline. */
export function accent(hex: string): Rgb {
  const [r, g, b] = rgb(hex).map(v => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2
  let h = 0
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  // Black, grey and white have no hue of their own: a cool blue grey
  const grey = d < 0.035
  if (grey) h = 3.6
  const S = grey ? 0.14 : Math.max(0.24, Math.min(0.5, s * 1.4)), L = Math.max(0.36, Math.min(0.56, l + (l < 0.4 ? 0.22 : -0.1)))
  const c = (1 - Math.abs(2 * L - 1)) * S, x = c * (1 - Math.abs((h % 2) - 1)), m = L - c / 2
  const [R, G, B] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h) % 6]
  return [R, G, B].map(v => 255 * (v + m)) as Rgb
}
