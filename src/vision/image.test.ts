import { describe, expect, it } from 'vitest'
import { cropBoxToPixels } from './image'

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
