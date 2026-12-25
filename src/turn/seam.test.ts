import { describe, expect, it } from 'vitest'
import { cutAfter, moved, slideOf } from './seam'

const W = 60, H = 10
/** A dark figure on a light wall */
const figure = (at: number) => Float32Array.from({ length: W * H }, (_, i) => (Math.abs((i % W) - at) < 5 ? 20 : 200))

describe('seams of a turn', () => {
  it('leaves out frames that drift away after the pose was reached', () => {
    // Measured on the first real paid turn
    expect(cutAfter([5.9, 9, 13.5, 15.7, 20.1])).toBe(4)
  })
  it('sees the hop also when the clip ends on the photo itself', () => {
    expect(cutAfter([5.9, 13.5, 20.1, 0.1, 0])).toBe(4)
    expect(cutAfter([12, 8, 4, 0.2])).toBe(1)
  })
  it('keeps every frame when the clip simply arrives', () => {
    expect(cutAfter([20, 16, 12, 8, 4])).toBe(0)
    expect(cutAfter([5, 5, 5, 5])).toBe(0)
    expect(cutAfter([6])).toBe(0)
  })
  it('finds how far to slide, and in which direction', () => {
    expect(slideOf(figure(33), figure(30), W, H, 8) * W).toBeCloseTo(-3)
    expect(slideOf(figure(26), figure(30), W, H, 8) * W).toBeCloseTo(4)
    expect(moved(figure(26), figure(30), 4, W, H, 8)).toBe(0)
  })
  it('does not slide for a tiny difference', () => {
    expect(slideOf(figure(30), figure(30), W, H, 8)).toBe(0)
    expect(slideOf(figure(31), figure(30), W, H, 8)).toBe(0)
  })
})
