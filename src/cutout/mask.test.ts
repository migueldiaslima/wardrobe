import { describe, expect, it } from 'vitest'
import { blur, boxOf, centre, finish, lay, mainParts, median3, resample } from './mask'

const W = 40, H = 30
const plane = (f: (x: number, y: number) => number, w = W, h = H) => Float32Array.from({ length: w * h }, (_, i) => f(i % w, Math.floor(i / w)))
const block = (x0: number, x1: number, y0 = 5, y1 = 25) => (x: number, y: number) => (x >= x0 && x < x1 && y >= y0 && y < y1 ? 1 : 0)

describe('masks', () => {
  it('blurs like a plain average, also at the edge', () => {
    const p = plane((x, y) => x * y), slow = (cx: number, cy: number, r: number) => {
      let s = 0, n = 0
      for (let y = Math.max(0, cy - r); y <= Math.min(H - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) { s += p[y * W + x]; n++ }
      return s / n
    }
    const b = blur(p, W, H, 3)
    for (const [x, y] of [[0, 0], [39, 29], [2, 15], [20, 10], [38, 1]]) expect(b[y * W + x]).toBeCloseTo(slow(x, y, 3), 2)
    expect(blur(plane(() => 1), W, H, 60).every(v => Math.abs(v - 1) < 1e-5)).toBe(true)
  })
  it('lays a small mask over its place and only there', () => {
    const out = new Float32Array(W * H)
    lay(out, W, H, new Float32Array(16).fill(1), 4, 4, { x: 10, y: 5, w: 20, h: 10 })
    expect(boxOf(out, W, H)).toEqual({ x0: 10, y0: 5, x1: 30, y1: 15 })
    expect(centre(out, W, H)).toBeCloseTo(20)
  })
  it('gives back the same mask at another size', () => {
    const m = plane(block(10, 30)), big = resample(m, W, H, { x: 0, y: 0, w: W, h: H }, W * 2, H * 2)
    expect(boxOf(big, W * 2, H * 2, 0.5)).toEqual({ x0: 20, y0: 10, x1: 60, y1: 50 })
    expect(boxOf(resample(m, W, H, { x: 5, y: 0, w: 30, h: H }, 30, H), 30, H, 0.5)).toMatchObject({ x0: 5, x1: 25 })
  })
  it('drops specks, keeps both shoes, and only the front of a front and back photo', () => {
    const speck = plane((x, y) => Math.max(block(5, 25)(x, y), x === 35 && y > 5 && y < 9 ? 1 : 0))
    expect(mainParts(speck, W, H)[6 * W + 35]).toBe(0)
    const two = plane((x, y) => Math.max(block(3, 16)(x, y), block(22, 36)(x, y)))
    expect(boxOf(mainParts(two, W, H), W, H)).toMatchObject({ x0: 3, x1: 36 })
    expect(boxOf(mainParts(two, W, H, 0.06, true), W, H)).toMatchObject({ x0: 3, x1: 16 })
    expect(boxOf(mainParts(speck, W, H, 0.06, true), W, H)).toMatchObject({ x0: 5, x1: 25 })
  })
  it('repairs one bad frame between two good ones, and leaves movement alone', () => {
    const a = Uint8Array.of(0, 9, 9, 0), gone = Uint8Array.of(0, 0, 0, 0), next = Uint8Array.of(0, 0, 9, 9), mid = Uint8Array.of(0, 9, 9, 9)
    expect([...median3(a, gone, a)]).toEqual([0, 9, 9, 0])
    expect([...median3(a, mid, next)]).toEqual([0, 9, 9, 9])
  })
  it('finds the true edge near a rough one and takes the wall out of it', () => {
    const w = 80, h = 60, px = new Uint8ClampedArray(w * h * 4)
    // Dark figure up to x = 40, one mixed column, then a light wall
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = x < 40 ? 40 : x === 40 ? 130 : 220; px.set([v, v, v, 255], 4 * (y * w + x)) }
    finish(px, w, h, plane(x => (x < 43 ? 1 : 0), w, h), 10)
    const at = (x: number) => [...px.slice(4 * (30 * w + x), 4 * (30 * w + x) + 4)]
    expect(at(30)[3]).toBe(255); expect(at(46)[3]).toBeLessThan(12); expect(at(70)[3]).toBe(0)
    expect(at(40)[3]).toBeGreaterThan(40); expect(at(40)[3]).toBeLessThan(215)
    // The mixed column now has the colour of the figure, not half of the wall
    expect(at(40)[0]).toBeLessThan(95)
  })
})
