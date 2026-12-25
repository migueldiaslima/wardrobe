import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Garment } from '../types'
import { GeminiError } from '../gemini/client'
import { DetailsReader, PACE, type DetailsState } from './useDetails'

const piece = (id: string, more: Partial<Garment> = {}): Garment => ({
  id, name: id, slot: 'top', kind: 'tee', color: '#ffffff', pattern: 'solid', formality: 2, occasions: ['casual'], seasons: ['warm'],
  status: 'owned', createdAt: 0, imageId: `img:${id}`, ...more,
})

/** The app around the reader: saving merges one field and hands the new list back. */
function app(pieces: Garment[], read: (id: string) => Promise<string>) {
  const calls: string[] = []
  const a = {
    pieces, calls, key: 'k', on: true, state: { left: -1, busy: false } as DetailsState, now: 0, most: 0, saves: [] as string[],
    set(next: Garment[]) { a.pieces = next; a.go() },
    go() { reader.update(a.pieces, a.key, a.on) },
    details: () => a.pieces.map(g => g.details),
  }
  const reader = new DetailsReader({
    photo: async id => (id === 'img:lost' ? undefined : new Blob(['x'])),
    read: async g => {
      calls.push(g.id); a.most = Math.max(a.most, ++a.now)
      try { return await read(g.id) } finally { a.now-- }
    },
    save: (id, details) => { a.saves.push(id); a.set(a.pieces.map(g => (g.id === id ? { ...g, details } : g))) },
    tell: s => { a.state = s },
  })
  return Object.assign(a, { reader })
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const slow = (ms: number, text: string) => new Promise<string>(r => setTimeout(() => r(text), ms))

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('DetailsReader', () => {
  it('fills what was never read, one at a time, with a pause between calls', async () => {
    const a = app([piece('a'), piece('demo-b'), piece('c', { details: '' }), piece('d', { imageId: undefined }), piece('e', { status: 'candidate' })], id => slow(3000, `text ${id}`))
    a.go()
    expect(a.state).toEqual({ left: 2, busy: true })
    await pass(PACE.start - 1)
    expect(a.calls).toEqual([])
    await pass(1)
    expect(a.calls).toEqual(['a'])
    await pass(3000)
    expect(a.details()).toEqual(['text a', undefined, '', undefined, undefined])
    expect(a.state).toEqual({ left: 1, busy: true })
    await pass(PACE.gap - 1)
    expect(a.calls).toEqual(['a'])
    await pass(1 + 3000)
    expect(a.calls).toEqual(['a', 'e'])
    expect(a.state).toEqual({ left: 0, busy: false })
    expect(a.most).toBe(1)
  })
  it('works only while it may, and goes on afterwards', async () => {
    const a = app([piece('a'), piece('b')], async id => id)
    a.on = false; a.go()
    await pass(60_000)
    expect(a.calls).toEqual([])
    expect(a.state).toEqual({ left: 2, busy: false })
    a.on = true; a.go()
    await pass(0)
    expect(a.calls).toEqual(['a'])
    a.on = false; a.go()
    await pass(60_000)
    expect(a.calls).toEqual(['a'])
    a.on = true; a.go()
    await pass(0)
    expect(a.calls).toEqual(['a', 'b'])
  })
  it('does nothing without a key', async () => {
    const a = app([piece('a')], async id => id)
    a.key = ''; a.go()
    await pass(60_000)
    expect(a.calls).toEqual([])
    expect(a.state).toEqual({ left: 1, busy: false })
  })
  it('survives a deleted piece and keeps edits made meanwhile', async () => {
    const a = app([piece('a'), piece('b'), piece('c')], id => slow(3000, `text ${id}`))
    a.go()
    await pass(PACE.start + 1000)
    a.set(a.pieces.filter(g => g.id !== 'a'))
    await pass(2000)
    expect(a.saves).toEqual([])
    await pass(PACE.gap + 1000)
    // The user types the details of b while Google is reading it, and renames c
    a.set(a.pieces.map(g => (g.id === 'b' ? { ...g, details: 'mine' } : { ...g, name: 'Renamed' })))
    await pass(2000)
    expect(a.saves).toEqual([])
    await pass(PACE.gap + 3000)
    expect(a.pieces).toMatchObject([{ id: 'b', details: 'mine' }, { id: 'c', name: 'Renamed', details: 'text c' }])
  })
  it('tries a failing piece three times at most, after the others', async () => {
    const a = app([piece('bad'), piece('b'), piece('c')], async id => { if (id === 'bad') throw new GeminiError('Google returned 400. No', 400); return id })
    a.go()
    await pass(30 * 60_000)
    expect(a.calls).toEqual(['bad', 'b', 'c', 'bad', 'bad'])
    expect(a.state).toEqual({ left: 0, busy: false })
    // Edits do not start it again
    a.set(a.pieces.map(g => ({ ...g, name: 'New name' })))
    await pass(30 * 60_000)
    expect(a.calls).toHaveLength(5)
  })
  it('skips a piece whose photo is missing, without a call', async () => {
    const a = app([piece('lost'), piece('b')], async id => id)
    a.go()
    await pass(PACE.start)
    expect(a.calls).toEqual(['b'])
    expect(a.state.left).toBe(0)
  })
  it('stops quietly on a bad key, and starts again with a new one', async () => {
    const a = app([piece('a'), piece('b')], async id => { if (a.key === 'k') throw new GeminiError('Google did not accept the API key. Check it in Settings.', 400); return id })
    a.go()
    await pass(60 * 60_000)
    a.set([...a.pieces])
    await pass(60 * 60_000)
    expect(a.calls).toEqual(['a'])
    expect(a.state).toEqual({ left: 2, busy: false })
    a.key = 'k2'; a.go()
    await pass(PACE.start + PACE.gap)
    expect(a.details()).toEqual(['a', 'b'])
  })
  it('does not try a key letter by letter while it is typed', async () => {
    const a = app([piece('a')], async id => id)
    for (const key of ['A', 'AI', 'AIz', 'AIza']) { a.key = key; a.go(); await pass(300) }
    expect(a.calls).toEqual([])
    await pass(PACE.start)
    expect(a.calls).toEqual(['a'])
  })
  it('waits longer each time the free calls are used up, without blaming the piece', async () => {
    let quota = 0
    const a = app([piece('a'), piece('b')], async id => { if (quota-- > 0) throw new GeminiError('Google says the quota or credit is used up.', 429); return id })
    quota = 5
    a.go()
    await pass(PACE.start)
    expect(a.state).toEqual({ left: 2, busy: false })
    await pass(PACE.pause - 1)
    expect(a.calls).toHaveLength(1)
    await pass(1)
    expect(a.calls).toHaveLength(2)
    await pass(2 * PACE.pause - 1)
    expect(a.calls).toHaveLength(2)
    await pass(1 + (4 + 8) * PACE.pause)
    expect(a.calls).toHaveLength(5)
    await pass(PACE.longest)
    expect(a.details()).toEqual(['a', undefined])
    expect(a.state).toEqual({ left: 1, busy: true })
    await pass(PACE.gap)
    expect(a.details()).toEqual(['a', 'b'])
  })
  it('reads a piece once per start, also if its details get lost again', async () => {
    const a = app([piece('a')], async id => id)
    a.go()
    await pass(PACE.start)
    a.set([piece('a')])
    await pass(60 * 60_000)
    expect(a.calls).toEqual(['a'])
  })
  it('stops with the app', async () => {
    const a = app([piece('a')], async id => id)
    a.go()
    a.reader.stop()
    await pass(60_000)
    expect(a.calls).toEqual([])
  })
})
