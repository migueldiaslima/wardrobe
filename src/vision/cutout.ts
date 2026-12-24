import type { CropBox } from './tag'
import { cropBoxToPixels } from './image'

export interface CutoutOptions {
  /** Optional normalized crop box (e.g. from a shop screenshot) applied before background removal. */
  cropBox?: CropBox
  /** Max pixel dimension of the cutout output. Defaults to 960. */
  maxSize?: number
  /** Perceptual RGB distance threshold for background similarity. Defaults to 36. */
  tolerance?: number
  /** Maximum local color step allowed while flood-filling across gradients/shadows. Defaults to 18. */
  edgeThreshold?: number
  /** Margin around the trimmed garment as a fraction of its larger dimension. Defaults to 0.05. */
  padding?: number
}

export interface RgbaCutoutResult {
  data: Uint8ClampedArray
  width: number
  height: number
  removedBackground: boolean
  foregroundRatio: number
  bounds: { x: number; y: number; width: number; height: number }
}

export interface CutoutResult {
  /** Unmodified original photo blob, always preserved. */
  original: Blob
  /** Transparent PNG cutout of the garment. */
  cutout: Blob
  /** True when the background was cleanly removed. */
  removedBackground: boolean
  /** Fraction of pixels classified as foreground (0..1). */
  foregroundRatio: number
  width: number
  height: number
}

type Rgb = [number, number, number]

/** Perceptual weighted RGB distance (redmean approximation, 0..~765). */
function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const rMean = (r1 + r2) * 0.5
  const dr = r1 - r2
  const dg = g1 - g2
  const db = b1 - b2
  return Math.sqrt((2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db) * 0.35
}

/** Collects up to 3 dominant border colours plus spread to handle flat, gradient or two-tone backdrops. */
function sampleBorderModel(rgba: Uint8ClampedArray, w: number, h: number): { prototypes: Rgb[]; spread: number } {
  const samples: Rgb[] = []
  const step = Math.max(1, Math.floor(Math.max(w, h) / 64))
  const push = (x: number, y: number) => {
    const i = (y * w + x) * 4
    if (rgba[i + 3] < 128) return
    samples.push([rgba[i], rgba[i + 1], rgba[i + 2]])
  }
  for (let x = 0; x < w; x += step) {
    push(x, 0)
    push(x, h - 1)
  }
  for (let y = 0; y < h; y += step) {
    push(0, y)
    push(w - 1, y)
  }
  if (!samples.length) return { prototypes: [[255, 255, 255]], spread: 0 }

  // Greedy clustering of border samples into up to 3 clusters
  const clusters: { sum: Rgb; count: number }[] = []
  const clusterRadius = 32
  for (const s of samples) {
    let best = -1
    let bestDist = Infinity
    for (let c = 0; c < clusters.length; c++) {
      const m = clusters[c]
      const d = colorDist(s[0], s[1], s[2], m.sum[0] / m.count, m.sum[1] / m.count, m.sum[2] / m.count)
      if (d < bestDist) {
        bestDist = d
        best = c
      }
    }
    if (best >= 0 && bestDist <= clusterRadius) {
      clusters[best].sum[0] += s[0]
      clusters[best].sum[1] += s[1]
      clusters[best].sum[2] += s[2]
      clusters[best].count++
    } else if (clusters.length < 6) {
      clusters.push({ sum: [s[0], s[1], s[2]], count: 1 })
    }
  }

  clusters.sort((a, b) => b.count - a.count)
  const minCluster = Math.max(2, Math.floor(samples.length * 0.08))
  const top = clusters.filter(c => c.count >= minCluster).slice(0, 3)
  const chosen = top.length ? top : [clusters[0]]
  const prototypes: Rgb[] = chosen.map(c => [c.sum[0] / c.count, c.sum[1] / c.count, c.sum[2] / c.count])

  let distSum = 0
  for (const s of samples) {
    let dMin = Infinity
    for (const p of prototypes) {
      const d = colorDist(s[0], s[1], s[2], p[0], p[1], p[2])
      if (d < dMin) dMin = d
    }
    distSum += dMin
  }
  const spread = distSum / samples.length
  return { prototypes, spread }
}

function minProtoDist(r: number, g: number, b: number, prototypes: Rgb[]): number {
  let best = Infinity
  for (let i = 0; i < prototypes.length; i++) {
    const p = prototypes[i]
    const d = colorDist(r, g, b, p[0], p[1], p[2])
    if (d < best) best = d
  }
  return best
}

/**
 * Pure pixel-level background removal for garment photos.
 * Uses border colour clustering, edge-aware flood-fill, speck cleanup, alpha feathering and tight trimming.
 */
export function removeBackgroundFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: Pick<CutoutOptions, 'tolerance' | 'edgeThreshold' | 'padding'>,
): RgbaCutoutResult {
  const n = width * height
  if (width < 4 || height < 4 || rgba.length < n * 4) {
    return {
      data: new Uint8ClampedArray(rgba),
      width,
      height,
      removedBackground: false,
      foregroundRatio: 1,
      bounds: { x: 0, y: 0, width, height },
    }
  }

  const baseTol = options?.tolerance ?? 36
  const baseStep = options?.edgeThreshold ?? 18
  const padding = options?.padding ?? 0.05

  const { prototypes, spread } = sampleBorderModel(rgba, width, height)
  // Widen tolerance mildly for slightly noisy surfaces (bedsheet, wall texture), capped to protect foreground
  const bgThreshold = Math.min(54, baseTol + Math.min(12, spread * 0.7))
  const stepThreshold = Math.min(28, baseStep + Math.min(8, spread * 0.4))
  const hardBgThreshold = bgThreshold * 0.6

  // 1 = background, 0 = foreground
  const bg = new Uint8Array(n)
  const visited = new Uint8Array(n)
  const queue = new Int32Array(n)
  let head = 0
  let tail = 0

  const trySeed = (idx: number) => {
    if (visited[idx]) return
    const o = idx * 4
    const a = rgba[o + 3]
    if (a < 20 || minProtoDist(rgba[o], rgba[o + 1], rgba[o + 2], prototypes) <= bgThreshold) {
      visited[idx] = 1
      bg[idx] = 1
      queue[tail++] = idx
    }
  }

  for (let x = 0; x < width; x++) {
    trySeed(x)
    trySeed((height - 1) * width + x)
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(y * width)
    trySeed(y * width + (width - 1))
  }

  // Edge-aware 4-connected BFS from border pixels
  while (head < tail) {
    const cur = queue[head++]
    const cx = cur % width
    const cy = (cur - cx) / width
    const co = cur * 4
    const cr = rgba[co]
    const cg = rgba[co + 1]
    const cb = rgba[co + 2]

    const neighbors = [
      cx > 0 ? cur - 1 : -1,
      cx + 1 < width ? cur + 1 : -1,
      cy > 0 ? cur - width : -1,
      cy + 1 < height ? cur + width : -1,
    ]

    for (let k = 0; k < 4; k++) {
      const nb = neighbors[k]
      if (nb < 0 || visited[nb]) continue
      const no = nb * 4
      const na = rgba[no + 3]
      if (na < 20) {
        visited[nb] = 1
        bg[nb] = 1
        queue[tail++] = nb
        continue
      }
      const nr = rgba[no]
      const ng = rgba[no + 1]
      const nbv = rgba[no + 2]
      const protoD = minProtoDist(nr, ng, nbv, prototypes)
      if (protoD <= hardBgThreshold) {
        visited[nb] = 1
        bg[nb] = 1
        queue[tail++] = nb
        continue
      }
      if (protoD <= bgThreshold) {
        const stepD = colorDist(cr, cg, cb, nr, ng, nbv)
        if (stepD <= stepThreshold) {
          visited[nb] = 1
          bg[nb] = 1
          queue[tail++] = nb
        }
      }
    }
  }

  // Drop tiny disconnected foreground specks (< 0.4% of image area) so stray noise does not expand trim bounds
  const minCompSize = Math.max(8, Math.floor(n * 0.004))
  const seenFg = new Uint8Array(n)
  const compPixels = new Int32Array(n)
  for (let i = 0; i < n; i++) {
    if (bg[i] || seenFg[i]) continue
    let cHead = 0
    let cTail = 0
    seenFg[i] = 1
    compPixels[cTail++] = i
    while (cHead < cTail) {
      const cur = compPixels[cHead++]
      const cx = cur % width
      const cy = (cur - cx) / width
      if (cx > 0 && !bg[cur - 1] && !seenFg[cur - 1]) {
        seenFg[cur - 1] = 1
        compPixels[cTail++] = cur - 1
      }
      if (cx + 1 < width && !bg[cur + 1] && !seenFg[cur + 1]) {
        seenFg[cur + 1] = 1
        compPixels[cTail++] = cur + 1
      }
      if (cy > 0 && !bg[cur - width] && !seenFg[cur - width]) {
        seenFg[cur - width] = 1
        compPixels[cTail++] = cur - width
      }
      if (cy + 1 < height && !bg[cur + width] && !seenFg[cur + width]) {
        seenFg[cur + width] = 1
        compPixels[cTail++] = cur + width
      }
    }
    if (cTail < minCompSize) {
      for (let k = 0; k < cTail; k++) bg[compPixels[k]] = 1
    }
  }

  let fgCount = 0
  for (let i = 0; i < n; i++) if (!bg[i]) fgCount++
  const foregroundRatio = fgCount / n

  // Safety guard: if almost everything was erased or almost nothing was removed, keep the original intact
  if (foregroundRatio < 0.04 || foregroundRatio > 0.97) {
    return {
      data: new Uint8ClampedArray(rgba),
      width,
      height,
      removedBackground: false,
      foregroundRatio: Math.round(foregroundRatio * 1000) / 1000,
      bounds: { x: 0, y: 0, width, height },
    }
  }

  // Soft 3x3 edge feathering only on boundary pixels to eliminate harsh aliasing
  const alpha = new Uint8Array(n)
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      const idx = row + x
      const origA = rgba[idx * 4 + 3]
      if (bg[idx]) {
        alpha[idx] = 0
        continue
      }
      let bgNeighbors = 0
      let totalNeighbors = 0
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= height) continue
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= width) continue
          totalNeighbors++
          if (bg[ny * width + nx]) bgNeighbors++
        }
      }
      if (bgNeighbors === 0) {
        alpha[idx] = origA
      } else {
        const fgFrac = (totalNeighbors - bgNeighbors) / totalNeighbors
        alpha[idx] = Math.round(origA * Math.min(1, fgFrac * 1.25))
      }
    }
  }

  // Compute tight bounding box of foreground pixels
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      if (alpha[row + x] > 16) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  const fgW = maxX - minX + 1
  const fgH = maxY - minY + 1
  const padPx = Math.round(Math.max(fgW, fgH) * padding)
  const bx0 = Math.max(0, minX - padPx)
  const by0 = Math.max(0, minY - padPx)
  const bx1 = Math.min(width - 1, maxX + padPx)
  const by1 = Math.min(height - 1, maxY + padPx)
  const outW = bx1 - bx0 + 1
  const outH = by1 - by0 + 1

  const out = new Uint8ClampedArray(outW * outH * 4)
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const srcIdx = (by0 + y) * width + (bx0 + x)
      const dstO = (y * outW + x) * 4
      const srcO = srcIdx * 4
      const a = alpha[srcIdx]
      out[dstO] = a > 0 ? rgba[srcO] : 0
      out[dstO + 1] = a > 0 ? rgba[srcO + 1] : 0
      out[dstO + 2] = a > 0 ? rgba[srcO + 2] : 0
      out[dstO + 3] = a
    }
  }

  return {
    data: out,
    width: outW,
    height: outH,
    removedBackground: true,
    foregroundRatio: Math.round(foregroundRatio * 1000) / 1000,
    bounds: { x: bx0, y: by0, width: outW, height: outH },
  }
}

/**
 * Creates a transparent PNG garment cutout in the browser using Canvas only (zero paid API calls).
 * Always returns the unmodified original photo alongside the cutout.
 */
export async function createCutout(photo: Blob, options?: CutoutOptions): Promise<CutoutResult> {
  const maxSize = options?.maxSize ?? 960
  const bmp = await createImageBitmap(photo, { imageOrientation: 'from-image' })
  try {
    const rect = options?.cropBox
      ? cropBoxToPixels(options.cropBox, bmp.width, bmp.height, 0.06)
      : { sx: 0, sy: 0, sw: bmp.width, sh: bmp.height }

    const k = Math.min(1, maxSize / Math.max(rect.sw, rect.sh))
    const w = Math.max(1, Math.round(rect.sw * k))
    const h = Math.max(1, Math.round(rect.sh * k))

    const work = document.createElement('canvas')
    work.width = w
    work.height = h
    const ctx = work.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bmp, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, w, h)
    const imgData = ctx.getImageData(0, 0, w, h)

    const res = removeBackgroundFromRgba(imgData.data, w, h, options)
    const outCanvas = document.createElement('canvas')
    outCanvas.width = res.width
    outCanvas.height = res.height
    const outCtx = outCanvas.getContext('2d')!
    const outImg = outCtx.createImageData(res.width, res.height)
    outImg.data.set(res.data)
    outCtx.putImageData(outImg, 0, 0)

    const cutout = await new Promise<Blob>((ok, no) =>
      outCanvas.toBlob(b => (b ? ok(b) : no(new Error('Could not create garment cutout.'))), 'image/png'),
    )
    return {
      original: photo,
      cutout,
      removedBackground: res.removedBackground,
      foregroundRatio: res.foregroundRatio,
      width: res.width,
      height: res.height,
    }
  } finally {
    bmp.close()
  }
}
