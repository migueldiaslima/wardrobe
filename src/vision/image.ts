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

const decode = (file: Blob) => createImageBitmap(file, { imageOrientation: 'from-image' })
  .catch(() => { throw new Error('Could not read this photo. Try a JPEG or PNG.') })

/** Shrinks a photo, applies its rotation and returns a JPEG. */
export async function shrink(file: Blob, max = 1280): Promise<Blob> {
  const bmp = await decode(file)
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Could not read this photo.'))), 'image/jpeg', 0.88))
}

/** Crops a garment out of a shop screenshot or model photo using its normalized CropBox. */
export async function cropImage(
  file: Blob,
  box: CropBox,
  options?: { padding?: number; max?: number },
): Promise<Blob> {
  const padding = options?.padding ?? 0.04
  const max = options?.max ?? 1280
  const bmp = await decode(file)
  const { sx, sy, sw, sh } = cropBoxToPixels(box, bmp.width, bmp.height, padding)
  const k = Math.min(1, max / Math.max(sw, sh))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(sw * k))
  c.height = Math.max(1, Math.round(sh * k))
  c.getContext('2d')!.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height)
  bmp.close()
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Could not crop this photo.'))), 'image/jpeg', 0.9))
}
