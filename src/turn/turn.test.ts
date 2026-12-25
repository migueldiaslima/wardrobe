import { describe, expect, it } from 'vitest'
import type { Pose } from '../types'
import { legsOf } from '../tryon/parts'
import { dragTo, easeBoth, frameAt, glide, nearest, ringOf, settle, slowDown, speedAt, wanted } from './motion'
import { PACK_TYPE, packFrames, readPack } from './pack'
import { difference, greyBlur, lessNoise, pickFrames } from './pick'

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

describe('frame picking', () => {
  /** Movement of a clip that eases in and out and rushes in the middle, plus grain */
  const clip = (n: number, noise = 0) => Array.from({ length: n }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / n) ** 2 * 5 + noise)
  const between = (moves: number[], picks: number[]) => [...picks, moves.length].slice(1).map((p, i) => sum(moves.slice(picks[i], p)))

  it('keeps the first frame, leaves out the last, never repeats one', () => {
    for (const [n, count] of [[95, 40], [71, 22], [95, 95], [95, 200], [3, 2], [1, 40]]) {
      const picks = pickFrames(clip(n, 0.3), count)
      expect(picks[0]).toBe(0)
      expect(picks).toHaveLength(Math.min(n, count))
      expect(picks.every((p, i) => p < n && (!i || p > picks[i - 1]))).toBe(true)
    }
  })
  it('takes even steps of movement, not of time', () => {
    const moves = clip(95, 0.3), picks = pickFrames(moves, 40)
    const steps = between(clip(95), picks), mean = sum(steps) / steps.length
    expect(Math.max(...steps)).toBeLessThan(mean * 2)
    // Even time steps would creep at both ends
    expect(picks[1]).toBeGreaterThan(5)
    expect(picks[21] - picks[20]).toBeLessThanOrEqual(2)
  })
  it('works for a clip at constant speed and for one where nothing moves', () => {
    for (const moves of [Array(80).fill(2), Array(80).fill(0)]) {
      const picks = pickFrames(moves, 40)
      expect(picks).toEqual(Array.from({ length: 40 }, (_, i) => i * 2))
    }
  })
  it('takes away grain but never the turn itself', () => {
    expect(lessNoise([1, 1, 1, 1])[0]).toBeGreaterThan(0.6)
    expect(Math.min(...lessNoise(clip(95, 0.3)))).toBeLessThan(0.1)
  })
  it('measures movement and ignores a flat picture', () => {
    const picture = (x: number) => { const p = new Uint8ClampedArray(16 * 8 * 4); for (let y = 0; y < 8; y++) p.fill(255, (y * 16 + x) * 4, (y * 16 + x + 3) * 4); return greyBlur(p, 16, 8) }
    expect(difference(picture(2), picture(2))).toBe(0)
    expect(difference(picture(2), picture(5))).toBeGreaterThan(difference(picture(2), picture(3)))
    expect(greyBlur(new Uint8ClampedArray(4 * 4 * 4).fill(200), 4, 4).every(v => Math.abs(v - 200) < 0.01)).toBe(true)
  })
})

describe('pack', () => {
  const frame = (text: string, type = 'image/webp') => new Blob([text], { type })
  const pack = packFrames({ width: 720, height: 1280, frames: [frame('one'), frame('three'), frame('5')] })

  it('gives back the same frames', async () => {
    expect(pack.type).toBe(PACK_TYPE)
    // The type can get lost on the way through Drive or a backup
    const p = await readPack(new Blob([pack]))
    expect([p.width, p.height, p.frames.length]).toEqual([720, 1280, 3])
    expect(p.frames.every(f => f.type === 'image/webp')).toBe(true)
    expect(await Promise.all(p.frames.map(f => f.text()))).toEqual(['one', 'three', '5'])
    expect((await readPack(packFrames({ width: 9, height: 16, frames: [frame('a', 'image/jpeg')] }))).frames[0].type).toBe('image/jpeg')
  })
  it('refuses everything else', async () => {
    await expect(readPack(new Blob([]))).rejects.toThrow('not a turn')
    await expect(readPack(new Blob(['this is a video, not a turn']))).rejects.toThrow('not a turn')
    const bytes = new Uint8Array(await pack.arrayBuffer())
    const change = (at: number, v: number) => { const b = bytes.slice(); b[at] = v; return new Blob([b]) }
    await expect(readPack(change(4, 9))).rejects.toThrow('newer version')
    for (const b of [change(5, 7), change(6, 0), change(6, 200), change(8, 0).slice(0, 14), change(12, 0), change(12, 99), new Blob([bytes.slice(0, -1)]), new Blob([bytes, 'x'])])
      await expect(readPack(b)).rejects.toThrow('damaged')
  })
  it('refuses to pack nothing or mixed types', () => {
    expect(() => packFrames({ width: 1, height: 1, frames: [] })).toThrow()
    expect(() => packFrames({ width: 1, height: 1, frames: [frame('a'), frame('b', 'image/jpeg')] })).toThrow()
  })
})

describe('position to frame', () => {
  const legs = (n: 2 | 4, ...counts: number[]) => legsOf(n).map(([from, to], i) => ({ from, to, count: counts[i % counts.length] }))
  const two = ringOf(legs(2, 40))!, four = ringOf(legs(4, 22))!

  it('joins 2 or 4 stretches', () => {
    expect(two.total).toBe(80)
    expect([0, 0.25, 0.5, 0.75, 1, -0.5].map(t => frameAt(two, t))).toEqual([0, 20, 40, 60, 0, 40])
    expect([0, 0.25, 0.5, 0.75, 2].map(t => frameAt(four, t))).toEqual([0, 22, 44, 66, 0])
  })
  it('goes by angle when stretches have different numbers of frames', () => {
    const uneven = ringOf(legs(2, 40, 20))!
    expect([0.25, 0.5, 0.75].map(t => frameAt(uneven, t))).toEqual([20, 40, 50])
  })
  it('never leaves the list and has no gap at the seams', () => {
    for (const r of [two, four]) {
      const seen = Array.from({ length: 2000 }, (_, i) => frameAt(r, i / 1000 - 1))
      expect(new Set(seen).size).toBe(r.total)
      expect(seen.every((f, i) => !i || [0, 1, 1 - r.total].includes(f - seen[i - 1]))).toBe(true)
    }
  })
  it('needs the full circle', () => {
    expect(ringOf([])).toBeUndefined()
    expect(ringOf(legs(2, 40).slice(0, 1))).toBeUndefined()
    expect(ringOf(legs(4, 22).filter((_, i) => i !== 2))).toBeUndefined()
    expect(ringOf(legs(2, 40, 0))).toBeUndefined()
    expect(ringOf([...legs(2, 40), ...legs(2, 40)])).toBeUndefined()
    const mixed: [Pose, Pose][] = [['front', 'back'], ['back', 'right'], ['right', 'front']]
    expect(ringOf(mixed.map(([from, to]) => ({ from, to, count: 20 })))?.total).toBe(60)
  })
})

describe('drag, glide and settle', () => {
  it('one width to the left is one turn forward', () => {
    expect(dragTo(0.25, -412, 412)).toBe(1.25)
    expect(dragTo(0.25, 103, 412)).toBe(0)
  })
  it('measures the speed of the last moment only', () => {
    const moves = [{ t: 0, turn: 0 }, { t: 400, turn: 0.1 }, { t: 450, turn: 0.2 }]
    expect(speedAt(moves, 460)).toBeCloseTo(2)
    expect(speedAt(moves, 700)).toBe(0)
    expect(speedAt([], 0)).toBe(0)
  })
  it('settles on a pose with a photo, the short way, and only when close', () => {
    const stops = [0, 0.5]
    expect(settle(0.47, stops)).toBe(0.5)
    expect(settle(0.97, stops)).toBe(1)
    expect(settle(-0.03, stops)).toBe(0)
    expect(settle(-0.46, stops)).toBe(-0.5)
    expect(settle(0.3, stops)).toBe(0.3)
    expect(settle(0.5, [])).toBe(0.5)
  })
  it('glides a little, lands on a pose when it comes close, and is never slow', () => {
    expect(glide(0.2, 0, [0, 0.5])).toEqual({ to: 0.2, ms: 0 })
    expect(glide(0.1, 0.5, [0, 0.5]).to).toBeCloseTo(0.2)
    expect(glide(0.3, 1, [0, 0.5]).to).toBe(0.5)
    expect(glide(0, -9, []).to).toBe(-0.4)
    for (const v of [0.1, 0.5, 2, 9]) for (const from of [0.01, 0.2, 0.49, 0.53]) {
      const { to, ms } = glide(from, v, [0, 0.5])
      expect(ms).toBeLessThanOrEqual(850)
      expect(Math.abs(to - from)).toBeLessThanOrEqual(0.47)
    }
  })
  it('eases from 0 to 1 without going back', () => {
    for (const ease of [easeBoth, slowDown]) {
      const s = Array.from({ length: 101 }, (_, i) => ease(i / 100))
      expect(s[0]).toBeCloseTo(0)
      expect(s[100]).toBeCloseTo(1)
      expect(s.every((v, i) => !i || v >= s[i - 1])).toBe(true)
    }
    expect(easeBoth(0.5)).toBeCloseTo(0.5)
    expect(easeBoth(0.02)).toBeLessThan(0.005)
  })
})

describe('which frames stay decoded', () => {
  it('stays within the room, this frame first, more ahead than behind', () => {
    const list = wanted(80, 78, true, 20)
    expect(list).toHaveLength(new Set(list).size)
    expect(list.length).toBeLessThanOrEqual(20)
    expect(list.slice(0, 4)).toEqual([78, 79, 0, 77])
    expect(wanted(80, 1, false, 20).slice(0, 4)).toEqual([1, 0, 79, 2])
  })
  it('leaves something close to every frame', () => {
    const list = wanted(80, 30, true, 20)
    for (let f = 0; f < 80; f++) expect(Math.min(...list.map(l => Math.min((l - f + 80) % 80, (f - l + 80) % 80)))).toBeLessThanOrEqual(5)
  })
  it('keeps everything when there is room', () => expect(wanted(12, 5, true, 20)).toHaveLength(12))
  it('finds the nearest one around the circle', () => {
    expect(nearest([10, 70], 79, 80)).toBe(70)
    expect(nearest([3, 70], 79, 80)).toBe(3)
    expect(nearest([], 5, 80)).toBeUndefined()
  })
})
