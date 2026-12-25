import type { Pose } from '../types'

// Names of everything stored next to the front photo of a look. Only the orchestrator edits this file.

export const TURNS: Record<2 | 4, Pose[]> = { 2: ['front', 'back'], 4: ['front', 'left', 'back', 'right'] }

/** [from, to] of every stretch of a turn, back to the front at the end. */
export const legsOf = (n: 2 | 4): [Pose, Pose][] => TURNS[n].map((p, i) => [p, TURNS[n][(i + 1) % n]])

/** Where a photo is stored. The front photo is the look itself. */
export const photoKey = (key: string, pose: Pose) => (pose === 'front' ? key : `${key}:${pose}`)
export const legKey = (key: string, from: Pose, to: Pose) => `${key}:leg-${from}-${to}`

/** Every suffix a look can have. "turn" is a clip from before turns could be dragged. */
export const PARTS: string[] = ['turn', 'left', 'back', 'right', ...[...legsOf(2), ...legsOf(4)].map(([a, b]) => `leg-${a}-${b}`)]
