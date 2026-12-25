import type { Garment, Pose, SavedLook, Settings } from '../types'

// Contract stub. Owner: Looks. Keep these signatures.

/** Finds what is saved for these pieces. Without an exact match, a look without the coat counts, and `without` names the coat. */
export async function findLook(_pieces: Garment[], _settings: Settings): Promise<(SavedLook & { without?: Garment }) | undefined> { throw new Error('Not built yet.') }

/** Makes one photo through the API and saves it. The front photo must exist before the others. */
export async function makePhoto(_pieces: Garment[], _pose: Pose, _settings: Settings, _note?: string): Promise<void> { throw new Error('Not built yet.') }

/** Makes and saves everything a full turn still lacks. */
export async function makeTurn(_pieces: Garment[], _settings: Settings, _onStep?: (text: string) => void): Promise<void> { throw new Error('Not built yet.') }
