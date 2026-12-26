import { CUT_VERSION, adoptCut, savedCut } from '../cutout'
import { store } from '../store/store'
import { legKey, legsOf } from '../tryon/parts'
import { PACK_TYPE } from '../turn/pack'
import { download, upload, type RemoteFile } from './drive'

// A finished cutout only depends on its photo, so one device makes it and the others take it over. In Drive it is a file
// named after the fingerprint of that photo. No list, nothing to merge, and nothing is lost when one is missing.

const SHORT = 32
export interface CutFile { file: RemoteFile; version: number; id: string; w: number; h: number }
export function cutFile(file: RemoteFile): CutFile | undefined {
  const m = /^cut(\d+)_([0-9a-f-]+)_(\d+)x(\d+)$/.exec(file.name)
  return m ? { file, version: +m[1], id: m[2], w: +m[3], h: +m[4] } : undefined
}
const idOf = (prints: string[]) => prints.map(p => p.slice(0, SHORT)).join('-')
/** Is the photo of this cutout still in use? `used` are full fingerprints. */
export function stillUsed(f: CutFile, used: Set<string>): boolean {
  const short = new Set([...used].map(p => p.slice(0, SHORT)))
  return f.version >= CUT_VERSION && f.id.split('-').every(p => short.has(p))
}

/** What may have a cutout: every photo by itself, and the two or four clips of a full turn together. */
export function sources(prints: Map<string, string>, parts: string[]): { key: string; from: string[] }[] {
  const part = new RegExp(`:(?:${parts.join('|')})$`)
  return [...prints.keys()].filter(k => !part.test(k)).flatMap(key => {
    const legs = ([2, 4] as const).map(n => legsOf(n).map(([a, b]) => legKey(key, a, b))).find(all => all.every(k => prints.has(k)))
    return [{ key, from: [key] }, ...(legs ? [{ key: `${key}:spin`, from: legs }] : [])]
  })
}

/** Gives and takes cutouts. `prints` is the fingerprint of every photo, by its key on this device. */
export async function shareCuts(prints: Map<string, string>, parts: string[], all: RemoteFile[], tell: (left: number) => void): Promise<void> {
  const there = new Map(all.flatMap(f => { const c = cutFile(f); return c?.version === CUT_VERSION ? [[c.id, c] as const] : [] })), jobs: (() => Promise<unknown>)[] = []
  for (const { key, from } of sources(prints, parts)) {
    const blobs = await Promise.all(from.map(k => store.blob(k)))
    if (blobs.some(b => !b)) continue
    const size = blobs.reduce((n, b) => n + b!.size, 0), id = idOf(from.map(k => prints.get(k)!)), here = await savedCut(key, size), c = there.get(id)
    if (here && !c) jobs.push(() => upload(`cut${CUT_VERSION}_${id}_${here.w}x${here.h}`, here.blob))
    if (!here && c) jobs.push(async () => adoptCut(key, size, { blob: new Blob([await download(c.file.id)], { type: key.endsWith(':spin') ? PACK_TYPE : 'image/webp' }), w: c.w, h: c.h }))
  }
  let left = jobs.length
  if (!left) return
  tell(left)
  try { await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = jobs.shift());) { await j(); tell(--left) } })) }
  finally { tell(0) }
}
