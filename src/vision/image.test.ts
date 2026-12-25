import { describe, expect, it } from 'vitest'
import { cropBoxToPixels, fit } from './image'

describe('cropBoxToPixels', () => {
  it('converts a normalized crop box into padded pixel coordinates', () => {
    expect(cropBoxToPixels({ x: 0.2, y: 0.1, width: 0.5, height: 0.6 }, 1000, 1000, 0)).toEqual({
      sx: 200,
      sy: 100,
      sw: 500,
      sh: 600,
    })
    expect(cropBoxToPixels({ x: 0.2, y: 0.1, width: 0.5, height: 0.6 }, 1000, 1000, 0.04)).toEqual({
      sx: 180,
      sy: 76,
      sw: 540,
      sh: 648,
    })
  })

  it('clamps padded boxes to image bounds', () => {
    expect(cropBoxToPixels({ x: 0, y: 0, width: 1, height: 1 }, 800, 600, 0.1)).toEqual({
      sx: 0,
      sy: 0,
      sw: 800,
      sh: 600,
    })
  })
})

describe('fit', () => {
  it('limits the longest side and never enlarges', () => {
    expect(fit(1080, 2400, 1600)).toEqual({ width: 720, height: 1600 })
    expect(fit(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 })
    expect(fit(375, 500, 1600)).toEqual({ width: 375, height: 500 })
    expect(fit(5000, 1, 1600)).toEqual({ width: 1600, height: 1 })
  })
  it('keeps the full sharpness of a piece cropped from a screenshot', () => {
    const box = { x: 0.1, y: 0.2, width: 0.8, height: 0.5 }
    const full = cropBoxToPixels(box, 1080, 2400), small = cropBoxToPixels(box, 576, 1280)
    expect(fit(full.sw, full.sh, 1600)).toEqual({ width: full.sw, height: full.sh })
    expect(full.sw / small.sw).toBeCloseTo(1.875, 1)
  })
})
