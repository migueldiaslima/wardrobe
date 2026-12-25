import type { Leg, Pose } from '../types'

// Contract stub. Owner: Viewer. Keep these signatures.

/** Cuts a clip into evenly turning frames and packs them into one blob. The first and last frame match the start and end photo. */
export async function clipToLeg(_clip: Blob, _onProgress?: (done: number) => void): Promise<Blob> {
  throw new Error('Not built yet.')
}

export interface TurnProps {
  photos: Partial<Record<Pose, Blob>>
  /** In turning order. Empty = only the front photo, nothing to drag */
  legs: Leg[]
  /** For screen readers */
  label: string
  /** Turn once by itself when it opens. Default true */
  auto?: boolean
}

export function Turn(_: TurnProps) { return null }
