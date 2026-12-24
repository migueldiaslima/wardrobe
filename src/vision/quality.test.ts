import { describe, expect, it } from 'vitest'
import { PHOTO_INSTRUCTIONS, analyzePhotoRgba, measureSharpness } from './quality'

function makeCanvas(
  w: number,
  h: number,
  paint: (x: number, y: number) => [number, number, number],
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = paint(x, y)
      const i = (y * w + x) * 4
      buf[i] = r
      buf[i + 1] = g
      buf[i + 2] = b
      buf[i + 3] = 255
    }
  }
  return buf
}

function boxBlur(rgba: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sr = 0
      let sg = 0
      let sb = 0
      let count = 0
      for (let dy = -radius; dy <= radius; dy++) {
        const ny = Math.min(h - 1, Math.max(0, y + dy))
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = Math.min(w - 1, Math.max(0, x + dx))
          const o = (ny * w + nx) * 4
          sr += rgba[o]
          sg += rgba[o + 1]
          sb += rgba[o + 2]
          count++
        }
      }
      const dst = (y * w + x) * 4
      out[dst] = Math.round(sr / count)
      out[dst + 1] = Math.round(sg / count)
      out[dst + 2] = Math.round(sb / count)
      out[dst + 3] = 255
    }
  }
  return out
}

describe('analyzePhotoRgba', () => {
  it('passes a sharp, centered single garment on a plain backdrop', () => {
    const img = makeCanvas(100, 100, (x, y) => {
      if (x >= 24 && x < 76 && y >= 18 && y < 82) {
        // Subtle knit stripe inside a navy sweater
        return y % 4 === 0 ? [42, 56, 82] : [32, 44, 66]
      }
      return [242, 240, 236]
    })
    const res = analyzePhotoRgba(img, 100, 100)
    expect(res.ok).toBe(true)
    expect(res.issue).toBeUndefined()
    expect(res.instruction).toBeUndefined()
    expect(res.clippedEdges).toBe(0)
    expect(res.components).toBe(1)
  })

  it('detects a blurry photo and returns one short instruction', () => {
    const sharp = makeCanvas(100, 100, (x, y) =>
      x >= 24 && x < 76 && y >= 18 && y < 82 ? [35, 47, 70] : [242, 240, 236],
    )
    const blurred = boxBlur(boxBlur(sharp, 100, 100, 4), 100, 100, 4)

    expect(measureSharpness(sharp, 100, 100)).toBeGreaterThan(measureSharpness(blurred, 100, 100) * 5)

    const res = analyzePhotoRgba(blurred, 100, 100)
    expect(res.ok).toBe(false)
    expect(res.issue).toBe('blurry')
    expect(res.instruction).toBe(PHOTO_INSTRUCTIONS.blurry)
  })

  it('detects a cut-off garment touching the frame edge', () => {
    // Sweater starts at y = 0 (top cut off across 50% of the top edge)
    const img = makeCanvas(100, 100, (x, y) =>
      x >= 25 && x < 75 && y < 65 ? [35, 47, 70] : [242, 240, 236],
    )
    const res = analyzePhotoRgba(img, 100, 100)
    expect(res.ok).toBe(false)
    expect(res.issue).toBe('cutoff')
    expect(res.clippedEdges).toBe(1)
    expect(res.instruction).toBe(PHOTO_INSTRUCTIONS.cutoff)
  })

  it('detects several separate garments in one photo', () => {
    // Navy sweater on left and olive chinos on right
    const img = makeCanvas(120, 100, (x, y) => {
      if (x >= 10 && x < 50 && y >= 20 && y < 80) return [35, 47, 70]
      if (x >= 70 && x < 110 && y >= 20 && y < 80) return [93, 97, 70]
      return [242, 240, 236]
    })
    const res = analyzePhotoRgba(img, 120, 100)
    expect(res.ok).toBe(false)
    expect(res.issue).toBe('multiple')
    expect(res.components).toBe(2)
    expect(res.instruction).toBe(PHOTO_INSTRUCTIONS.multiple)
  })

  it('does not falsely flag a matching pair of shoes as multiple garments', () => {
    // Two identical brown loafers side-by-side
    const img = makeCanvas(120, 100, (x, y) => {
      if (x >= 16 && x < 50 && y >= 25 && y < 75) return [109, 76, 54]
      if (x >= 70 && x < 104 && y >= 25 && y < 75) return [109, 76, 54]
      return [242, 240, 236]
    })
    const res = analyzePhotoRgba(img, 120, 100)
    expect(res.ok).toBe(true)
    expect(res.issue).toBeUndefined()
  })
})
