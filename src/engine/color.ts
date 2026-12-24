export interface Lab { L: number; a: number; b: number; C: number; h: number }

const cache = new Map<string, Lab>()

export function lab(hex: string): Lab {
  const hit = cache.get(hex)
  if (hit) return hit
  const n = parseInt(hex.replace('#', ''), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047)
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b)
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
  const A = 500 * (x - y)
  const B = 200 * (y - z)
  const out = { L: 116 * y - 16, a: A, b: B, C: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 }
  cache.set(hex, out)
  return out
}

export function deltaE(x: string, y: string): number {
  const p = lab(x), q = lab(y)
  return Math.hypot(p.L - q.L, p.a - q.a, p.b - q.b)
}

/** Greys, black, white, navy, denim, beige and brown go with nearly anything. */
export function isNeutral(hex: string): boolean {
  const c = lab(hex)
  if (c.C < 14) return true
  const blue = c.h > 240 && c.h < 305
  if (blue && c.L < 55 && c.C < 45) return true
  const earth = c.h > 45 && c.h < 100
  return earth && c.C < 32
}

/** 0 to 1. How well two garment colours sit together. */
export function colorMatch(x: string, y: string): number {
  const nx = isNeutral(x), ny = isNeutral(y)
  if (nx && ny) {
    // Two darks that almost match look like a failed match (navy with black)
    const d = deltaE(x, y)
    return d > 4 && d < 16 ? 0.78 : 0.95
  }
  if (nx || ny) return 0.95
  const p = lab(x), q = lab(y)
  const dh = Math.min(Math.abs(p.h - q.h), 360 - Math.abs(p.h - q.h))
  const muted = p.C < 30 && q.C < 30 ? 0.15 : 0
  const base = dh < 30 ? 0.8 : dh < 75 ? 0.55 : dh < 150 ? 0.45 : 0.62
  return Math.min(0.9, base + muted)
}
