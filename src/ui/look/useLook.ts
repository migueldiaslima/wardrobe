import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Garment, SavedLook, Settings } from '../../types'
import { onStoreChange, store } from '../../store/store'
import { loadLook, savedLooks, waitingLook, type Look, type Waiting } from '../../tryon/looks'
import { estimateTurn, findLook } from '../../tryon/make'
import { spent, type Lacking } from '../../tryon/spend'

export function useObjectUrl(blob?: Blob): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) { setUrl(undefined); return }
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

export interface Loaded {
  look?: SavedLook & { without?: Garment }
  /** Every saved key of every look */
  has: Set<string>
  /** What a full turn of this outfit still needs */
  turn?: Lacking
  spent: number
  waiting?: Waiting
  looks: Look[]
}

/** Two reads of the same files give different objects. This tells whether anything really changed, so a turn does not start over. */
const print = (l?: Loaded['look']) => l && [l.key, l.without?.id, ...Object.entries(l.photos).map(([p, b]) => p + b?.size), ...l.legs.map(x => x.from + x.to + x.frames.size), l.clip?.size].join()

/** Everything the Try on screen shows, read again whenever something is saved, also by the preparation list or a sync. */
export function useLook(on: Garment[], settings: Settings, pinned?: string): Loaded & { refresh: () => void } {
  const [state, setState] = useState<Loaded & { asked?: string }>({ has: new Set(), spent: 0, looks: [] })
  const [stamp, setStamp] = useState(0)
  const refresh = useCallback(() => setStamp(s => s + 1), [])
  const asked = JSON.stringify([on.map(g => g.id), settings.personImageIds, settings.personRoles, settings.turnPhotos, pinned])
  useEffect(() => {
    let live = true
    Promise.all([
      pinned ? loadLook(pinned, settings.turnPhotos) : on.length ? findLook(on, settings) : undefined,
      store.looks(), on.length ? estimateTurn(on, settings) : undefined, spent(), waitingLook(), savedLooks(),
    ]).then(([look, has, turn, usd, waiting, looks]) => {
      if (live) setState(old => ({ asked, look: print(old.look) === print(look) ? old.look : look, has: new Set(has), turn, spent: usd, waiting, looks }))
    }).catch(() => undefined)
    return () => { live = false }
  }, [asked, stamp])
  useEffect(() => {
    let timer = 0
    const off = onStoreChange(key => {
      if (!/^(look|tryon):/.test(key)) return
      timer ||= window.setTimeout(() => { timer = 0; refresh() }, 400)
    })
    return () => { off(); clearTimeout(timer) }
  }, [])
  // The last outfit's look must not stay on screen for a new outfit
  return useMemo(() => ({ ...state, look: state.asked === asked ? state.look : undefined, refresh }), [state, asked])
}
