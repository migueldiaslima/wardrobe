import type { Leg, Pose } from '../types'
import { dragTo, easeBoth, frameAt, gapOf, glide, mod, nearest, ringOf, slowDown, speedAt, wanted, type Ring } from './motion'
import { readPack } from './pack'
import { drawFrame, join } from './seam'

// Everything that moves in <Turn>, without React: it draws on the canvas and fades the photo that lies over it.

/** Decoded frames may take this many bytes in total, 4 per pixel */
const MEMORY = 75e6
/** Decoded at the same time */
const PARALLEL = 4
const TURN_MS = 6000
/** How long the sharp photo stands still before the first turn */
const HOLD_MS = 600
const ZOOM = 2.5

interface Parts { box: HTMLElement; canvas: HTMLCanvasElement; img: HTMLImageElement }
interface Input { photos: Partial<Record<Pose, Blob>>; legs: Leg[]; auto: boolean }
interface Move { from: number; to: number; ms: number; ease: (s: number) => number; spent: number }

export class Viewer {
  private dead = false
  private urls = new Map<Pose, string>()
  private ring?: Ring
  private frames: Blob[] = []
  private slide: number[] = []
  private room = 0
  private ready = new Map<number, ImageBitmap>()
  private busy = new Set<number>()
  private broken = new Set<number>()
  /** Photos he can stop on: position and pose */
  private stops: { at: number; pose: Pose }[] = []

  private turn = 0
  private forward = true
  private drawn = -1
  private move?: Move
  /** The first turn has not started yet */
  private waiting = false
  /** Goes on with the first turn, when the finger that stopped it only scrolled the page */
  private resume?: () => void
  private raf = 0
  private last = 0
  private timer = 0
  private shown?: Pose
  private finger?: { id: number; x: number; y: number; turn: number; width: number; dragging: boolean; moves: { t: number; turn: number }[] }
  private tap?: { t: number; x: number; y: number }
  private zoom?: { x: number; y: number; atX: number; atY: number }

  constructor(private parts: Parts, private input: Input, private onRing: (state: 'ready' | 'broken') => void) {
    if (input.photos.front) void this.show('front', true)
    if (input.legs.length) void this.open()
  }

  destroy() {
    this.dead = true
    cancelAnimationFrame(this.raf)
    clearTimeout(this.timer)
    for (const b of this.ready.values()) b.close()
    this.ready.clear()
    const { canvas, img } = this.parts
    this.unzoom()
    img.removeAttribute('src')
    img.style.opacity = '0'
    canvas.width = canvas.height = 1
    for (const u of this.urls.values()) URL.revokeObjectURL(u)
    this.urls.clear()
  }

  // Frames

  private async open() {
    const { legs, photos, auto } = this.input
    const opened = performance.now()
    try {
      const packs = await Promise.all(legs.map(l => readPack(l.frames)))
      if (this.dead) return
      const all = await join(packs)
      if (this.dead) return
      const ring = ringOf(legs.map((l, i) => ({ from: l.from, to: l.to, count: all.counts[i] })))
      if (!ring) return
      this.ring = ring
      this.frames = all.frames
      this.slide = all.slide
      const { width, height } = packs[0]
      this.room = Math.min(ring.total, Math.max(3, Math.floor(MEMORY / (width * height * 4))))
      this.parts.canvas.width = width
      this.parts.canvas.height = height
      this.stops = ring.stretches.filter(s => photos[s.from]).map(s => ({ at: s.start, pose: s.from }))
      this.onRing('ready')
      this.fill()
      if (auto && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.waitForStart(opened)
    } catch (e) {
      if (this.dead) return
      console.warn('Turn:', e)
      this.onRing('broken')
    }
  }

  /** The first turn starts when the photo has been up for a moment and the first frames are there. */
  private waitForStart(opened: number) {
    this.waiting = true
    this.timer = window.setTimeout(() => {
      const enough = Math.min(this.room, 6)
      if (this.finger || performance.now() - opened < HOLD_MS || this.ready.size + this.broken.size < enough) return this.waitForStart(opened)
      this.run({ from: 0, to: 1, ms: TURN_MS, ease: easeBoth, spent: 0 })
    }, 50)
  }

  /** Decodes what is needed around the current position and lets go of the rest. */
  private fill() {
    if (this.dead || !this.ring) return
    const list = wanted(this.ring.total, frameAt(this.ring, this.turn), this.forward, this.room)
    const keep = new Set(list)
    for (const f of list) {
      if (this.busy.size >= PARALLEL) break
      if (this.ready.has(f) || this.busy.has(f) || this.broken.has(f)) continue
      if (this.ready.size + this.busy.size >= this.room && !this.drop(keep)) break
      this.busy.add(f)
      createImageBitmap(this.frames[f]).then(b => {
        if (this.dead) b.close()
        else this.ready.set(f, b)
      }, () => { this.broken.add(f) }).finally(() => {
        this.busy.delete(f)
        if (this.dead) return
        this.draw()
        this.fill()
      })
    }
  }

  /** Frees the decoded frame that is farthest away. The canvas keeps its picture, so nothing goes blank. */
  private drop(keep: Set<number>): boolean {
    const here = frameAt(this.ring!, this.turn)
    let far: number | undefined, gap = -1
    for (const f of this.ready.keys()) if (!keep.has(f)) {
      const g = gapOf(f, here, this.ring!.total)
      if (g > gap) { far = f; gap = g }
    }
    if (far === undefined) return false
    this.ready.get(far)!.close()
    this.ready.delete(far)
    return true
  }

  private draw() {
    if (!this.ring) return
    const f = nearest(this.ready.keys(), frameAt(this.ring, this.turn), this.ring.total)
    if (f === undefined || f === this.drawn) return
    drawFrame(this.parts.canvas, this.ready.get(f)!, this.slide[f])
    this.drawn = f
  }

  // Sharp photo

  private async show(pose: Pose, now = false) {
    const { img } = this.parts, blob = this.input.photos[pose]
    if (!blob || this.shown === pose) return
    this.shown = pose
    let url = this.urls.get(pose)
    if (!url) this.urls.set(pose, url = URL.createObjectURL(blob))
    if (img.src !== url) img.src = url
    try { await img.decode() } catch {
      // Replaced or unreadable. An unreadable photo stays hidden and the frame is what he sees.
      if (!this.dead && this.shown === pose && img.src === url) this.shown = undefined
      return
    }
    if (this.dead || this.shown !== pose) return
    img.style.transition = now ? 'none' : ''
    img.style.opacity = '1'
  }

  private hide(fade = false) {
    const { img } = this.parts
    this.unzoom()
    if (!this.shown) return
    this.shown = undefined
    img.style.transition = fade ? '' : 'none'
    img.style.opacity = '0'
  }

  // Movement

  private goto(turn: number) {
    if (turn === this.turn) return
    this.forward = turn > this.turn
    this.turn = turn
    this.draw()
    this.fill()
  }

  private run(move: Move) {
    this.stop()
    this.move = move
    // The first turn starts slowly enough to fade. After that only frames while he moves.
    if (move.to !== this.turn) this.hide(move.ms === TURN_MS)
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.tick)
  }

  private tick = (now: number) => {
    const m = this.move
    if (this.dead || !m) return
    // A slow moment of the phone makes the turn later, never makes it jump
    m.spent += Math.max(0, Math.min(50, now - this.last))
    this.last = now
    const s = m.ms ? Math.min(1, m.spent / m.ms) : 1
    this.goto(s < 1 ? m.from + (m.to - m.from) * m.ease(s) : m.to)
    if (s < 1) this.raf = requestAnimationFrame(this.tick)
    else this.rest()
  }

  private stop() {
    cancelAnimationFrame(this.raf)
    clearTimeout(this.timer)
    this.waiting = false
    this.move = undefined
  }

  /** He stands still: back to a position within one turn, and the sharp photo when there is one for it. */
  private rest() {
    this.move = undefined
    this.turn = mod(this.turn, 1)
    const stop = this.stops.find(s => s.at === this.turn)
    if (stop) void this.show(stop.pose)
    this.say()
  }

  private say() {
    const { box } = this.parts, now = Math.round(mod(this.turn, 1) * 360) % 360
    box.setAttribute('aria-valuenow', String(now))
    box.setAttribute('aria-valuetext', { 0: 'front', 90: 'left side', 180: 'back', 270: 'right side' }[now] ?? `${now} degrees`)
  }

  private letGo(speed: number) {
    const { to, ms } = glide(this.turn, speed, this.stops.map(s => s.at))
    this.run({ from: this.turn, to, ms, ease: slowDown, spent: 0 })
  }

  // Input

  down(e: PointerEvent) {
    if (!e.isPrimary || e.button) return
    if (this.zoom) { this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: 0, width: 1, dragging: false, moves: [] }; return }
    if (this.ring) {
      const first = this.move?.ms === TURN_MS ? this.move : undefined
      this.resume = first ? () => this.run(first) : this.waiting ? () => this.waitForStart(0) : undefined
      this.stop()
    }
    this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: this.turn, width: this.parts.box.clientWidth, dragging: false, moves: [] }
  }

  moved(e: PointerEvent) {
    const f = this.finger
    if (f?.id !== e.pointerId) return
    const dx = e.clientX - f.x, dy = e.clientY - f.y
    if (!f.dragging) {
      if (Math.hypot(dx, dy) < 5) return
      f.dragging = true
      this.parts.box.setPointerCapture(e.pointerId)
      // Start from here, so the first step is not a jump
      f.x = e.clientX
      f.y = e.clientY
      return
    }
    if (this.zoom) { this.pan(dx, dy); f.x = e.clientX; f.y = e.clientY; return }
    if (!this.ring) return
    this.stop()
    this.hide()
    f.moves.push({ t: e.timeStamp, turn: dragTo(f.turn, dx, f.width) })
    if (f.moves.length > 20) f.moves.shift()
    this.raf = requestAnimationFrame(() => this.goto(f.moves[f.moves.length - 1].turn))
  }

  up(e: PointerEvent) {
    const f = this.finger
    if (f?.id !== e.pointerId) return
    this.finger = undefined
    const tap = !f.dragging && this.doubleTap(e)
    if (this.zoom || !this.ring || tap) return
    const at = f.moves[f.moves.length - 1]
    if (at) this.goto(at.turn)
    this.letGo(speedAt(f.moves, e.timeStamp))
  }

  /** The browser took the finger, to scroll the page. An interrupted first turn goes on. */
  cancel(e: PointerEvent) {
    const f = this.finger
    if (f?.id !== e.pointerId) return
    this.finger = undefined
    if (this.zoom || !this.ring) return
    if (this.resume && !f.moves.length) this.resume()
    else this.letGo(0)
  }

  /** An eighth of a turn per key press. Pressing again while he moves adds up. */
  key(e: KeyboardEvent) {
    const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!dir || !this.ring || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const from = this.move && this.move.ms !== TURN_MS ? this.move.to : this.turn
    const to = (dir > 0 ? Math.floor(from * 8 + 1e-6) + 1 : Math.ceil(from * 8 - 1e-6) - 1) / 8
    this.run({ from: this.turn, to, ms: 350, ease: slowDown, spent: 0 })
  }

  // Zoom, on the sharp photo only

  private doubleTap(e: PointerEvent): boolean {
    const t = this.tap
    const again = !!t && e.timeStamp - t.t < 350 && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 40
    this.tap = again ? undefined : { t: e.timeStamp, x: e.clientX, y: e.clientY }
    if (!again) return false
    if (this.zoom) { this.unzoom(); return true }
    if (!this.shown || this.parts.img.style.opacity !== '1') return false
    const r = this.parts.box.getBoundingClientRect()
    this.zoom = { x: 0, y: 0, atX: e.clientX - r.left, atY: e.clientY - r.top }
    this.parts.box.dataset.zoom = ''
    this.pan(0, 0)
    return true
  }

  private pan(dx: number, dy: number) {
    const z = this.zoom!, { box, img } = this.parts
    // The tapped point stays under the finger. Never past the edge of the photo.
    const fit = (v: number, at: number) => Math.max(-(ZOOM - 1) * (1 - at), Math.min((ZOOM - 1) * at, v))
    z.x = fit(z.x + dx / box.clientWidth, z.atX / box.clientWidth)
    z.y = fit(z.y + dy / box.clientHeight, z.atY / box.clientHeight)
    img.style.transformOrigin = `${(100 * z.atX) / box.clientWidth}% ${(100 * z.atY) / box.clientHeight}%`
    img.style.transform = `translate(${100 * z.x}%, ${100 * z.y}%) scale(${ZOOM})`
  }

  private unzoom() {
    if (!this.zoom) return
    this.zoom = undefined
    delete this.parts.box.dataset.zoom
    this.parts.img.style.transform = ''
  }
}
