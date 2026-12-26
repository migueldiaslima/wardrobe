import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'

const places = new Map<string, number>()
/** A screen that scrolls. Coming back to it, it is where it was. */
export function Page({ at, children, style, className = '' }: { at: string; children: ReactNode; style?: Record<`--${string}`, string>; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { ref.current!.scrollTop = places.get(at) ?? 0 }, [at])
  return <section className={`view on scroll ${className}`} ref={ref} style={style as CSSProperties} onScroll={e => { if (e.target === ref.current) places.set(at, ref.current!.scrollTop) }}>{children}</section>
}
export const forget = (at: string) => { places.delete(at) }
