import { useEffect, useRef, useState } from 'react'
import { HANDS, cutOf, madeWith, makeCut, makeTurnCut, onCut, turnOf } from '../cutout'
import { loadLook } from '../tryon/looks'

export interface Want { key: string; kind: 'person' | 'piece' | 'shoes' }
export interface Cuts {
  /** Photo to the address of its cutout */
  urls: Map<string, string>
  turns: Map<string, Blob>
  done: number
  total: number
  /** What is being made right now */
  making: '' | 'photo' | 'turn'
  /** 0 to 1, for a turn */
  part: number
  problem: string
}

// One list at a time for the whole app. A new list replaces what is still waiting, the ones being made are finished first.
let turnToMake: Promise<unknown> = Promise.resolve()

/**
 * Makes the cutouts, those on screen first, and hands them out as they come. Only those on screen are held in memory, and
 * only `spin` gets its turn. Another device may be about to send some, so `make` says what this one may make itself.
 */
export function useCuts(show: Want[], later: Want[], make: 'all' | 'shown' | 'none', spin?: string): Cuts {
  const [state, set] = useState<Cuts>({ urls: new Map(), turns: new Map(), done: 0, total: 0, making: '', part: 0, problem: '' })
  const held = useRef(new Map<string, string>()), wanted = useRef(new Set<string>())
  const patch = (p: Partial<Cuts>) => set(s => ({ ...s, ...p }))
  const hold = (k: string, b: Blob) => {
    if (!wanted.current.has(k) || held.current.has(k)) return
    held.current.set(k, URL.createObjectURL(b))
    set(s => ({ ...s, urls: new Map(held.current) }))
  }
  const seen = show.map(w => w.key).join('|'), wish = later.map(w => w.key).join('|')

  useEffect(() => {
    let live = true
    wanted.current = new Set(show.map(w => w.key))
    let gone = false
    for (const [k, u] of held.current) if (!wanted.current.has(k)) { URL.revokeObjectURL(u); held.current.delete(k); gone = true }
    const all = [...new Map([...show, ...(make === 'all' ? later : [])].map(w => [w.key, w])).values()]
    patch({ ...(gone ? { urls: new Map(held.current) } : {}), problem: '' })
    const run = async () => {
      let done = 0
      // What is there already comes first, so the screen fills at once
      const missing: Want[] = []
      for (const w of all) {
        if (!live) return
        if (held.current.has(w.key)) { done++; continue }
        const c = await cutOf(w.key)
        if (c) { done++; if (live) hold(w.key, c.blob) } else missing.push(w)
      }
      if (!live) return
      patch({ done, total: all.length })
      if (!missing.length || make === 'none') return
      patch({ making: 'photo' })
      const t = performance.now(), before = done
      const worker = async () => {
        for (let w; live && (w = missing.shift());) {
          const c = await makeCut(w.key, w.kind)
          if (c) hold(w.key, c.blob)
          if (live) patch({ done: ++done })
        }
      }
      await Promise.all(Array.from({ length: HANDS }, worker))
      console.info(`Cutouts: ${done - before} in ${Math.round((performance.now() - t) / 100) / 10} s, ${HANDS} at once, ${madeWith}`)
    }
    turnToMake = turnToMake.then(run).catch(e => { if (live) patch({ problem: (e as Error).message }) }).then(() => { if (live) patch({ making: '' }) })
    // Made elsewhere meanwhile, or by another list
    const off = onCut(k => { if (wanted.current.has(k) && !held.current.has(k)) void cutOf(k).then(c => { if (c) hold(k, c.blob) }) })
    return () => { live = false; off() }
  }, [seen, wish, make])

  // The turn of the look in the middle, once the photos on screen are there
  useEffect(() => {
    if (!spin) return
    let live = true
    const add = (b: Blob) => { if (live) set(s => ({ ...s, turns: new Map([...s.turns, [spin, b]].slice(-2) as [string, Blob][]) })) }
    const run = async () => {
      const look = live ? await loadLook(spin) : undefined
      if (!live || !look?.legs.length) return
      const have = await turnOf(look)
      if (have) return add(have.blob)
      if (make === 'none') return
      patch({ making: 'turn', part: 0 })
      const c = await makeTurnCut(look, part => { if (live) patch({ part }) })
      if (c) add(c.blob)
      patch({ making: '' })
    }
    turnToMake = turnToMake.then(run).catch(e => { if (live) patch({ problem: (e as Error).message, making: '' }) })
    return () => { live = false }
  }, [spin, make])
  useEffect(() => () => { held.current.forEach(u => URL.revokeObjectURL(u)); held.current.clear() }, [])
  return state
}
