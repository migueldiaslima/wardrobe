// The arithmetic of a cutout, without a canvas or a model. A plane is one number per pixel, row by row.

export type Plane = Float32Array
/** Part of a picture: left, top, width, height */
export interface Rect { x: number; y: number; w: number; h: number }

/** Mean over a square of 2r + 1 pixels. The edge only counts pixels that exist. */
export function blur(src: Plane, w: number, h: number, r: number): Plane {
  const mid = new Float32Array(src.length), out = new Float32Array(src.length)
  for (let y = 0; y < h; y++) {
    const row = y * w
    let sum = 0
    for (let x = 0; x < Math.min(r, w); x++) sum += src[row + x]
    for (let x = 0; x < w; x++) {
      if (x + r < w) sum += src[row + x + r]
      if (x - r - 1 >= 0) sum -= src[row + x - r - 1]
      mid[row + x] = sum / (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1)
    }
  }
  const sum = new Float64Array(w)
  for (let y = 0; y < Math.min(r, h); y++) for (let x = 0; x < w; x++) sum[x] += mid[y * w + x]
  for (let y = 0; y < h; y++) {
    const add = y + r < h ? (y + r) * w : -1, cut = y - r - 1 >= 0 ? (y - r - 1) * w : -1
    const n = 1 / (Math.min(h - 1, y + r) - Math.max(0, y - r) + 1)
    for (let x = 0; x < w; x++) {
      if (add >= 0) sum[x] += mid[add + x]
      if (cut >= 0) sum[x] -= mid[cut + x]
      out[y * w + x] = sum[x] * n
    }
  }
  return out
}

/** The value of a small plane at a point between its pixels. */
function at(m: Plane, w: number, h: number, x: number, y: number): number {
  x = Math.max(0, Math.min(w - 1, x)); y = Math.max(0, Math.min(h - 1, y))
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0
  return (m[y0 * w + x0] * (1 - fx) + m[y0 * w + x1] * fx) * (1 - fy) + (m[y1 * w + x0] * (1 - fx) + m[y1 * w + x1] * fx) * fy
}

/** Lays a mask of `mw` by `mh` that covers `rect` over a plane of w by h. The larger value wins. `fade` softens its upper edge. */
export function lay(out: Plane, w: number, h: number, m: Plane, mw: number, mh: number, rect: Rect, fade = false): void {
  const x0 = Math.max(0, Math.round(rect.x)), x1 = Math.min(w, Math.round(rect.x + rect.w)), y0 = Math.max(0, Math.round(rect.y)), y1 = Math.min(h, Math.round(rect.y + rect.h))
  for (let y = y0; y < y1; y++) {
    const v = (y + 0.5 - rect.y) / rect.h, k = fade ? Math.max(0, Math.min(1, (v - 0.15) / 0.2)) : 1
    if (k) for (let x = x0; x < x1; x++) {
      const a = k * at(m, mw, mh, ((x + 0.5 - rect.x) / rect.w) * mw - 0.5, v * mh - 0.5)
      if (a > out[y * w + x]) out[y * w + x] = a
    }
  }
}

/** Another size, or another part, of the same mask. */
export function resample(m: Plane, w: number, h: number, part: Rect, ow: number, oh: number): Plane {
  const out = new Float32Array(ow * oh)
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const sx = part.x + ((x + 0.5) / ow) * part.w - 0.5, sy = part.y + ((y + 0.5) / oh) * part.h - 0.5
    if (sx > -1 && sy > -1 && sx < w && sy < h) out[y * ow + x] = at(m, w, h, sx, sy)
  }
  return out
}

export interface Box { x0: number; y0: number; x1: number; y1: number }
/** Where the mask is above `min`. A row or a column needs more than two such pixels. */
export function boxOf(m: Plane, w: number, h: number, min = 0.4, from = 0): Box | undefined {
  const cols = new Uint16Array(w), rows = new Uint16Array(h)
  for (let y = from; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x] > min) { cols[x]++; rows[y]++ }
  const x0 = cols.findIndex(n => n > 2), y0 = rows.findIndex(n => n > 2)
  return x0 < 0 || y0 < 0 ? undefined : { x0, y0, x1: cols.findLastIndex(n => n > 2) + 1, y1: rows.findLastIndex(n => n > 2) + 1 }
}

/** The middle of all of it, left to right. */
export function centre(m: Plane, w: number, h: number): number {
  let sum = 0, all = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = m[y * w + x]; sum += a * (x + 0.5); all += a }
  return all ? sum / all : w / 2
}

/**
 * Keeps the parts that matter: whatever is at least `least` of the largest one. With `single`, two parts of about the same
 * size next to each other are a front and a back in one shop photo: only the left one, the front, stays.
 */
export function mainParts(m: Plane, w: number, h: number, least = 0.03, single = false): Plane {
  const mark = new Int32Array(m.length), todo = new Int32Array(m.length)
  const parts: { n: number; x0: number; x1: number }[] = [{ n: 0, x0: 0, x1: 0 }]
  for (let i = 0; i < m.length; i++) if (m[i] > 0.4 && !mark[i]) {
    const id = parts.length, p = { n: 0, x0: w, x1: 0 }
    let top = 0
    parts.push(p); todo[top++] = i; mark[i] = id
    while (top) {
      const j = todo[--top], x = j % w
      p.n++; p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x)
      for (const k of [x ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (k >= 0 && k < m.length && m[k] > 0.4 && !mark[k]) { mark[k] = id; todo[top++] = k }
    }
  }
  const most = Math.max(...parts.map(p => p.n)), big = parts.filter(p => p.n > 0.6 * most)
  const front = single && big.length > 1 ? big.reduce((a, b) => (a.x0 <= b.x0 ? a : b)) : undefined
  const lone = front && big.every(p => p === front || p.x0 > front.x1) ? front : undefined
  const keep = parts.map(p => p.n > 0 && (lone ? p === lone : p.n >= least * most))
  // The soft edge around a part that stays also stays
  const near = blur(Float32Array.from(mark, id => (keep[id] ? 1 : 0)), w, h, 2)
  return m.map((a, i) => (near[i] > 0 ? a : 0))
}

/** The middle one of three frames. An edge that moves on stays as it is, a mistake in a single frame goes. */
export function median3(a: Uint8Array, b: Uint8Array, c: Uint8Array): Uint8Array {
  const out = new Uint8Array(b.length)
  for (let i = 0; i < b.length; i++) out[i] = Math.max(Math.min(a[i], b[i]), Math.min(Math.max(a[i], b[i]), c[i]))
  return out
}

const half = (p: Plane, w: number, h: number): Plane => {
  const W = w >> 1, H = h >> 1, out = new Float32Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * y * w + 2 * x; out[y * W + x] = (p[i] + p[i + 1] + p[i + w] + p[i + w + 1]) / 4 }
  return out
}

/**
 * The rough mask gets the edges of the picture itself (guided filter, He et al.), and loses the colour of the old background
 * along them. Changes `rgba` in place. Width and height must be even. `r` is about a hundredth of the person's height.
 * Hair stays soft. From the row `crisp` on, where there are only clothes and shoes, half seen things such as a shadow go.
 */
export function finish(rgba: Uint8ClampedArray, w: number, h: number, rough: Plane, r: number, crisp = h): void {
  const n = w * h, W = w >> 1, H = h >> 1, N = W * H, R = Math.max(2, r >> 1)
  const I = [0, 1, 2].map(c => { const p = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = rgba[4 * i + c] / 255; return p })
  const sure = rough.map(a => (a > 0.5 ? 1 : 0))
  const hard = half(blur(blur(sure, w, h, 2), w, h, 2), w, h), S = I.map(p => half(p, w, h))
  const times = (a: Plane, b: Plane) => { const o = new Float32Array(N); for (let i = 0; i < N; i++) o[i] = a[i] * b[i]; return blur(o, W, H, R) }
  const mean = S.map(p => blur(p, W, H, R)), mp = blur(hard, W, H, R), ip = S.map(p => times(p, hard))
  const [rr, rg, rb, gg, gb, bb] = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2]].map(([a, b]) => times(S[a], S[b]))
  const A = [0, 1, 2].map(() => new Float32Array(N)), B = new Float32Array(N), E = 2e-4
  for (let i = 0; i < N; i++) {
    const m0 = mean[0][i], m1 = mean[1][i], m2 = mean[2][i], p = mp[i]
    const a = rr[i] - m0 * m0 + E, b = rg[i] - m0 * m1, c = rb[i] - m0 * m2, d = gg[i] - m1 * m1 + E, e = gb[i] - m1 * m2, f = bb[i] - m2 * m2 + E
    const u = ip[0][i] - m0 * p, v = ip[1][i] - m1 * p, z = ip[2][i] - m2 * p
    const A0 = d * f - e * e, A1 = c * e - b * f, A2 = b * e - c * d, det = 1 / (a * A0 + b * A1 + c * A2)
    const x0 = (A0 * u + A1 * v + A2 * z) * det, x1 = (A1 * u + (a * f - c * c) * v + (b * c - a * e) * z) * det, x2 = (A2 * u + (b * c - a * e) * v + (a * d - b * b) * z) * det
    A[0][i] = x0; A[1][i] = x1; A[2][i] = x2; B[i] = p - x0 * m0 - x1 * m1 - x2 * m2
  }
  const full: Rect = { x: 0, y: 0, w: W, h: H }
  const [a0, a1, a2, b0] = [...A, B].map(p => resample(blur(p, W, H, R), W, H, full, w, h))
  const reach = Math.round(r * 1.2), wide = blur(rough.map(a => (a > 0.35 ? 1 : 0)), w, h, reach), deep = blur(sure, w, h, reach)
  const alpha = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    if (wide[i] < 1e-5) continue
    const g = a0[i] * I[0][i] + a1[i] * I[1][i] + a2[i] * I[2][i] + b0[i]
    const t = Math.max(0, Math.min(1, ((i / w | 0) - crisp) / (0.04 * h))), from = 0.12 + 0.26 * t, to = 0.88 - 0.14 * t
    alpha[i] = deep[i] > 1 - 1e-5 ? 1 : Math.max(0, Math.min(1, (g - from) / (to - from)))
  }
  // Colour of what is in front and behind, near every pixel of the edge
  const front = blur(alpha, w, h, reach)
  for (let c = 0; c < 3; c++) {
    const P = I[c], fa = new Float32Array(n), ba = new Float32Array(n)
    for (let i = 0; i < n; i++) { fa[i] = P[i] * alpha[i]; ba[i] = P[i] - fa[i] }
    const fb = blur(fa, w, h, reach), bg = blur(ba, w, h, reach)
    for (let i = 0; i < n; i++) {
      const a = alpha[i]
      if (a <= 0 || a >= 1) continue
      const f = fb[i] / (front[i] + 1e-4), b = bg[i] / (1 - front[i] + 1e-4)
      rgba[4 * i + c] = 255 * (f + a * (P[i] - a * f - (1 - a) * b))
    }
  }
  for (let i = 0; i < n; i++) rgba[4 * i + 3] = 255 * alpha[i]
}
