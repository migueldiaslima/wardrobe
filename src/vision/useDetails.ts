import { useEffect, useState } from 'react'
import type { Garment } from '../types'
import { GeminiError } from '../gemini/client'
import { isSample, store } from '../store/store'
import { readDetailsOf } from './intake'

/** Milliseconds. The free key allows few calls a minute, and photos the user adds go first. */
export const PACE = {
  /** After the app opens or the key changes, so a key being typed is not tried letter by letter */
  start: 4_000,
  /** Between two pieces */
  gap: 10_000,
  /** After Google was busy, out of free calls or out of reach. Doubles each time up to the longest */
  pause: 60_000,
  longest: 15 * 60_000,
}
/** The first try and two more, per app start */
const TRIES = 3

export interface DetailsState {
  /** Pieces still to read */
  left: number
  /** Working through them now. False while it waits for Google, a key, the network or the screen */
  busy: boolean
}

export interface ReaderParts {
  photo: (imageId: string) => Promise<Blob | undefined>
  read: (piece: Garment, photo: Blob, key: string) => Promise<string>
  save: (id: string, details: string) => void
  tell: (s: DetailsState) => void
}

/** Google's side is the problem, not the photo */
const later = (e: unknown) => e instanceof GeminiError && (e.status === 429 || e.status === 503 || /^Could not reach/.test(e.message))
const badKey = (e: unknown) => e instanceof GeminiError && (e.status === 401 || e.status === 403 || /API key/.test(e.message))

/** Fills in missing details, one piece at a time. No React in here, so it can be tested with fake timers. */
export class DetailsReader {
  private pieces: Garment[] = []
  private key = ''
  private on = false
  private refused = false
  private reading = false
  private timer?: ReturnType<typeof setTimeout>
  /** Current pause after trouble on Google's side, 0 when all is well */
  private pause = 0
  private tries = new Map<string, number>()

  constructor(readonly parts: ReaderParts) {}

  /** Call with the newest pieces after every change. */
  update(pieces: Garment[], key: string, on: boolean) {
    this.pieces = pieces
    this.on = on
    if (key !== this.key) {
      this.key = key
      this.refused = false
      this.pause = 0
      this.wait(PACE.start)
    }
    this.next()
  }

  stop() {
    clearTimeout(this.timer)
    this.timer = undefined
    this.on = false
    this.key = ''
  }

  private triesOf = (g: Garment) => this.tries.get(g.id) ?? 0

  /** Pieces that failed go to the end of the line */
  private waiting = () => this.pieces
    .filter(g => g.imageId && g.details === undefined && !isSample(g.id) && this.triesOf(g) < TRIES)
    .sort((a, b) => this.triesOf(a) - this.triesOf(b))

  private wait(ms: number) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => { this.timer = undefined; this.next() }, ms)
  }

  private next() {
    const [g] = this.waiting()
    if (g && this.on && this.key && !this.refused && !this.reading && !this.timer) {
      this.reading = true
      this.readOne(g).finally(() => { this.reading = false; this.next() })
    }
    this.report()
  }

  private report() {
    const left = this.waiting().length
    this.parts.tell({ left, busy: left > 0 && this.on && !!this.key && !this.refused && !this.pause })
  }

  private async readOne(g: Garment) {
    const { key } = this
    const count = (n: number) => { this.tries.set(g.id, n) }
    const photo = await this.parts.photo(g.imageId!).catch(() => undefined)
    if (!photo) return count(TRIES)
    try {
      const details = await this.parts.read(g, photo, key)
      count(TRIES)
      this.pause = 0
      // Meanwhile the piece may be gone, or the user may have typed the details
      if (this.pieces.some(x => x.id === g.id && x.details === undefined)) this.parts.save(g.id, details)
    } catch (e) {
      // An answer about an older key says nothing about the new one
      if (key !== this.key) return
      if (later(e)) this.pause = Math.min(PACE.longest, this.pause * 2 || PACE.pause)
      else if (badKey(e)) { this.refused = true; return }
      else { this.pause = 0; count(this.triesOf(g) + 1) }
    }
    if (key === this.key) this.wait(this.pause || PACE.gap)
  }
}

const awake = () => document.visibilityState === 'visible' && navigator.onLine

/**
 * Reads the details of owned and considered pieces that never had them, quietly in the background.
 * `save` must merge this one field into the newest version of the piece.
 */
export function useDetails(garments: Garment[], key: string, ready: boolean, save: (id: string, details: string) => void): DetailsState {
  const [state, setState] = useState<DetailsState>({ left: 0, busy: false })
  const [on, setOn] = useState(awake)
  const [box] = useState(() => {
    const box = {
      save,
      reader: new DetailsReader({
        photo: id => store.blob(id),
        read: readDetailsOf,
        save: (id, details) => box.save(id, details),
        tell: s => setState(old => (old.left === s.left && old.busy === s.busy ? old : s)),
      }),
    }
    return box
  })
  useEffect(() => { box.save = save })
  useEffect(() => {
    const look = () => setOn(awake())
    document.addEventListener('visibilitychange', look)
    addEventListener('online', look)
    addEventListener('offline', look)
    look()
    return () => {
      document.removeEventListener('visibilitychange', look)
      removeEventListener('online', look)
      removeEventListener('offline', look)
      box.reader.stop()
    }
  }, [])
  useEffect(() => box.reader.update(garments, key, ready && on), [garments, key, ready, on])
  return state
}
