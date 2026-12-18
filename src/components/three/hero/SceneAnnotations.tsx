import { useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@/components/three/SafeHtml'

type Side = 'left' | 'right'

/**
 * A tiny mono label anchored to a world point: dot, angled leader line and
 * text. Pure DOM, positioned by drei <Html>. Decorative (aria-hidden).
 */
function Leader({
  position,
  side,
  rise = 34,
  run = 56,
  children,
  innerRef,
}: {
  position: [number, number, number]
  side: Side
  rise?: number
  run?: number
  children: ReactNode
  innerRef: (el: HTMLDivElement | null) => void
}) {
  const dir = side === 'right' ? 1 : -1
  const len = Math.hypot(run, rise)
  const angle = (Math.atan2(-rise, run * dir) * 180) / Math.PI
  return (
    <Html position={position} zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
      <div ref={innerRef} aria-hidden className="relative" style={{ opacity: 0, transition: 'opacity 1.4s cubic-bezier(0.16, 1, 0.3, 1)' }}>
        <span className="absolute -left-[2.5px] -top-[2.5px] h-[5px] w-[5px] rounded-full border border-porcelain/70" />
        <span
          className="absolute left-0 top-0 h-px origin-left bg-porcelain/35"
          style={{ width: len, transform: `rotate(${angle}deg)` }}
        />
        <span
          className="absolute top-0 h-px bg-porcelain/35"
          style={{ width: 22, left: side === 'right' ? run : -run - 22, transform: `translateY(${-rise}px)` }}
        />
        <span
          className="annot absolute whitespace-nowrap text-[0.625rem] tabular-nums text-porcelain/70"
          style={{
            top: -rise - 7,
            ...(side === 'right' ? { left: run + 30 } : { right: run + 30 }),
          }}
        >
          {children}
        </span>
      </div>
    </Html>
  )
}

/**
 * The 2–3 live annotations around the specimen. They fade in once the scene
 * has rendered, fade out as the camera pushes in, and the time label ticks by
 * writing textContent directly (no React state per frame).
 */
export function SceneAnnotations({
  progressRef,
  radius,
  reduced,
}: {
  progressRef: { current: number }
  radius: number
  reduced?: boolean
}) {
  const els = useRef<(HTMLDivElement | null)[]>([])
  const timeEl = useRef<HTMLSpanElement>(null)
  const acc = useRef({ t: 12.04, last: 0, shown: false, born: 0 })

  useFrame((state, dt) => {
    const a = acc.current
    if (!a.born) a.born = state.clock.elapsedTime
    if (!reduced) a.t += Math.min(dt, 0.05)
    const now = state.clock.elapsedTime
    if (timeEl.current && now - a.last > 0.06) {
      a.last = now
      timeEl.current.textContent = `t = ${a.t.toFixed(2)} s`
    }
    // appear after the canvas has faded in a little
    const visible = now - a.born > 1.2 && progressRef.current < 0.18
    if (visible !== a.shown) {
      a.shown = visible
      for (const el of els.current) if (el) el.style.opacity = visible ? '1' : '0'
    }
  })

  const r = radius
  return (
    <group>
      <Leader position={[r * 0.55, r * 0.78, r * 0.2]} side="right" rise={46} run={70} innerRef={(el) => (els.current[0] = el)}>
        Specimen 001 · Topological surface
      </Leader>
      <Leader position={[-r * 0.86, r * 0.18, r * 0.35]} side="left" rise={26} run={48} innerRef={(el) => (els.current[1] = el)}>
        κ 0.618
      </Leader>
      <Leader position={[r * 0.72, -r * 0.62, r * 0.3]} side="right" rise={-30} run={58} innerRef={(el) => (els.current[2] = el)}>
        <span ref={timeEl}>t = 12.04 s</span>
      </Leader>
    </group>
  )
}
