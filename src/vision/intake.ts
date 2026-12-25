import type { Tags, TagMode } from './tag'

// Contract stub. Owner: Details. Keep these signatures.

export interface Intake {
  /** Always there: the piece, cropped from the full size file when it came from a shop, at most 1600 px */
  photo: Blob
  tags?: Tags
  /** Why the photo could not be read */
  failure?: Error
}

/** Reads one photo of a piece and prepares the picture to keep. Throws only when the file is not a picture. */
export async function intake(_file: Blob, _key: string, _mode: TagMode): Promise<Intake> { throw new Error('Not built yet.') }

/** Reads only the details of a piece that is already saved. Resolves to '' when there is nothing to say. */
export async function readDetails(_photo: Blob, _key: string): Promise<string> { throw new Error('Not built yet.') }
