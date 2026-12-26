import { nearest, wanted } from '../turn/motion'
import { readPack } from '../turn/pack'

/** Decoded frames may take this many bytes, 4 per pixel */
const MEMORY = 75e6
const PARALLEL = 4

/** The frames of one turn. Keeps those near the current one decoded and draws the closest it has. */
export class Spin {
  total = 0
  private frames: Blob[] = []
  private room = 0
  private ready = new Map<number, ImageBitmap>()
  private busy = new Set<number>()
  private broken = new Set<number>()
  private at = 0
  private drawn = -1
  private dead = false
  private asked = false

  constructor(readonly canvas: HTMLCanvasElement, blob: Blob, private changed: () => void) { void this.open(blob) }

  private async open(blob: Blob) {
    try {
      const p = await readPack(blob)
      if (this.dead) return
      this.frames = p.frames
      this.room = Math.min(p.frames.length, Math.floor(MEMORY / (p.width * p.height * 4)))
      this.canvas.width = p.width
      this.canvas.height = p.height
      this.total = p.frames.length
      this.changed()
    } catch (e) { console.warn('Turn:', e) }
  }

  /** Enough decoded to start turning */
  get awake() { return this.total > 0 && this.ready.size + this.broken.size >= Math.min(this.room, 6) }

  /** Starts decoding, around where he stands. */
  wake() { if (this.total && !this.asked) { this.asked = true; this.fill(true) } }

  /** Moves to a frame. True when the canvas shows a picture for it. */
  go(frame: number, forward: boolean): boolean {
    if (!this.total) return false
    this.asked = true
    this.at = ((Math.round(frame) % this.total) + this.total) % this.total
    this.fill(forward)
    return this.draw()
  }

  private fill(forward: boolean) {
    const list = wanted(this.total, this.at, forward, this.room), keep = new Set(list)
    for (const f of list) {
      if (this.busy.size >= PARALLEL) return
      if (this.ready.has(f) || this.busy.has(f) || this.broken.has(f)) continue
      if (this.ready.size + this.busy.size >= this.room) {
        const old = [...this.ready.keys()].find(k => !keep.has(k))
        if (old === undefined) return
        this.ready.get(old)!.close()
        this.ready.delete(old)
      }
      this.busy.add(f)
      createImageBitmap(this.frames[f]).then(b => { if (this.dead) b.close(); else this.ready.set(f, b) }, () => { this.broken.add(f) }).finally(() => {
        this.busy.delete(f)
        if (this.dead) return
        this.draw()
        this.changed()
        this.fill(forward)
      })
    }
  }

  private draw(): boolean {
    const f = nearest(this.ready.keys(), this.at, this.total)
    if (f === undefined) return this.drawn >= 0
    if (f !== this.drawn) {
      const x = this.canvas.getContext('2d')!
      x.clearRect(0, 0, this.canvas.width, this.canvas.height)
      x.drawImage(this.ready.get(f)!, 0, 0)
      this.drawn = f
    }
    return true
  }

  destroy() {
    this.dead = true
    for (const b of this.ready.values()) b.close()
    this.ready.clear()
    this.canvas.width = this.canvas.height = 1
  }
}
