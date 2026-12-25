import type { Pose } from '../types'

// Where he stands and which frame that is. A position is counted in turns: 0 = front, 0.25 = left, 0.5 = back,
// 0.75 = right, 1 = front again. It may run past 1 or below 0 while the finger keeps going.

const AT: Record<Pose, number> = { front: 0, left: 0.25, back: 0.5, right: 0.75 }
export const mod = (a: number, n: number) => ((a % n) + n) % n

interface Stretch { from: Pose; start: number; span: number; first: number; count: number }
export interface Ring { stretches: Stretch[]; total: number }

/** Joins the stretches into a full circle. Undefined when one is missing: then there is nothing to drag. */
export function ringOf(legs: { from: Pose; to: Pose; count: number }[]): Ring | undefined {
  let total = 0
  const stretches = legs.map(({ from, to, count }) => {
    const s = { from, start: AT[from], span: mod(AT[to] - AT[from], 1), first: total, count }
    total += count
    return s
  })
  const joined = legs.every((l, i) => l.count > 0 && l.to === legs[(i + 1) % legs.length].from)
  const once = Math.abs(stretches.reduce((a, s) => a + s.span, 0) - 1) < 1e-9
  return joined && once && legs.some(l => l.from === 'front') ? { stretches, total } : undefined
}

/** The frame that belongs to a position. Goes by angle, so stretches may have different numbers of frames. */
export function frameAt(ring: Ring, turn: number): number {
  const t = mod(turn, 1)
  const s = ring.stretches.find(s => t >= s.start && t < s.start + s.span) ?? ring.stretches[0]
  return (s.first + Math.round(((t - s.start) / s.span) * s.count)) % ring.total
}

/** Dragging one width to the left is one full turn forward. The near side of the body follows the finger. */
export const dragTo = (from: number, dx: number, width: number) => from - dx / width

/** Turns per second at the moment the finger leaves, from the last moves. Zero when it rested before. */
export function speedAt(moves: { t: number; turn: number }[], now: number): number {
  const last = moves.filter(m => now - m.t <= 100)
  if (last.length < 2) return 0
  const a = last[0], b = last[last.length - 1]
  return b.t - a.t < 8 ? 0 : ((b.turn - a.turn) / (b.t - a.t)) * 1000
}

/** How close to a pose he must stop to be pulled onto it: about 20 degrees */
export const PULL = 0.06

/** Where the turn ends up when it would stop at `turn`: on the nearest pose with a photo, or right there. */
export function settle(turn: number, stops: number[]): number {
  let best = turn, gap = PULL
  for (const s of stops) {
    const to = s + Math.round(turn - s)
    if (Math.abs(to - turn) <= gap) { best = to; gap = Math.abs(to - turn) }
  }
  return best
}

/** The movement after letting go: slows down evenly, never more than 0.4 of a turn. */
export function glide(turn: number, speed: number, stops: number[]): { to: number; ms: number } {
  const free = Math.max(-0.4, Math.min(0.4, speed * 0.2))
  const to = settle(turn + free, stops)
  const way = Math.abs(to - turn)
  if (!way) return { to, ms: 0 }
  const natural = speed && Math.sign(speed) === Math.sign(to - turn) ? (2000 * way) / Math.abs(speed) : Infinity
  return { to, ms: Math.max(180, Math.min(natural, 250 + way * 1250)) }
}

/** Starts fast, slows down evenly */
export const slowDown = (s: number) => 1 - (1 - s) ** 2
/** Gentle at both ends, even in between */
export const easeBoth = (s: number) => {
  const e = 0.2, v = 1 / (1 - e)
  if (s < e) return (v * s * s) / (2 * e)
  return s > 1 - e ? 1 - (v * (1 - s) ** 2) / (2 * e) : v * (s - e / 2)
}

const ANCHORS = 8

/**
 * Which frames to keep decoded, most urgent first: this one, more ahead than behind, and a few spread over
 * the whole circle, so a fast swipe always finds something close.
 */
export function wanted(total: number, frame: number, forward: boolean, room: number): number[] {
  const out = new Set([frame])
  const dir = forward ? 1 : -1
  const near = room >= total ? total : Math.max(1, room - ANCHORS)
  for (let d = 1; out.size < near; d++) {
    out.add(mod(frame + d * dir, total))
    if (d % 2 === 0 && out.size < near) out.add(mod(frame - (d / 2) * dir, total))
  }
  for (let i = 0; i < ANCHORS && out.size < room; i++) out.add(Math.round((i * total) / ANCHORS) % total)
  return [...out]
}

/** Steps between two frames on the circle, the short way */
export const gapOf = (a: number, b: number, total: number) => Math.min(mod(a - b, total), mod(b - a, total))

export function nearest(have: Iterable<number>, frame: number, total: number): number | undefined {
  let best: number | undefined, gap = Infinity
  for (const f of have) {
    const g = gapOf(f, frame, total)
    if (g < gap) { best = f; gap = g }
  }
  return best
}
