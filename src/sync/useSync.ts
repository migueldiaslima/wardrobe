import { useCallback, useEffect, useRef, useState } from 'react'
import type { Garment, Settings } from '../types'
import { onStoreChange, persistent, store } from '../store/store'
import { CLIENT_ID } from './config'
import { SignInNeeded, account, dropPass, hasPass, prepare, prepared, revoke, signIn, type RemoteFile } from './drive'
import { cuts, erase, goBack, pending, sync, versions, type Outcome, type Side } from './sync'

export interface SyncState {
  /** Set up for this project at all */
  available: boolean
  /** Connected on this device */
  on: boolean
  busy: boolean
  /** This device has everything from Drive since the app was opened */
  synced: boolean
  /** Cutouts still on their way after a sync. Below zero: it is looking */
  sharing: number
  message: string
  problem: boolean
  conflicts: string[]
}

/** True while the app works through a list by itself. Syncs less often, so the list of older versions stays useful. */
export const calm = { on: false }

/** Elements that need the tap for themselves: pickers, fields, links, and buttons that open another app. */
const OWN = 'input,select,textarea,label,a,[data-own]'
const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export function useSync(ready: boolean, adopted: (garments: Garment[] | undefined, settings: Settings) => void) {
  const [state, set] = useState<SyncState>({ available: !!CLIENT_ID && persistent, on: false, busy: false, synced: false, sharing: 0, message: '', problem: false, conflicts: [] })
  const live = useRef({ on: false, busy: false, signing: false, changed: false, asking: false, lost: 0, pauseUntil: 0, last: 0, timer: 0 })
  const take = useRef(adopted)
  take.current = adopted
  const patch = (p: Partial<SyncState>) => set(s => ({ ...s, ...p }))

  const done = () => { const n = live.current.lost; return `Synced at ${clock()}${n ? `. ${n} ${n === 1 ? 'photo is' : 'photos are'} missing, open the app on your other devices` : ''}` }

  const finish = (o: Outcome): boolean => {
    if ('conflicts' in o) { live.current.asking = true; patch({ conflicts: o.conflicts, message: '' }); return false }
    live.current.asking = false
    take.current(o.garments, o.settings)
    live.current.last = Date.now(); live.current.lost = o.lost ?? 0
    // The browser may have emptied its storage while the app was open. Then it also forgot that sync is on
    if (live.current.on) void Promise.all([store.saveNote('sync:on', true), hint.current ? store.saveNote('sync:account', hint.current) : undefined])
    patch({ synced: true, conflicts: [], message: done(), problem: false })
    return true
  }

  /** One job at a time. Errors never lose anything: the wardrobe on the device stays as it is. */
  const work = useCallback(async (job: () => Promise<Outcome | void>, message = 'Syncing') => {
    const l = live.current
    if (l.busy) return
    l.busy = true; l.changed = false
    patch({ busy: true, message, problem: false })
    try {
      const o = await job()
      if (o && finish(o) && l.changed && await pending()) l.timer = window.setTimeout(() => auto(), 500)
    } catch (e) {
      patch({ message: (e as Error).message, problem: !(e instanceof SignInNeeded) })
    } finally { l.busy = false; patch({ busy: false }) }
  }, [])

  const auto = useCallback(() => {
    const l = live.current
    if (l.on && !l.asking && hasPass() && navigator.onLine) work(() => sync())
  }, [work])

  /** Must run directly inside a tap. */
  const tap = useCallback(async (first = false) => {
    const l = live.current
    if (l.signing || l.busy) return
    if (hasPass()) return work(() => sync())
    l.signing = true
    try {
      await signIn(hint.current)
      if (first) { l.on = true; await store.saveNote('sync:on', true); patch({ on: true }) }
      if (!hint.current) {
        hint.current = await account().catch(() => undefined)
        if (hint.current) await store.saveNote('sync:account', hint.current)
      }
      await work(() => sync())
    } catch (e) {
      // Closed or blocked: do not reopen the window on every tap
      l.pauseUntil = Date.now() + 10 * 60_000
      patch({ message: (e as Error).message, problem: true })
    } finally { l.signing = false }
  }, [work])
  const hint = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!state.available || !ready) return
    let gone = false
    Promise.all([store.note<boolean>('sync:on'), store.note<string>('sync:account')]).then(([on, who]) => {
      if (gone) return
      hint.current = who
      live.current.on = !!on
      patch({ on: !!on, message: on ? 'Syncs on your first tap' : '' })
      if (on) prepare().catch(() => undefined)
    })
    cuts.tell = left => { if (!gone) patch({ sharing: left, ...(live.current.busy || left < 0 ? {} : { message: left ? `Synced. ${left} cutouts to go` : done() }) }) }
    // Google opens its window only from a tap, so the first tap anywhere starts the sync
    const onTap = (e: MouseEvent) => {
      const l = live.current
      if (!l.on || l.asking || hasPass() || !prepared() || !navigator.onLine || Date.now() < l.pauseUntil) return
      if (e.target instanceof Element && e.target.closest(OWN)) return
      tap()
    }
    const onSeen = () => { if (!document.hidden && Date.now() - live.current.last > 60_000) auto() }
    const onOnline = () => { if (live.current.on) prepare().catch(() => undefined); auto() }
    const off = onStoreChange(key => {
      // Notes about work under way stay on this device
      if (/^(cut:|tryon:(spend|spend-others|clips|waiting)$)/.test(key)) return
      const l = live.current
      l.changed = true
      if (l.busy) return
      clearTimeout(l.timer)
      l.timer = window.setTimeout(auto, calm.on ? 30_000 : 3000)
    })
    document.addEventListener('click', onTap)
    document.addEventListener('visibilitychange', onSeen)
    window.addEventListener('online', onOnline)
    return () => {
      gone = true; off(); clearTimeout(live.current.timer)
      document.removeEventListener('click', onTap); document.removeEventListener('visibilitychange', onSeen); window.removeEventListener('online', onOnline)
    }
  }, [ready, state.available, auto, tap])

  return {
    ...state,
    /** Loads Google's library before the button is pressed */
    warm: () => { if (state.available) prepare().catch(e => patch({ message: e.message, problem: true })) },
    connect: () => tap(true),
    now: () => { live.current.pauseUntil = 0; return tap() },
    choose: (side: Side) => work(() => sync(side)),
    versions: (): Promise<RemoteFile[]> => versions(),
    goBack: (f: RemoteFile) => work(() => goBack(f), 'Going back'),
    async disconnect(deleteCopy: boolean) {
      const l = live.current
      if (deleteCopy) {
        if (!hasPass()) return patch({ message: 'Press Sync now first, then delete the copy.', problem: true })
        let failed = false
        await work(() => erase().catch(e => { failed = true; throw e }), 'Deleting the copy in Drive')
        if (failed) return
      }
      if (deleteCopy) revoke(); else dropPass()
      l.on = false; l.asking = false
      hint.current = undefined
      await Promise.all([store.saveNote('sync:on', false), store.saveNote('sync:account', undefined)])
      patch({ on: false, conflicts: [], message: deleteCopy ? 'The copy in Drive is deleted. This device keeps its wardrobe.' : 'Sync is off on this device.', problem: false })
    },
  }
}
export type Sync = ReturnType<typeof useSync>
