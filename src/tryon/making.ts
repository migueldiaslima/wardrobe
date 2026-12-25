import { awake } from './prepare'

// What the Try on screen is making right now. It lives outside the screen, so changing tabs neither hides it nor offers it twice.

export interface Making { busy: string; error: string }
let state: Making = { busy: '', error: '' }
const listeners = new Set<() => void>()
const set = (p: Partial<Making>) => { state = { ...state, ...p }; listeners.forEach(f => f()) }

export const making = {
  get: () => state,
  subscribe: (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } },
  clear: () => { if (state.error) set({ error: '' }) },
  /** One thing at a time. The second one is ignored, its button is about to be switched off. */
  async run(label: string, job: (say: (text: string) => void) => Promise<void>): Promise<void> {
    if (state.busy) return
    set({ busy: label, error: '' })
    awake(true)
    let error = ''
    try { await job(text => set({ busy: text })) } catch (e) { error = (e as Error).message }
    awake(false)
    set({ busy: '', error })
  },
}
