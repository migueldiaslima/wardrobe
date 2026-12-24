import { describe, expect, it } from 'vitest'
import { removeBackgroundFromRgba } from './cutout'

function makeCanvas(
  w: number,
  h: number,
  paint: (x: number, y: number) => [number, number, number, number?],
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, a = 255] = paint(x, y)
      const i = (y * w + x) * 4
      buf[i] = r
      buf[i + 1] = g
      buf[i + 2] = b
      buf[i + 3] = a
    }
  }
  return buf
}

describe('removeBackgroundFromRgba', () => {
  it('removes a uniform studio background and trims tightly around the garment', () => {
    const w = 100
    const h = 100
    const rgba = makeCanvas(w, h, (x, y) => {
      // Navy sweater centered from (25..74, 20..79) on light grey backdrop
      if (x >= 25 && x < 75 && y >= 20 && y < 80) return [35, 47, 70]
      return [242, 240, 236]
    })

    const res = removeBackgroundFromRgba(rgba, w, h, { padding: 0.05 })
    expect(res.removedBackground).toBe(true)
    expect(res.foregroundRatio).toBeCloseTo(0.3, 1)
    // Trimmed output should be smaller than 100x100 and roughly 56x66 with padding
    expect(res.width).toBeLessThan(70)
    expect(res.height).toBeLessThan(75)
    // Corners of the trimmed padded output should be transparent
    expect(res.data[3]).toBe(0)
    // Center pixel should be opaque navy
    const mid = (Math.floor(res.height / 2) * res.width + Math.floor(res.width / 2)) * 4
    expect(res.data[mid + 3]).toBe(255)
    expect(res.data[mid]).toBe(35)
  })

  it('protects interior white highlights inside a garment from being erased', () => {
    const w = 80
    const h = 80
    const rgba = makeCanvas(w, h, (x, y) => {
      // White graphic/button inside a navy jacket on a white background
      if (x >= 34 && x < 46 && y >= 34 && y < 46) return [248, 248, 248]
      if (x >= 20 && x < 60 && y >= 15 && y < 65) return [30, 42, 68]
      return [250, 250, 250]
    })

    const res = removeBackgroundFromRgba(rgba, w, h, { padding: 0 })
    expect(res.removedBackground).toBe(true)
    expect(res.width).toBe(40)
    expect(res.height).toBe(50)
    const center = (25 * res.width + 20) * 4
    expect(res.data[center + 3]).toBe(255)
    expect(res.data[center]).toBe(248)
  })

  it('handles soft lighting gradients across a wall or bedsheet background', () => {
    const w = 80
    const h = 80
    const rgba = makeCanvas(w, h, (x, y) => {
      if (x >= 22 && x < 58 && y >= 18 && y < 62) return [95, 36, 48] // burgundy polo
      const shade = Math.round(235 - (x / w) * 30 - (y / h) * 20)
      return [shade, shade - 3, shade - 8]
    })

    const res = removeBackgroundFromRgba(rgba, w, h, { padding: 0.04 })
    expect(res.removedBackground).toBe(true)
    expect(res.foregroundRatio).toBeGreaterThan(0.18)
    expect(res.foregroundRatio).toBeLessThan(0.3)
  })

  it('falls back safely without erasing when foreground cannot be separated', () => {
    const w = 60
    const h = 60
    // Entire frame is one solid colour
    const solid = makeCanvas(w, h, () => [240, 240, 240])
    const res = removeBackgroundFromRgba(solid, w, h)
    expect(res.removedBackground).toBe(false)
    expect(res.width).toBe(w)
    expect(res.height).toBe(h)
    expect(res.data[3]).toBe(255)
  })
})
