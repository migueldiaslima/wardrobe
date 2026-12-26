import { css, mix, type Rgb } from './colour'
import type { Pin } from './plan'
import { Spin } from './spin'

// Everything that moves on the Today screen, without React: the line-up, the turn, the names of the pieces, the week.

export interface Figure { key: string; url: string; label: string; accent: Rgb; pins: Pin[]; turn?: Blob }
export interface DayMark { name: string; date: string; key?: string }
export interface Scene { list: Figure[]; week: DayMark[]; extra: Figure[]; headline: string; colours: 'sand' | 'outfit' }
export interface Told {
  /** Another look is in the middle */
  look: (key: string) => void
  pieces: (open: boolean) => void
  zoom: (week: boolean) => void
  day: (i: number) => void
  /** He used a gesture, so the hint may go */
  moved: () => void
  /** A tap on somebody who has no turn */
  still: () => void
  /** Frames per second of the last movement, and the share that came late */
  pace: (fps: number, late: number) => void
  /** A tap or a swipe, before anything else happens. True = it only closed something */
  touch: () => boolean
}

/** Shape of a cutout, see cutout/worker.ts: he is this tall in a photo and in a frame, and stands this far from the edge */
const RATIO = 800 / 1776, TALL = 0.982, SOLE = 0.007, TURN = { tall: 0.945, ratio: 540 / 1200 }
const SAND: Rgb = [214, 190, 160], PAPER: Rgb = [232, 234, 236]
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const ease = (t: number) => t * t * (3 - 2 * t)
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}
/** Writes a style only when it changed: the same value again still costs a repaint. */
const wrote = new WeakMap<Element, Record<string, string>>()
function put(e: HTMLElement | SVGElement, key: 'transform' | 'opacity' | 'zIndex' | 'visibility' | 'color' | 'backgroundColor', v: string) {
  let w = wrote.get(e)
  if (!w) wrote.set(e, w = {})
  if (w[key] !== v) { w[key] = v; e.style[key] = v }
}

export interface Ring { rx: number; ry: number; x: number; y: number }
/** The glass ring on the floor, the half behind him and the half in front. `fh` is how tall the picture of him is. */
export function ringPaths({ rx, ry, x, y }: Ring, fh: number): [string, string] {
  const arc = (s: number) => `M${x - rx} ${y}A${rx} ${ry} 0 0 ${s} ${x + rx} ${y}`
  const tube = (d: string, o: number) => `<path d="${d}" stroke="rgb(255 255 255/${0.34 * o})" stroke-width="${fh * 0.022}" stroke-linecap="round"/><path d="${d}" stroke="rgb(255 255 255/${0.95 * o})" stroke-width="1.6"/><path d="${d}" transform="translate(0 ${fh * 0.011})" stroke="rgb(60 36 14/${0.22 * o})"/>`
  return [tube(arc(1), 0.75), tube(arc(0), 1)]
}

interface Actor { fig: Figure; box: HTMLElement; img: HTMLImageElement; spin?: Spin }

export class Stage {
  private scene: Scene = { list: [], week: [], extra: [], headline: '', colours: 'sand' }
  private actors = new Map<string, Actor>()
  private W = 0; private H = 0; private F = 0; private fh = 0; private fw = 0
  /** Where the line-up is, where it goes, and how fast. One step per look, without an end */
  private pos = 0; private to = 0; private vel = 0
  private zoomed = 0; private zoomTo = 0; private opened = 0; private openTo = 0; private fan = 0
  /** The turn, in frames */
  private frame = 0; private speed = 0; private goal: number | null = null
  private raf = 0; private last = 0; private dead = false
  private drag?: { x: number; y: number; from: number; trail: [number, number][]; moved: boolean }
  private twist?: { x: number; from: number; t: number }
  private fingers = new Map<number, [number, number]>(); private pinch = 0
  private tapped = 0; private late = 0; private wheeled = -999
  private tint: Rgb = SAND
  /** Another screen is in front, and gives the room its colour */
  private lent?: Rgb
  private ring = { rx: 0, ry: 0, x: 0, y: 0 }
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  private readonly masts = [el('div', 'mast'), el('div', 'mast', 'Week')]
  private readonly sizes = [{ w: 0, s: 0 }, { w: 0, s: 0 }]
  private readonly back = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  private readonly front = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  private readonly row = el('div', 'line'); private readonly pins = el('div', 'pins hush'); private readonly marks: HTMLElement[] = []
  private readonly watch = new ResizeObserver(() => { this.size(); this.kick() })

  constructor(private root: HTMLElement, private room: HTMLElement, private tell: Told) {
    this.back.classList.add('ring'); this.front.classList.add('ring')
    for (const e of [...this.masts, this.back, this.front]) e.setAttribute('aria-hidden', 'true')
    root.prepend(...this.masts, this.back, this.row, this.front, this.pins)
    const on = (type: string, f: (e: any) => void, o?: AddEventListenerOptions) => root.addEventListener(type, f, o)
    on('pointerdown', this.down); on('pointermove', this.move); on('pointerup', this.up); on('pointercancel', this.cancel)
    on('wheel', this.wheel, { passive: false }); on('keydown', this.key)
    this.watch.observe(root)
    void document.fonts?.load('620 100px Mona').then(() => { if (!this.dead) { this.size(); this.kick() } }, () => undefined)
    if (this.calm) this.fan = 1
  }

  destroy() {
    this.dead = true
    cancelAnimationFrame(this.raf); clearTimeout(this.late)
    this.watch.disconnect()
    for (const a of this.actors.values()) a.spin?.destroy()
    this.root.replaceChildren()
  }

  // What stands on the stage

  private get n() { return this.scene.list.length }
  private wrap(v: number) { return this.n ? ((v % this.n) + this.n) % this.n : 0 }
  private get now(): Figure | undefined { return this.scene.list[this.wrap(Math.round(this.to))] }
  private get actor(): Actor | undefined { return this.now && this.actors.get(this.now.key) }

  /** New looks, another day, other colours. Whoever stands in the middle stays there, unless `show` names somebody else. */
  set(scene: Scene, show?: string) {
    const was = this.now?.key, before = this.n
    this.scene = scene
    const all = new Map([...scene.extra, ...scene.list].map(f => [f.key, f]))
    for (const [k, a] of this.actors) if (!all.has(k)) { a.spin?.destroy(); a.box.remove(); this.actors.delete(k) }
    for (const [k, fig] of all) {
      let a = this.actors.get(k)
      if (!a) {
        const box = el('figure', 'f'), img = el('img')
        img.draggable = false; img.decoding = 'async'
        box.append(el('i'), img)
        this.row.append(box)
        this.actors.set(k, a = { fig, box, img })
      }
      // Decoded before he comes into view, not while he moves
      if (a.img.src !== fig.url) { a.img.src = fig.url; a.img.decode().catch(() => undefined) }
      a.img.alt = fig.label
      if (fig.turn && fig.turn !== a.fig.turn || fig.turn && !a.spin) {
        a.spin?.destroy(); a.spin?.canvas.remove()
        const c = el('canvas')
        a.box.append(c)
        a.spin = new Spin(c, fig.turn, () => this.kick())
      }
      a.fig = fig
    }
    if (this.marks.length !== scene.week.length) { this.marks.splice(0).forEach(m => m.remove()); for (const _ of scene.week) { const m = el('div', 'day'); this.marks.push(m); this.row.append(m) } }
    scene.week.forEach((d, i) => { const b = el('b', '', d.name); this.marks[i].replaceChildren(b, d.date) })
    const at = Math.max(0, scene.list.findIndex(f => f.key === (show ?? was)))
    if (!was || !before || scene.list[at]?.key !== was || show) { this.pos = this.to = at; this.vel = 0; this.rest(); if (!was && !this.calm) this.fan = 0 }
    else { const off = this.pos - this.to; this.to = at; this.pos = at + off }
    if (this.masts[0].textContent !== scene.headline || !this.fh) { this.masts[0].textContent = scene.headline; this.size() } else if (this.openTo) this.showPins()
    this.kick()
    if (this.now && this.now.key !== was) this.tell.look(this.now.key)
  }

  private rest() { this.frame = 0; this.speed = 0; this.goal = null }

  zoom(week: boolean) { this.zoomTo = week ? 1 : 0; this.openTo = 0; this.showPins(); this.tell.zoom(week); this.kick() }
  get inWeek() { return this.zoomTo === 1 }
  pieces(open: boolean) { this.openTo = open ? 1 : 0; this.showPins(); this.tell.pieces(open); this.kick() }
  lend(colour?: Rgb) { this.lent = colour; this.kick() }
  /** The line-up moves by whole looks. */
  step(by: number) { if (this.n > 1) this.go(Math.round(this.to) + by) }
  first() { const d = this.wrap(-this.to + this.n / 2) - this.n / 2; this.go(Math.round(this.to + d)) }

  private go(i: number) {
    const was = this.now?.key
    this.to = i
    if (this.calm) this.pos = i
    if (this.now && this.now.key !== was) { this.rest(); this.tell.look(this.now.key) }
    this.kick()
  }

  /** Once around, by itself. */
  spin(): boolean {
    const s = this.actor?.spin
    if (!s?.total) return false
    if (this.goal === null) { this.goal = Math.round(this.frame / s.total) * s.total + s.total; this.speed = 0; this.kick() }
    return true
  }
  /** Ready to turn at once */
  get canSpin() { return !!this.actor?.spin?.awake && !this.zoomTo && !this.openTo && !this.frame && this.goal === null }

  // Sizes

  private get wide() { return this.W > this.H * 1.1 }
  private get big() { return this.W >= 760 }

  private fit(i: number) {
    const m = this.masts[i]
    m.style.fontSize = '100px'
    const w = m.offsetWidth || 1, s = Math.min(((this.W - (this.big ? 80 : 28)) / w) * 100, this.F * (this.wide ? 0.34 : 0.42))
    m.style.fontSize = `${s}px`
    this.sizes[i] = { w: (w * s) / 100, s }
  }

  private size() {
    this.W = this.root.clientWidth; this.H = this.root.clientHeight
    if (!this.W || !this.H) return
    const { W, H, wide, big } = this, F = this.F = H - (wide ? 136 : big ? 304 : 246)
    this.fit(0); this.fit(1)
    // The headline stays clear of the buttons, the head stands in front of it
    const top = Math.max(big ? 96 : 88, ((big ? 84 : 74) + this.sizes[0].s * 0.73 - F * 0.1) / 0.9)
    const fh = this.fh = Math.max(120, Math.min(F - top, W * 1.32)), fw = this.fw = fh * RATIO
    const ch = (fh * TALL) / TURN.tall
    this.room.style.setProperty('--fw', `${fw}px`); this.room.style.setProperty('--fh', `${fh}px`)
    this.room.style.setProperty('--cw', `${ch * TURN.ratio}px`); this.room.style.setProperty('--ch', `${ch}px`)
    this.room.style.setProperty('--cx', `${(fw - ch * TURN.ratio) / 2}px`); this.room.style.setProperty('--cy', `${(fh - ch) * SOLE}px`)
    this.room.style.setProperty('--floor', `${H - F + fh * 0.12}px`)
    this.room.style.setProperty('--cap', wide ? 'auto' : `${F + fh * 0.055 + (big ? 52 : 34)}px`); this.room.style.setProperty('--capb', wide ? '24px' : 'auto')
    this.room.style.setProperty('--capw', wide ? `${(W - 620) / 2 - 20}px` : 'none'); this.room.style.setProperty('--hint', `${F + fh * 0.05 + (wide ? 2 : big ? 20 : 7)}px`)
    this.ring = { rx: fh * 0.27, ry: fh * 0.054, x: W / 2, y: F - fh * 0.012 }
    const [back, front] = ringPaths(this.ring, fh)
    this.back.innerHTML = back
    this.front.innerHTML = front + `<circle cx="0" cy="0" r="${Math.max(9, fh * 0.019)}" fill="#fff" stroke="rgb(60 36 14/.25)"/>`
    this.showPins()
  }

  private showPins() {
    const f = this.now
    this.pins.classList.toggle('hush', !this.openTo)
    if (!this.openTo || !f) return
    const { W, F, fh } = this, mid = W / 2, top = F - fh * (1 - SOLE), tall = fh * TALL, wide = W >= 700
    this.pins.replaceChildren()
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    this.pins.append(svg)
    for (const p of f.pins) {
      const e = el('div', 'pin glass', p.name)
      this.pins.append(e)
      const y = top + tall * p.y, gap = wide ? fh * 0.21 : 0, w = e.offsetWidth, h = e.offsetHeight
      const x = wide ? (p.side < 0 ? mid - gap - w : mid + gap) : p.side < 0 ? 14 : W - 14 - w
      e.style.left = `${x}px`; e.style.top = `${clamp(y - h / 2, 70, F - h + 14)}px`
      const x1 = p.side < 0 ? x + w : x, x2 = mid + p.x * fh
      svg.insertAdjacentHTML('beforeend', `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}"/><circle cx="${x2}" cy="${y}" r="4.5"/>`)
    }
  }

  /** Height of a person, step between days, and where they stand */
  private week(): [number, number, number] {
    const h = Math.min(this.H * 0.42, this.W / 7 / 0.28), step = Math.min(this.W / 7.15, h * 0.36)
    return [h, step, (this.H - 20) / 2 + (h * 0.88 + this.sizes[1].s * 0.6 + 48) / 2 - 48]
  }

  /** The line-up or the zoom is on its way */
  private get moving() { return !!this.drag?.moved || Math.abs(this.pos - this.to) >= 0.02 || this.zoomed !== this.zoomTo }

  // Drawing

  private draw() {
    const { W, F, fh, fw, pos, n } = this, { list, week } = this.scene, z = ease(this.zoomed), o = ease(this.opened)
    const X1 = Math.min(W * 0.355, fh * 0.33), X2 = X1 * 0.74, [wh, wx, wy] = this.week(), small = wh / fh, fan = ease(clamp(this.fan, 0, 1)), half = n / 2
    for (const [key, a] of this.actors) {
      const j = list.findIndex(f => f.key === key), d = week.findIndex(m => m.key === key)
      let x = 0, y = 0, s = 1, op = 0, layer = 0
      if (j >= 0) {
        const far = n > 1 ? this.wrap(j - pos + half) - half : j - pos, v = Math.abs(far), c = Math.min(v, 1), r = Math.max(0, v - 1)
        x = Math.sign(far) * (c * X1 + r * X2) * fan * (1 + o * 0.4); y = -(c * fh * 0.035 + r * fh * 0.02); s = 1 - c * 0.14 - Math.min(r, 3) * 0.075
        op = clamp(1 - c * 0.08 - r * 0.2, 0, 1) * (v < 0.5 ? 1 : fan) * (1 - c * o * 0.86) * (n > 2 ? clamp((half - v) * 2.5, 0, 1) : 1)
        layer = 100 - Math.round(v * 10)
      }
      if (z) {
        const at = (d - 3) * wx
        if (j < 0) { x = at; y = wy - F; s = small }
        if (d >= 0) { x += (at - x) * z; y += (wy - F - y) * z; s += (small - s) * z }
        op += ((d >= 0 ? 1 : 0) - op) * z
        if (z > 0.5) layer = 20 - Math.abs(d - 3)
      }
      const hidden = op < 0.01
      put(a.box, 'visibility', hidden ? 'hidden' : '')
      if (hidden) continue
      put(a.box, 'transform', `translate3d(${(W / 2 - fw / 2 + x).toFixed(2)}px,${(F - fh + y + fh * SOLE).toFixed(2)}px,0) scale(${s.toFixed(4)})`)
      put(a.box, 'opacity', op.toFixed(3)); put(a.box, 'zIndex', String(layer))
    }
    this.marks.forEach((m, i) => { put(m, 'transform', `translate3d(${W / 2 + (i - 3) * wx}px,${wy + 14}px,0)`); put(m, 'opacity', String(clamp(z * 2.4 - 1.4, 0, 1))) })
    const [a, b] = this.masts, [p, q] = this.sizes
    put(a, 'transform', `translate(${(W - p.w) / 2}px,${F - fh + fh * 0.1 - p.s * 0.84}px)`); put(a, 'opacity', String(clamp(1 - z * 1.6, 0, 1)))
    put(b, 'transform', `translate(${(W - q.w) / 2}px,${wy - wh - q.s * 0.72 + wh * 0.12}px)`); put(b, 'opacity', String(clamp(z * 2 - 1, 0, 1)))
    // The turn: a canvas over the photo, only while he is not facing us
    const act = this.actor, spin = act?.spin, still = !this.moving, on = !!spin?.total && still && z < 0.02
    const t = spin?.total || 1, k = ((Math.round(this.frame) % t) + t) % t, turned = on && k !== 0 && spin!.go(k, this.speed >= 0)
    // Decoding frames takes the time of the next movement, so it waits until he stands
    if (spin && still) spin.wake()
    for (const x of this.actors.values()) if (x.spin) { const v = x === act && turned; put(x.spin.canvas, 'visibility', v ? 'visible' : 'hidden'); put(x.img, 'visibility', v ? 'hidden' : '') }
    const { rx, ry, x, y } = this.ring, g = (this.frame / t) * 2 * Math.PI + Math.PI / 2, knob = this.front.lastElementChild as SVGElement | null
    if (knob) { put(knob, 'transform', `translate(${(x + Math.cos(g) * rx).toFixed(1)}px,${(y + Math.sin(g) * ry).toFixed(1)}px)`); put(knob, 'opacity', String(on ? (Math.sin(g) >= -0.02 ? 1 : 0.45) : 0)) }
    const show = n ? clamp((1 - z * 3) * (1 - Math.min(1, Math.abs(pos - Math.round(pos)) * 1.4)), 0, 1) : 0
    put(this.back, 'opacity', show.toFixed(2)); put(this.front, 'opacity', show.toFixed(2))
  }

  private colour(dt: number): boolean {
    const { list, colours } = this.scene, i = Math.floor(this.pos)
    const goal = this.lent ?? (list.length ? mix(list[this.wrap(i)].accent, list[this.wrap(i + 1)].accent, this.pos - i) : SAND)
    this.tint = mix(this.tint, goal, this.calm ? 1 : 1 - Math.exp(-dt * (this.drag ? 30 : 12)))
    const near = this.tint.every((v, j) => Math.abs(v - goal[j]) < 0.6)
    if (near) this.tint = goal
    put(this.room, 'backgroundColor', css(colours === 'outfit' ? mix(PAPER, this.tint, 0.17) : SAND))
    for (const m of this.masts) put(m, 'color', colours === 'outfit' ? css(this.tint) : '#fff')
    return !near
  }

  /** Times between frames of the last movement, to see how smooth it is on a device */
  private gaps: number[] = []
  private paced() {
    const g = this.gaps.sort((a, b) => a - b)
    if (g.length > 15) this.tell.pace(Math.round(1000 / g[g.length >> 1]), g.filter(x => x > 1.6 * g[g.length >> 1]).length / g.length)
    this.gaps = []
  }

  private tick = (t: number) => {
    if (this.dead) return
    if (this.last && this.moving) this.gaps.push(t - this.last)
    const dt = this.last ? Math.min(0.032, (t - this.last) / 1000) : 0.008
    this.last = t
    let busy = false
    if (!this.drag?.moved) {
      this.vel += ((this.to - this.pos) * 150 - this.vel * 23) * dt; this.pos += this.vel * dt
      if (Math.abs(this.to - this.pos) + Math.abs(this.vel) > 0.002) busy = true; else { this.pos = this.to; this.vel = 0 }
    }
    const near = (v: number, goal: number) => { const nv = this.calm ? goal : v + Math.sign(goal - v) * Math.min(Math.abs(goal - v), dt * 2.1); if (nv !== goal) busy = true; return nv }
    this.zoomed = near(this.zoomed, this.zoomTo); this.opened = near(this.opened, this.openTo)
    if (this.fan < 1 && this.n) { this.fan += dt / 0.8; busy = true }
    const T = this.actor?.spin?.total ?? 0
    if (T && !this.twist) {
      if (this.goal !== null) {
        const d = this.goal - this.frame
        this.frame += clamp(d * dt * 4, (-T * dt) / 2.4, (T * dt) / 2.4)
        if (Math.abs(d) < 0.3) { this.frame = ((this.goal % T) + T) % T; this.goal = null }
        busy = true
      } else if (Math.abs(this.speed) > 0.4) {
        this.frame += this.speed * dt; this.speed *= Math.exp(-dt * 3.4); busy = true
        if (Math.abs(this.speed) <= T * 0.15) this.settle()
      }
    }
    this.draw()
    if (this.colour(dt)) busy = true
    this.raf = busy || this.drag || this.twist ? requestAnimationFrame(this.tick) : 0
    if (!this.raf) { this.last = 0; this.paced() }
  }
  private kick() { if (!this.raf && this.W && !this.dead) { this.last = 0; this.raf = requestAnimationFrame(this.tick) } }
  /** Close to the front or the back he goes all the way. */
  private settle() { const h = (this.actor?.spin?.total ?? 0) / 2, near = Math.round(this.frame / h) * h; if (h && Math.abs(near - this.frame) < h * 0.2) { this.goal = near; this.speed = 0 } }

  // Fingers, mouse, keys

  private down = (e: PointerEvent) => {
    this.root.setPointerCapture(e.pointerId)
    this.fingers.set(e.pointerId, [e.clientX, e.clientY])
    if (this.fingers.size === 2) { const [a, b] = [...this.fingers.values()]; this.pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); this.drag = this.twist = undefined; return }
    const { rx, x, y } = this.ring, onRing = Math.abs(e.clientX - x) < rx + 26 && e.clientY > y - this.fh * 0.07 && e.clientY < y + this.fh * 0.13
    if (onRing && this.actor?.spin?.total && !this.zoomTo && !this.openTo) { this.twist = { x: e.clientX, from: this.frame, t: e.timeStamp }; this.goal = null; this.speed = 0 }
    else this.drag = { x: e.clientX, y: e.clientY, from: this.pos, trail: [], moved: false }
    this.kick()
  }
  private move = (e: PointerEvent) => {
    if (!this.fingers.has(e.pointerId)) return
    this.fingers.set(e.pointerId, [e.clientX, e.clientY])
    if (this.fingers.size === 2 && this.pinch) {
      const [a, b] = [...this.fingers.values()], r = Math.hypot(a[0] - b[0], a[1] - b[1]) / this.pinch
      if (r < 0.82 && !this.zoomTo) { this.pinch = 0; this.zoom(true) } else if (r > 1.2 && this.zoomTo) { this.pinch = 0; this.zoom(false) }
      return
    }
    if (this.twist) {
      const T = this.actor?.spin?.total ?? 1, to = this.twist.from - ((e.clientX - this.twist.x) / (this.ring.rx * 2.6)) * T, dt = (e.timeStamp - this.twist.t) / 1000
      if (dt > 0) this.speed = 0.7 * this.speed + (0.3 * (to - this.frame)) / dt
      this.twist.t = e.timeStamp; this.frame = to
      if (Math.abs(e.clientX - this.twist.x) > 8) this.tell.moved()
      return
    }
    const d = this.drag
    if (!d || this.zoomTo) return
    const dx = e.clientX - d.x
    if (!d.moved && Math.hypot(dx, e.clientY - d.y) > 7) { d.moved = true; d.x = e.clientX; this.tell.touch(); if (this.openTo) this.pieces(false); return }
    if (!d.moved || this.n < 2) return
    this.pos = d.from - dx / Math.min(this.W * 0.4, this.fh * 0.4)
    d.trail.push([e.timeStamp, this.pos])
    if (d.trail.length > 6) d.trail.shift()
    const i = Math.round(this.pos)
    if (i !== Math.round(this.to)) this.go(i)
  }
  private up = (e: PointerEvent) => {
    this.fingers.delete(e.pointerId)
    if (this.twist) { this.twist = undefined; if (Math.abs(this.speed) < 2) { this.speed = 0; this.settle() } this.kick(); return }
    const d = this.drag
    this.drag = undefined
    if (!d) return
    if (!d.moved) return this.tap(e.clientX, e.clientY, e.timeStamp)
    const a = d.trail[0], b = d.trail[d.trail.length - 1]
    this.vel = a && b && b[0] > a[0] ? clamp(((b[1] - a[1]) / (b[0] - a[0])) * 1000, -14, 14) : 0
    this.go(Math.round(this.pos + this.vel * 0.16))
  }
  private cancel = (e: PointerEvent) => { this.fingers.delete(e.pointerId); this.drag = this.twist = undefined; this.go(Math.round(this.pos)) }

  /** One tap turns at once. A second one soon after takes the turn back and shows the pieces. */
  private tap(x: number, y: number, t: number) {
    if (this.tell.touch()) return
    if (this.zoomTo) { const i = clamp(Math.round((x - this.root.getBoundingClientRect().left - this.W / 2) / this.week()[1]) + 3, 0, 6); if (this.scene.week[i]?.key) this.tell.day(i); return }
    const d = x - this.root.getBoundingClientRect().left - this.W / 2
    if (Math.abs(d) < this.fh * 0.17) {
      if (this.openTo) return this.pieces(false)
      if (t - this.tapped < 330) { this.tapped = 0; return this.names() }
      this.tapped = t
      if (!this.spin() && this.now) this.late = window.setTimeout(this.tell.still, 340)
    } else if (this.openTo) this.pieces(false)
    else if (y < this.F + this.fh * 0.05) this.step(Math.sign(d))
  }
  private names() {
    clearTimeout(this.late)
    const T = this.actor?.spin?.total
    if (T && (this.frame || this.goal !== null)) this.goal = this.frame < T / 2 ? 0 : T
    this.tell.moved(); this.pieces(true)
  }

  private wheel = (e: WheelEvent) => {
    e.preventDefault()
    if (e.ctrlKey) { if (e.deltaY > 4 && !this.zoomTo) this.zoom(true); else if (e.deltaY < -4 && this.zoomTo) this.zoom(false); return }
    const v = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    if (Math.abs(v) > 12 && !this.zoomTo && e.timeStamp - this.wheeled > 260) { this.wheeled = e.timeStamp; this.step(Math.sign(v)) }
  }
  private key = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (by && !this.zoomTo) this.step(by)
    else if (e.key === ' ') { e.preventDefault(); if (!this.spin()) this.tell.still() }
    else if (e.key === 'Enter') { if (this.openTo) this.pieces(false); else this.names() }
    else if (e.key === 'Escape') { if (this.openTo) this.pieces(false); else if (this.zoomTo) this.zoom(false) }
  }
}
