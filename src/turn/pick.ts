// Which frames of a clip to keep. Generated clips start and stop gently and rush in the middle, so equal time
// steps would make a drag stall. These functions find equal steps of visible movement instead.

/** RGBA pixels to a slightly blurred grey picture. The blur hides grain and compression noise. */
export function greyBlur(rgba: ArrayLike<number>, w: number, h: number): Float32Array {
  const grey = new Float32Array(w * h), out = new Float32Array(w * h)
  for (let i = 0; i < grey.length; i++) grey[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, n = 0
    for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { sum += grey[v * w + u]; n++ }
    out[y * w + x] = sum / n
  }
  return out
}

/** Mean absolute difference of two grey pictures. */
export function difference(a: Float32Array, b: Float32Array): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length
}

/**
 * Takes away most of what grain alone adds: three quarters gave the most even steps on clips with known angles.
 * At most a quarter of the usual movement, so a clip at constant speed keeps its steps.
 */
export function lessNoise(moves: number[]): number[] {
  const sorted = [...moves].sort((a, b) => a - b)
  const at = (q: number) => sorted[Math.floor(q * (sorted.length - 1))] ?? 0
  const floor = 0.75 * Math.min(at(0.05), at(0.5) / 3)
  return moves.map(m => Math.max(0, m - floor))
}

/**
 * moves[i] is the movement from frame i to frame i + 1. Returns the frames to keep, in order, each one once.
 * Always starts with frame 0. The last frame is left out: it is the first one of the next stretch.
 */
export function pickFrames(moves: number[], count: number): number[] {
  const last = moves.length
  const n = Math.max(1, Math.min(count, last))
  let steps = lessNoise(moves)
  if (!(steps.reduce((a, b) => a + b, 0) > 0)) steps = moves.map(() => 1)
  const total = steps.reduce((a, b) => a + b, 0)
  const picks = [0]
  let i = 0, sum = 0
  for (let k = 1; k < n; k++) {
    const target = (total * k) / n
    while (i < last - 1 && sum + steps[i] / 2 < target) sum += steps[i++]
    // Never twice the same frame, and leave enough for the picks still to come
    picks.push(Math.min(Math.max(i, picks[k - 1] + 1), last - n + k))
  }
  return picks
}
