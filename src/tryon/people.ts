import type { PersonRole, Pose, Settings } from '../types'

export const ROLES: PersonRole[] = ['front', 'turned', 'face', 'back', 'left', 'right']
/** Photos added before roles existed came in this order. */
const BY_ORDER: PersonRole[] = ['front', 'turned', 'face']

type People = Pick<Settings, 'personImageIds' | 'personRoles'>
export type ByRole = Partial<Record<PersonRole, string>>

/** Photo ids by what they show. */
export function people({ personImageIds, personRoles }: People): ByRole {
  const out: ByRole = {}
  personImageIds.forEach((id, i) => { const r = personRoles ? personRoles[id] : BY_ORDER[i]; if (r && !out[r]) out[r] = id })
  return out
}

/** The photos of him that help with a photo of the look: all that show the front, or the one from the same side. */
export function shotsFor(pose: Pose, s: People): [PersonRole, string][] {
  const mine = people(s), roles: PersonRole[] = pose === 'front' ? BY_ORDER : [pose]
  return roles.flatMap((r): [PersonRole, string][] => { const id = mine[r]; return id ? [[r, id]] : [] })
}

/** Photos without a place: a fourth one from before roles, for example. */
export function spare(s: People): string[] {
  const used = Object.values(people(s))
  return s.personImageIds.filter(id => !used.includes(id))
}

/** Puts a photo in a place, or empties the place. Writes every place down, so later changes never shift the others. */
export function withPhoto(s: Settings, role: PersonRole, id?: string): Settings {
  const now = people(s), rest = spare(s).filter(x => x !== id)
  delete now[role]
  for (const r of ROLES) if (id && now[r] === id) delete now[r]
  if (id) now[role] = id
  const placed = ROLES.flatMap(r => (now[r] ? [[now[r], r] as const] : []))
  return { ...s, personImageIds: [...placed.map(([x]) => x), ...rest], personRoles: Object.fromEntries(placed) }
}
