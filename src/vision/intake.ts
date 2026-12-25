import type { Garment } from '../types'
import { cropImage, shrink } from './image'
import { askDetails, tagGarment, type TagMode, type Tags } from './tag'

/** Longest side of a photo the app keeps */
export const KEEP = 1600

export interface Intake {
  /** Always there: the piece, cropped from the full size file when it came from a shop, at most 1600 px */
  photo: Blob
  tags?: Tags
  /** Why the photo could not be read */
  failure?: Error
}

/** Reads one photo of a piece and prepares the picture to keep. Throws only when the file is not a picture. */
export async function intake(file: Blob, key: string, mode: TagMode): Promise<Intake> {
  const small = await shrink(file, KEEP)
  let tags: Tags
  try { tags = await tagGarment(small, key, { mode }) } catch (e) { return { photo: small, failure: e as Error } }
  const box = mode === 'shop' && tags.cropBox
  if (!box) return { photo: small, tags }
  // The box counts from 0 to 1, so it fits the full size file as well. If that no longer opens, the shrunk copy does.
  const photo = await cropImage(file, box, { max: KEEP })
    .catch(() => cropImage(small, box, { max: KEEP }))
    .catch(() => small)
  return { photo, tags }
}

/** Reads only the details of a piece that is already saved. Resolves to '' when there is nothing to say. */
export function readDetails(photo: Blob, key: string): Promise<string> { return askDetails(photo, key) }

/** Same, told which piece it is. A shop photo often shows a model in several pieces. */
export function readDetailsOf(piece: Pick<Garment, 'name' | 'kind'>, photo: Blob, key: string): Promise<string> { return askDetails(photo, key, piece) }
