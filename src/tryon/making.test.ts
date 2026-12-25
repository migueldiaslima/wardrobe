import { describe, expect, it, vi } from 'vitest'
import { making } from './making'

vi.mock('./prepare', () => ({ awake: vi.fn() }))

describe('what is being made', () => {
  it('ignores a second job while one runs, so nothing is paid twice', async () => {
    let done!: () => void
    const second = vi.fn(async () => undefined)
    const first = making.run('Photo', () => new Promise<void>(ok => { done = ok }))
    await making.run('Photo', second)
    expect(second).not.toHaveBeenCalled()
    expect(making.get().busy).toBe('Photo')
    done()
    await first
    expect(making.get()).toEqual({ busy: '', error: '' })
  })
  it('keeps the error until it is cleared', async () => {
    await making.run('Photo', async () => { throw new Error('No luck.') })
    expect(making.get()).toEqual({ busy: '', error: 'No luck.' })
    making.clear()
    expect(making.get().error).toBe('')
  })
})
