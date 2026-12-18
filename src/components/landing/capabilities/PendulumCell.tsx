import { useEffect, useRef, useState } from 'react'
import { Slider, cx } from '@/components/ui'
import { capabilities, gravityPresets, pendulumLimits } from '@/data/capabilities'
import { useInView, usePrefersReducedMotion } from '@/hooks'
import { Cell } from './Cell'

/* drawing constants (SVG user units) */
const VB_W = 320
const VB_H = 236
const PIVOT = { x: 172, y: 22 }
const PX_PER_M = 96
const BOB_R = 9

/** Simple pendulum, small-angle approximation: T = 2π√(L/g). */
export function pendulumPeriod(length: number, g: number) {
  return 2 * Math.PI * Math.sqrt(length / g)
}

/**
 * Animates θ(t) = θ₀·cos(φ) by writing the arm's transform directly (no React
 * state per frame). φ advances by 2π·dt/T, so changing L or g alters the speed
 * without a jump in position.
 */
function usePendulumMotion(period: number, running: boolean, amplitudeDeg: number) {
  const armRef = useRef<SVGGElement>(null)
  const periodRef = useRef(period)
  const phase = useRef(0)
  useEffect(() => {
    periodRef.current = period
  }, [period])

  useEffect(() => {
    const arm = armRef.current
    if (!arm) return
    const apply = () => arm.setAttribute('transform', `rotate(${amplitudeDeg * Math.cos(phase.current)} ${PIVOT.x} ${PIVOT.y})`)
    apply()
    if (!running) return
    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      phase.current = (phase.current + (2 * Math.PI * dt) / periodRef.current) % (2 * Math.PI)
      apply()
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [running, amplitudeDeg])

  return armRef
}

export function PendulumCell({ className }: { className?: string }) {
  const reduced = usePrefersReducedMotion()
  const [length, setLength] = useState(pendulumLimits.length.default)
  const [g, setG] = useState(pendulumLimits.gravity.default)
  const [playing, setPlaying] = useState(!reduced)
  const [viewRef, inView] = useInView<HTMLDivElement>({ rootMargin: '100px' })

  const T = pendulumPeriod(length, g)
  const amp = pendulumLimits.amplitudeDeg
  const armRef = usePendulumMotion(T, playing && inView, amp)

  const armPx = length * PX_PER_M
  const bobY = PIVOT.y + armPx
  const activePreset = gravityPresets.find((p) => Math.abs(p.g - g) < 0.005)
  const rulerMarks = [0, 0.5, 1, 1.5, 2]

  return (
    <Cell meta={capabilities.experiment} className={className}>
      <div ref={viewRef} className="grid flex-1 gap-6 sm:grid-cols-[1.05fr_1fr] sm:gap-8 lg:grid-cols-1 2xl:grid-cols-[1.05fr_1fr]">
        {/* apparatus */}
        <figure className="flex flex-col gap-3">
          <svg viewBox={`0 0 ${VB_W} ${VB_H}`} className="w-full" role="img" aria-label={`Pendulum of length ${length.toFixed(2)} metres swinging with a period of ${T.toFixed(2)} seconds.`}>
            {/* support beam */}
            <line x1={PIVOT.x - 60} x2={PIVOT.x + 60} y1={PIVOT.y} y2={PIVOT.y} stroke="var(--color-stone)" strokeWidth={1} />
            {Array.from({ length: 13 }, (_, i) => (
              <line
                key={i}
                x1={PIVOT.x - 60 + i * 10}
                x2={PIVOT.x - 54 + i * 10}
                y1={PIVOT.y - 7}
                y2={PIVOT.y}
                stroke="var(--color-hairline)"
                strokeWidth={1}
              />
            ))}
            {/* length ruler */}
            <g>
              <line x1={30} x2={30} y1={PIVOT.y} y2={PIVOT.y + 2 * PX_PER_M} stroke="var(--color-hairline)" />
              {rulerMarks.map((m) => (
                <g key={m}>
                  <line x1={26} x2={34} y1={PIVOT.y + m * PX_PER_M} y2={PIVOT.y + m * PX_PER_M} stroke="var(--color-ash)" />
                  <text x={22} y={PIVOT.y + m * PX_PER_M + 3} textAnchor="end" className="fill-ash font-mono text-[8px]">
                    {m}
                  </text>
                </g>
              ))}
              <line x1={30} x2={30} y1={PIVOT.y} y2={bobY} stroke="var(--color-accent)" strokeWidth={1.25} />
              <text x={38} y={bobY + 3} className="fill-accent font-mono text-[8px]">
                L {length.toFixed(2)} m
              </text>
            </g>
            {/* amplitude guides */}
            {[-amp, amp].map((a) => (
              <line
                key={a}
                x1={PIVOT.x}
                y1={PIVOT.y}
                x2={PIVOT.x + Math.sin((a * Math.PI) / 180) * armPx}
                y2={PIVOT.y + Math.cos((a * Math.PI) / 180) * armPx}
                stroke="var(--color-hairline)"
                strokeDasharray="2 3"
              />
            ))}
            <line x1={PIVOT.x} x2={PIVOT.x} y1={PIVOT.y} y2={bobY + 14} stroke="var(--color-hairline)" strokeDasharray="1 3" />
            <path
              d={`M ${PIVOT.x + Math.sin((-amp * Math.PI) / 180) * (armPx + 10)} ${PIVOT.y + Math.cos((amp * Math.PI) / 180) * (armPx + 10)} A ${armPx + 10} ${armPx + 10} 0 0 0 ${PIVOT.x + Math.sin((amp * Math.PI) / 180) * (armPx + 10)} ${PIVOT.y + Math.cos((amp * Math.PI) / 180) * (armPx + 10)}`}
              fill="none"
              stroke="var(--color-ash)"
              strokeWidth={0.75}
            />
            <text x={PIVOT.x + 16} y={PIVOT.y + 30} className="fill-ash font-mono text-[8px]">
              θ₀ {amp}°
            </text>
            {/* the arm */}
            <g ref={armRef}>
              <line x1={PIVOT.x} y1={PIVOT.y} x2={PIVOT.x} y2={bobY} stroke="var(--color-porcelain)" strokeWidth={1} />
              <circle cx={PIVOT.x} cy={bobY} r={BOB_R} fill="var(--color-graphite)" stroke="var(--color-porcelain)" strokeWidth={1} />
              <circle cx={PIVOT.x - 2.5} cy={bobY - 2.5} r={2.2} fill="var(--color-porcelain)" opacity={0.35} />
            </g>
            <circle cx={PIVOT.x} cy={PIVOT.y} r={2.5} fill="var(--color-obsidian)" stroke="var(--color-accent)" />
          </svg>
          <figcaption className="annot text-ash">Animated at the computed period, in real time</figcaption>
        </figure>

        {/* controls + readout */}
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1 border-b border-hairline pb-4">
            <span className="annot">Period</span>
            <span className="font-mono text-[2rem] leading-none tabular-nums text-porcelain" aria-live="polite">
              {T.toFixed(2)}
              <span className="ml-1.5 text-base text-stone">s</span>
            </span>
            <span className="font-mono text-[0.72rem] text-stone">
              T = 2π√(L/g) = 2π√({length.toFixed(2)} / {g.toFixed(2)})
            </span>
          </div>

          <Slider
            label="Length L"
            value={length}
            min={pendulumLimits.length.min}
            max={pendulumLimits.length.max}
            step={0.01}
            unit="m"
            onChange={setLength}
          />

          <div className="flex flex-col gap-3">
            <div role="group" aria-label="Gravity presets" className="flex flex-wrap gap-1.5">
              {gravityPresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={activePreset?.id === p.id}
                  onClick={() => setG(p.g)}
                  className={cx(
                    'flex h-8 items-center gap-2 rounded-full border px-3 font-mono text-[0.66rem] uppercase tracking-[0.12em] transition-colors duration-300',
                    activePreset?.id === p.id
                      ? 'border-accent/60 bg-accent/10 text-porcelain'
                      : 'border-hairline text-stone hover:border-stone/50 hover:text-porcelain',
                  )}
                >
                  {p.label}
                  <span className="text-ash">{p.g}</span>
                </button>
              ))}
            </div>
            <Slider
              label="Gravity g"
              value={g}
              min={pendulumLimits.gravity.min}
              max={pendulumLimits.gravity.max}
              step={0.01}
              unit="m/s²"
              onChange={setG}
            />
          </div>

          <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="max-w-[34ch] text-[0.75rem] leading-relaxed text-ash">
              Small-angle approximation (θ₀ = {amp}°). Mass does not appear in T.
            </p>
            <button
              type="button"
              onClick={() => setPlaying((v) => !v)}
              aria-pressed={playing}
              className="annot transition-colors hover:text-porcelain"
            >
              {playing ? 'Pause' : 'Swing'}
            </button>
          </div>
        </div>
      </div>
    </Cell>
  )
}
