import { useEffect, useRef, useState } from 'react'
import { HANDS, cutOf, makeCut, makeTurnCut, onChip, turnOf } from '../cutout'
import { loadLook } from '../tryon/looks'

export interface Cuts {
  /** Look to the address of its cutout */
  urls: Map<string, string>
  turns: Map<string, Blob>
  done: number
  total: number
  /** What is being made right now */
  making: '' | 'look' | 'turn'
  /** 0 to 1, for a turn */
  part: number
  /** Milliseconds per look and for the last turn, measured on this device */
  pace?: number
  turnTime?: number
  /** Made on the graphics chip */
  chip?: boolean
  problem: string
}

/** Remembered, so he can look it up later. */
const TIMES = 'wardrobe-cut-times'
const times = (): Pick<Cuts, 'pace' | 'turnTime' | 'chip'> => { try { return JSON.parse(localStorage.getItem(TIMES) ?? '{}') } catch { return {} } }
const keepTime = (t: Pick<Cuts, 'pace' | 'turnTime' | 'chip'>) => { try { localStorage.setItem(TIMES, JSON.stringify({ ...times(), ...t })) } catch { /* storage blocked */ } return t }

// One list at a time for the whole app. A new list replaces what is still waiting, the ones being made are finished first.
let turnToMake: Promise<unknown> = Promise.resolve()

/**
 * Makes the cutouts of these looks, in this order, and hands them out as they come. `show` are the ones on screen:
 * only those are held in memory, and only `spin` gets its turn.
 */
export function useCuts(order: string[], show: string[], spin?: string): Cuts {
  const [state, set] = useState<Cuts>(() => ({ urls: new Map(), turns: new Map(), done: 0, total: 0, making: '', part: 0, problem: '', ...times() }))
  const held = useRef(new Map<string, string>())
  const patch = (p: Partial<Cuts>) => set(s => ({ ...s, ...p }))
  const wish = order.join('|'), seen = show.join('|')

  useEffect(() => {
    let live = true
    const shown = new Set(show)
    for (const [k, u] of held.current) if (!shown.has(k)) { URL.revokeObjectURL(u); held.current.delete(k) }
    const hold = (k: string, b: Blob) => {
      if (!live || !shown.has(k) || held.current.has(k)) return
      held.current.set(k, URL.createObjectURL(b))
      set(s => ({ ...s, urls: new Map(held.current) }))
    }
    const all = [...new Set([...show, ...order])]
    patch({ urls: new Map(held.current), total: all.length, problem: '' })
    const run = async () => {
      let done = 0
      // What is there already comes first, so the screen fills at once
      const missing: string[] = []
      for (const k of all) {
        if (!live) return
        const c = await cutOf(k)
        if (c) { done++; hold(k, c.blob) } else missing.push(k)
      }
      patch({ done })
      const t = performance.now(), before = done
      let first = 0
      if (missing.length && live) patch({ making: 'look' })
      const worker = async () => {
        for (let k; live && (k = missing.shift());) {
          const c = await makeCut(k, 'person')
          if (c) hold(k, c.blob)
          done++
          // The first round also loads the model
          if (done - before === HANDS) first = performance.now()
          if (live) patch({ done, ...(first && done - before > HANDS ? keepTime({ pace: (performance.now() - first) / (done - before - HANDS), chip: onChip }) : {}) })
        }
      }
      await Promise.all(Array.from({ length: HANDS }, worker))
      if (done > before) console.info(`Cutouts: ${done - before} in ${Math.round((performance.now() - t) / 100) / 10} s, ${HANDS} at once, ${onChip ? 'graphics chip' : 'processor'}`)
    }
    turnToMake = turnToMake.then(run).catch(e => { if (live) patch({ problem: (e as Error).message }) }).then(() => { if (live) patch({ making: '' }) })
    return () => { live = false }
  }, [wish, seen])

  // The turn of the look in the middle, once the looks on screen are there
  useEffect(() => {
    if (!spin) return
    let live = true
    const add = (b: Blob) => { if (live) set(s => ({ ...s, turns: new Map([...s.turns, [spin, b]].slice(-2) as [string, Blob][]) })) }
    const run = async () => {
      const look = live ? await loadLook(spin) : undefined
      if (!live || !look?.legs.length) return
      const have = await turnOf(look)
      if (have) return add(have.blob)
      patch({ making: 'turn', part: 0 })
      const t = performance.now(), c = await makeTurnCut(look, part => { if (live) patch({ part }) })
      if (c) add(c.blob)
      patch({ making: '', ...(c ? keepTime({ turnTime: performance.now() - t, chip: onChip }) : {}) })
    }
    turnToMake = turnToMake.then(run).catch(e => { if (live) patch({ problem: (e as Error).message, making: '' }) })
    return () => { live = false }
  }, [spin])
  useEffect(() => () => { held.current.forEach(u => URL.revokeObjectURL(u)); held.current.clear() }, [])
  return state
}
