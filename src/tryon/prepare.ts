import type { Garment, Outfit, Settings } from '../types'
import { store } from '../store/store'
import { clipJobs, lookKey } from './looks'
import { makePhoto, makeTurn } from './make'
import { legKey, legsOf } from './parts'
import { people } from './people'
import { PRICE, lacking, stops } from './spend'

// Makes looks for a list of outfits, one after the other. No React in here.

/** This many outfits get a full turn. The rest get a front photo. */
export const FIRST = 20
/** Failures in a row before it stops by itself. */
const GIVE_UP = 3

export interface Job { kind: 'front' | 'turn'; pieces: Garment[]; key: string }
export interface Plan {
  todo: Job[]
  done: number
  total: number
  /** Outfits left out because a piece has no photo */
  waiting: number
  /** Dollars for everything in todo */
  usd: number
}

const anyTurn = (key: string, has: Set<string>) => ([2, 4] as const).some(n => legsOf(n).every(([a, b]) => has.has(legKey(key, a, b))))

/** A front photo of every outfit, then turns of the first ones: a photo costs a thirteenth of a turn. A look with any complete turn is finished. */
export function plan(outfits: Outfit[], settings: Settings, has: Set<string>, paid: Set<string> = new Set()): Plan {
  const me = people(settings).front, all = new Map<string, Garment[]>()
  let waiting = 0
  if (me) for (const o of outfits) {
    const key = lookKey(me, o.items.map(g => g.id))
    if (all.has(key)) continue
    if (o.items.every(g => g.imageId)) all.set(key, o.items); else waiting++
  }
  const list = [...all].map(([key, pieces]) => ({ key, pieces })), n = settings.turnPhotos ?? 2
  const first = list.slice(0, FIRST)
  const jobs: Job[] = [
    ...list.map(x => ({ kind: 'front' as const, ...x })), ...first.map(x => ({ kind: 'turn' as const, ...x })),
  ]
  const todo = jobs.filter(j => (j.kind === 'front' ? !has.has(j.key) : !anyTurn(j.key, has)))
  // The front photo of a turn is a job of its own
  const usd = todo.reduce((s, j) => s + (j.kind === 'front' ? PRICE.photo : lacking(j.key, n, new Set([...has, j.key]), paid).usd), 0)
  return { todo, done: jobs.length - todo.length, total: jobs.length, waiting, usd }
}

export interface PrepareState {
  running: boolean
  /** Paused, and the last step is still being finished */
  pausing: boolean
  job?: Job
  step: string
  /** Why it stopped */
  message: string
}

export interface Deps {
  todo: () => Promise<Job[]>
  work: (job: Job, onStep: (text: string) => void) => Promise<void>
  online: () => boolean
  /** Resolves when the app is on screen: a phone cuts off apps it does not show, and a photo cut off is paid for nothing */
  onScreen: () => Promise<void>
  awake: (on: boolean) => void
}

class Paused extends Error {}

export function createPreparer(deps: Deps) {
  let state: PrepareState = { running: false, pausing: false, step: '', message: '' }
  const listeners = new Set<() => void>()
  const set = (p: Partial<PrepareState>) => { state = { ...state, ...p }; listeners.forEach(f => f()) }

  async function run(): Promise<string> {
    const failed = new Set<string>(), id = (j: Job) => `${j.kind} ${j.key}`
    let row = 0
    for (;;) {
      await deps.onScreen()
      if (state.pausing) return 'Paused.'
      const job = (await deps.todo()).find(j => !failed.has(id(j)))
      if (!job) return failed.size ? `Finished, except ${failed.size} that did not work. Start again to retry.` : 'Everything is ready.'
      if (!deps.online()) return 'Stopped: no connection. Start again when you are online.'
      set({ job, step: job.kind === 'front' ? 'Front photo' : 'Turn' })
      try {
        await deps.work(job, step => { if (state.pausing) throw new Paused(); set({ step }) })
        row = 0
      } catch (e) {
        if (e instanceof Paused) return 'Paused.'
        const why = (e as Error).message
        if (stops(e)) return `Stopped. ${why}`
        if (!deps.online()) return 'Stopped: no connection. Start again when you are online.'
        failed.add(id(job))
        if (++row >= GIVE_UP) return `Stopped after ${GIVE_UP} failures in a row. ${why}`
      }
    }
  }

  return {
    get: () => state,
    subscribe: (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } },
    async start(): Promise<void> {
      if (state.running) { set({ pausing: false }); return }
      set({ running: true, pausing: false, message: '', step: '' })
      deps.awake(true)
      let message = ''
      try { message = await run() } catch (e) { message = `Stopped. ${(e as Error).message}` }
      deps.awake(false)
      set({ running: false, pausing: false, job: undefined, step: '', message })
    },
    /** The step being paid for right now is finished and saved first. */
    pause() { if (state.running) set({ pausing: true }) },
  }
}

// The one list of this app. It lives outside the screen, so changing tabs does not stop it.
let outfits: Outfit[] = []
export const feed = (list: Outfit[]) => { outfits = list }
/** Settings and photos as they are now, not as they were at the start. */
export const currentPlan = async (settings = store.snapshot().settings): Promise<Plan> =>
  plan(outfits, settings, new Set(await store.looks()), new Set(Object.keys(await clipJobs())))

let lock: WakeLockSentinel | undefined, wanted = 0
/** The phone drops the lock whenever the app leaves the screen, so it is asked for again on return. */
async function hold(): Promise<void> {
  if (!wanted || document.hidden || (lock && !lock.released)) return
  const got = await navigator.wakeLock?.request('screen').catch(() => undefined)
  if (wanted) lock = got; else got?.release()
}
/** Every true needs its own false: the list and the Try on screen may both be at work. */
export function awake(on: boolean): void {
  wanted = Math.max(0, wanted + (on ? 1 : -1))
  if (wanted) { document.addEventListener('visibilitychange', hold); hold() }
  else { document.removeEventListener('visibilitychange', hold); lock?.release(); lock = undefined }
}

const onScreen = () => new Promise<void>(ok => {
  if (!document.hidden) return ok()
  const look = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', look); ok() } }
  document.addEventListener('visibilitychange', look)
})

export const preparer = createPreparer({
  todo: async () => (await currentPlan()).todo,
  work: ({ kind, pieces }, onStep) => {
    const { settings, garments } = store.snapshot()
    // A piece may have been edited since the list was handed over
    const now = pieces.map(g => garments.find(x => x.id === g.id) ?? g)
    return kind === 'front' ? makePhoto(now, 'front', settings) : makeTurn(now, settings, onStep)
  },
  online: () => navigator.onLine, onScreen, awake,
})
