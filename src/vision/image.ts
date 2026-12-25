import type { CropBox } from './tag'

export interface PixelRect {
  sx: number
  sy: number
  sw: number
  sh: number
}

/** Converts a normalized 0..1 crop box to clamped integer pixel coordinates with optional padding. */
export function cropBoxToPixels(box: CropBox, imgWidth: number, imgHeight: number, padding = 0.04): PixelRect {
  const padX = box.width * padding
  const padY = box.height * padding
  const x0 = Math.max(0, Math.floor((box.x - padX) * imgWidth))
  const y0 = Math.max(0, Math.floor((box.y - padY) * imgHeight))
  const x1 = Math.min(imgWidth, Math.ceil((box.x + box.width + padX) * imgWidth))
  const y1 = Math.min(imgHeight, Math.ceil((box.y + box.height + padY) * imgHeight))
  return {
    sx: x0,
    sy: y0,
    sw: Math.max(1, x1 - x0),
    sh: Math.max(1, y1 - y0),
  }
}

/** Size that keeps the proportions with the longest side at most max. Never enlarges. */
export function fit(width: number, height: number, max: number): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) }
}

const decode = (file: Blob) => createImageBitmap(file, { imageOrientation: 'from-image' })
  .catch(() => { throw new Error('Could not read this photo. Try a JPEG or PNG.') })

// An old phone runs out of memory with two full size photos open, so they wait for each other
let last: Promise<unknown> = Promise.resolve()

/** Draws one area of a photo, rotation applied, on a canvas no larger than max. */
function draw(file: Blob, max: number, area: (width: number, height: number) => PixelRect): Promise<HTMLCanvasElement> {
  const job = last.then(async () => {
    const bmp = await decode(file)
    try {
      const { sx, sy, sw, sh } = area(bmp.width, bmp.height)
      const c = Object.assign(document.createElement('canvas'), fit(sw, sh, max))
      const x = c.getContext('2d')!
      // The default setting turns thin stripes into noise when it shrinks
      x.imageSmoothingQuality = 'high'
      x.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height)
      return c
    } finally { bmp.close() }
  })
  last = job.catch(() => {})
  return job
}

const jpeg = (c: HTMLCanvasElement, quality: number, problem: string) =>
  new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error(problem))), 'image/jpeg', quality))

/** Shrinks a photo, applies its rotation and returns a JPEG. */
export async function shrink(file: Blob, max = 1280): Promise<Blob> {
  return jpeg(await draw(file, max, (sw, sh) => ({ sx: 0, sy: 0, sw, sh })), 0.88, 'Could not read this photo.')
}

/** Crops a garment out of a shop screenshot or model photo using its normalized CropBox. */
export async function cropImage(
  file: Blob,
  box: CropBox,
  options?: { padding?: number; max?: number },
): Promise<Blob> {
  return jpeg(await draw(file, options?.max ?? 1280, (w, h) => cropBoxToPixels(box, w, h, options?.padding ?? 0.04)), 0.9, 'Could not crop this photo.')
}
