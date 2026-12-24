export type PhotoIssue = 'blurry' | 'cutoff' | 'multiple' | 'none'

export const PHOTO_INSTRUCTIONS: Record<PhotoIssue, string> = {
  blurry: 'Photo is blurry. Hold steady and take it again in good light.',
  cutoff: 'Part of the piece is cut off. Step back so the whole item fits in frame.',
  multiple: 'Several pieces are in this photo. Photograph one piece at a time.',
  none: 'This does not look like a piece of clothing. Try another photo.',
}

export function instructionForIssue(issue: PhotoIssue): string {
  return PHOTO_INSTRUCTIONS[issue]
}

export interface PhotoQuality {
  ok: boolean
  issue?: PhotoIssue
  instruction?: string
  /** Higher means sharper edges; values below blurThreshold indicate blur. */
  sharpness: number
  /** Number of image borders heavily touched by foreground. */
  clippedEdges: number
  /** Number of distinct large foreground regions detected. */
  components: number
}

export interface QualityOptions {
  /** Max pixel dimension used during local analysis. Defaults to 320. */
  workSize?: number
  /** Minimum active-edge Laplacian score before flagging as blurry. Defaults to 160. */
  blurThreshold?: number
  /** Fraction of an edge length touched by foreground to consider the garment cut off. Defaults to 0.28. */
  cutoffEdgeFraction?: number
  /** Skip the multiple-garment heuristic (useful for shop screenshots). Defaults to false. */
  allowMultiple?: boolean
}

type Rgb = [number, number, number]

function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const rMean = (r1 + r2) * 0.5
  const dr = r1 - r2
  const dg = g1 - g2
  const db = b1 - b2
  return Math.sqrt((2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db) * 0.35
}

/**
 * Computes sharpness using the top-gradient Laplacian energy so studio flat-lays with large plain
 * backgrounds are not falsely penalized while blurred edges drop sharply.
 */
export function measureSharpness(rgba: Uint8ClampedArray, w: number, h: number): number {
  if (w < 5 || h < 5) return 0
  const gray = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const o = i * 4
    gray[i] = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]
  }

  const lapSq: number[] = []
  let activeCount = 0
  for (let y = 1; y < h - 1; y++) {
    const row = y * w
    for (let x = 1; x < w - 1; x++) {
      const i = row + x
      const gx = Math.abs(gray[i + 1] - gray[i - 1])
      const gy = Math.abs(gray[i + w] - gray[i - w])
      if (gx + gy >= 4) {
        activeCount++
        const lap = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w]
        lapSq.push(lap * lap)
      }
    }
  }

  const innerArea = (w - 2) * (h - 2)
  if (!lapSq.length || activeCount < innerArea * 0.005) return 0

  // Average the top 25% strongest edge responses so flat backdrops do not dilute garment sharpness
  lapSq.sort((a, b) => b - a)
  const take = Math.max(1, Math.floor(lapSq.length * 0.25))
  let sum = 0
  for (let i = 0; i < take; i++) sum += lapSq[i]
  return Math.round((sum / take) * 10) / 10
}

/** Estimates dominant background color from border pixels and returns foreground mask (1 = fg, 0 = bg). */
function segmentSimpleForeground(rgba: Uint8ClampedArray, w: number, h: number): {
  fg: Uint8Array
  coherentBorder: boolean
  fgRatio: number
} {
  const n = w * h
  const fg = new Uint8Array(n)
  const border: Rgb[] = []
  const step = Math.max(1, Math.floor(Math.max(w, h) / 48))
  const sample = (x: number, y: number) => {
    const o = (y * w + x) * 4
    if (rgba[o + 3] >= 128) border.push([rgba[o], rgba[o + 1], rgba[o + 2]])
  }
  for (let x = 0; x < w; x += step) {
    sample(x, 0)
    sample(x, h - 1)
  }
  for (let y = 0; y < h; y += step) {
    sample(0, y)
    sample(w - 1, y)
  }
  if (!border.length) return { fg, coherentBorder: false, fgRatio: 0 }

  // Find dominant border cluster
  const clusters: { sum: Rgb; count: number }[] = []
  for (const s of border) {
    let best = -1
    let bestD = Infinity
    for (let c = 0; c < clusters.length; c++) {
      const m = clusters[c]
      const d = colorDist(s[0], s[1], s[2], m.sum[0] / m.count, m.sum[1] / m.count, m.sum[2] / m.count)
      if (d < bestD) {
        bestD = d
        best = c
      }
    }
    if (best >= 0 && bestD <= 30) {
      clusters[best].sum[0] += s[0]
      clusters[best].sum[1] += s[1]
      clusters[best].sum[2] += s[2]
      clusters[best].count++
    } else if (clusters.length < 8) {
      clusters.push({ sum: [s[0], s[1], s[2]], count: 1 })
    }
  }
  clusters.sort((a, b) => b.count - a.count)
  const main = clusters[0]
  const bgFractionOnBorder = main.count / border.length
  const coherentBorder = bgFractionOnBorder >= 0.35
  const bgColor: Rgb = [main.sum[0] / main.count, main.sum[1] / main.count, main.sum[2] / main.count]
  const threshold = 34

  let fgCount = 0
  for (let i = 0; i < n; i++) {
    const o = i * 4
    if (rgba[o + 3] < 64) continue
    if (colorDist(rgba[o], rgba[o + 1], rgba[o + 2], bgColor[0], bgColor[1], bgColor[2]) > threshold) {
      fg[i] = 1
      fgCount++
    }
  }
  return { fg, coherentBorder, fgRatio: fgCount / n }
}

/** Counts how many edges have foreground pixels touching across at least cutoffEdgeFraction of the edge. */
function countClippedEdges(fg: Uint8Array, w: number, h: number, cutoffEdgeFraction: number): number {
  let top = 0
  let bottom = 0
  let left = 0
  let right = 0
  for (let x = 0; x < w; x++) {
    if (fg[x]) top++
    if (fg[(h - 1) * w + x]) bottom++
  }
  for (let y = 0; y < h; y++) {
    if (fg[y * w]) left++
    if (fg[y * w + (w - 1)]) right++
  }
  let clipped = 0
  if (top / w >= cutoffEdgeFraction) clipped++
  if (bottom / w >= cutoffEdgeFraction) clipped++
  if (left / h >= cutoffEdgeFraction) clipped++
  if (right / h >= cutoffEdgeFraction) clipped++
  return clipped
}

interface ComponentInfo {
  size: number
  meanRgb: Rgb
}

function findLargeComponents(fg: Uint8Array, rgba: Uint8ClampedArray, w: number, h: number): ComponentInfo[] {
  const n = w * h
  const seen = new Uint8Array(n)
  const queue = new Int32Array(n)
  const minSize = Math.max(24, Math.floor(n * 0.05))
  const found: ComponentInfo[] = []

  for (let i = 0; i < n; i++) {
    if (!fg[i] || seen[i]) continue
    let head = 0
    let tail = 0
    seen[i] = 1
    queue[tail++] = i
    let sr = 0
    let sg = 0
    let sb = 0
    while (head < tail) {
      const cur = queue[head++]
      const co = cur * 4
      sr += rgba[co]
      sg += rgba[co + 1]
      sb += rgba[co + 2]
      const cx = cur % w
      const cy = (cur - cx) / w
      if (cx > 0 && fg[cur - 1] && !seen[cur - 1]) {
        seen[cur - 1] = 1
        queue[tail++] = cur - 1
      }
      if (cx + 1 < w && fg[cur + 1] && !seen[cur + 1]) {
        seen[cur + 1] = 1
        queue[tail++] = cur + 1
      }
      if (cy > 0 && fg[cur - w] && !seen[cur - w]) {
        seen[cur - w] = 1
        queue[tail++] = cur - w
      }
      if (cy + 1 < h && fg[cur + w] && !seen[cur + w]) {
        seen[cur + w] = 1
        queue[tail++] = cur + w
      }
    }
    if (tail >= minSize) {
      found.push({ size: tail, meanRgb: [sr / tail, sg / tail, sb / tail] })
    }
  }
  found.sort((a, b) => b.size - a.size)
  return found
}

/**
 * Pure pixel-level photo quality check for blur, cut-off garments, and multiple separate garments.
 * Returns at most one short, plain instruction.
 */
export function analyzePhotoRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: QualityOptions,
): PhotoQuality {
  const blurThreshold = options?.blurThreshold ?? 160
  const cutoffEdgeFraction = options?.cutoffEdgeFraction ?? 0.28

  const sharpness = measureSharpness(rgba, width, height)
  const { fg, coherentBorder, fgRatio } = segmentSimpleForeground(rgba, width, height)

  let clippedEdges = 0
  let components = 0
  let multipleDetected = false

  if (coherentBorder && fgRatio >= 0.05 && fgRatio <= 0.92) {
    clippedEdges = countClippedEdges(fg, width, height, cutoffEdgeFraction)
    const comps = findLargeComponents(fg, rgba, width, height)
    components = comps.length
    if (!options?.allowMultiple) {
      if (comps.length >= 3) {
        multipleDetected = true
      } else if (comps.length === 2) {
        // Avoid false positives on a matching pair of shoes: require distinct colours or clearly different sizes
        const [a, b] = comps
        const dist = colorDist(
          a.meanRgb[0],
          a.meanRgb[1],
          a.meanRgb[2],
          b.meanRgb[0],
          b.meanRgb[1],
          b.meanRgb[2],
        )
        const sizeRatio = Math.min(a.size, b.size) / Math.max(a.size, b.size)
        if (dist > 26 || sizeRatio < 0.55) {
          multipleDetected = true
        }
      }
    }
  }

  let issue: PhotoIssue | undefined
  if (sharpness < blurThreshold) issue = 'blurry'
  else if (multipleDetected) issue = 'multiple'
  else if (clippedEdges > 0) issue = 'cutoff'

  return issue
    ? { ok: false, issue, instruction: PHOTO_INSTRUCTIONS[issue], sharpness, clippedEdges, components }
    : { ok: true, sharpness, clippedEdges, components }
}

/** Runs instant local bad-photo checks in the browser before or alongside tagging. */
export async function checkPhotoQuality(photo: Blob, options?: QualityOptions): Promise<PhotoQuality> {
  const workSize = options?.workSize ?? 320
  const bmp = await createImageBitmap(photo, { imageOrientation: 'from-image' })
  try {
    const k = Math.min(1, workSize / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * k))
    const h = Math.max(1, Math.round(bmp.height * k))
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bmp, 0, 0, w, h)
    const data = ctx.getImageData(0, 0, w, h).data
    return analyzePhotoRgba(data, w, h, options)
  } finally {
    bmp.close()
  }
}
