import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { DemoBadge, cx } from '@/components/ui'
import { EASE } from '@/components/motion'
import { circulationTour, heartParts, type HeartPart } from '@/data/heart'
import { capabilities } from '@/data/capabilities'
import { useInView, usePrefersReducedMotion } from '@/hooks'
import { Cell } from './Cell'

const STEP_MS = 2800

/* ----------------------------------------------------- schematic geometry */
type Chamber = { part: HeartPart; x: number; y: number; w: number; h: number }
const CHAMBERS: Chamber[] = [
  // anatomical convention: the heart's right side sits on the viewer's left
  { part: 'rightAtrium', x: 104, y: 92, w: 72, h: 44 },
  { part: 'leftAtrium', x: 184, y: 92, w: 72, h: 44 },
  { part: 'rightVentricle', x: 104, y: 142, w: 72, h: 52 },
  { part: 'leftVentricle', x: 184, y: 142, w: 72, h: 52 },
]
type Vessel = { part: HeartPart | null; d: string; blood: 'oxygenated' | 'deoxygenated' }
const VESSELS: Vessel[] = [
  { part: 'pulmonaryArtery', d: 'M104 172 H70 V30 H120', blood: 'deoxygenated' },
  { part: 'venaCava', d: 'M120 236 H42 V114 H104', blood: 'deoxygenated' },
  { part: null, d: 'M240 30 H290 V114 H256', blood: 'oxygenated' },
  { part: 'aorta', d: 'M256 172 H318 V236 H240', blood: 'oxygenated' },
]
const BLOOD = { oxygenated: 'var(--color-sci-blood)', deoxygenated: 'var(--color-sci-vein)' }

function Schematic({ active, reduced }: { active: HeartPart | null; reduced: boolean }) {
  const dim = (p: HeartPart | null) => active !== null && p !== active
  return (
    <svg viewBox="0 0 360 262" className="w-full" role="img" aria-label={`Circulation schematic${active ? `, highlighting the ${heartParts[active].label.toLowerCase()}` : ''}.`}>
      <defs>
        <marker id="cap-dir-arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0 L8 4 L0 8" fill="none" stroke="var(--color-stone)" strokeWidth="1" />
        </marker>
      </defs>

      {/* organs */}
      {[
        { y: 12, label: 'Lungs · gas exchange' },
        { y: 218, label: 'Body · systemic tissues' },
      ].map((o) => (
        <g key={o.label}>
          <rect x={120} y={o.y} width={120} height={36} rx={18} fill="none" stroke="var(--color-hairline)" />
          <text x={180} y={o.y + 21} textAnchor="middle" className="fill-stone font-mono text-[7.5px] uppercase tracking-[0.12em]">
            {o.label}
          </text>
        </g>
      ))}

      {/* vessels: an obsidian underlay gives the crossing a clean bridge */}
      {VESSELS.map((v) => {
        const on = v.part !== null && v.part === active
        return (
          <g key={v.d} style={{ opacity: dim(v.part) ? 0.28 : 1, transition: 'opacity 0.6s var(--ease-cinema)' }}>
            <path d={v.d} fill="none" stroke="var(--color-obsidian)" strokeWidth={7} />
            <path d={v.d} fill="none" stroke={BLOOD[v.blood]} strokeOpacity={0.7} strokeWidth={on ? 2.25 : 1.25} markerEnd="url(#cap-dir-arrow)" />
            {on && !reduced && (
              <motion.path
                d={v.d}
                fill="none"
                stroke="var(--color-accent)"
                strokeWidth={1.5}
                strokeDasharray="3 9"
                initial={{ strokeDashoffset: 0 }}
                animate={{ strokeDashoffset: -48 }}
                transition={{ duration: 1.6, ease: 'linear', repeat: Infinity }}
              />
            )}
          </g>
        )
      })}
      <text x={296} y={74} className="fill-ash font-mono text-[7px]">
        PV
      </text>

      {/* chambers */}
      {CHAMBERS.map((c) => {
        const info = heartParts[c.part]
        const on = c.part === active
        return (
          <g key={c.part} style={{ opacity: dim(c.part) ? 0.3 : 1, transition: 'opacity 0.6s var(--ease-cinema)' }}>
            <rect
              x={c.x}
              y={c.y}
              width={c.w}
              height={c.h}
              rx={10}
              fill={BLOOD[info.blood]}
              fillOpacity={on ? 0.32 : 0.12}
              stroke={on ? 'var(--color-accent)' : 'var(--color-hairline)'}
              strokeWidth={on ? 1.5 : 1}
              style={{ transition: 'fill-opacity 0.6s, stroke 0.6s' }}
            />
            <text x={c.x + c.w / 2} y={c.y + c.h / 2 + 3} textAnchor="middle" className={cx('font-mono text-[9px]', on ? 'fill-porcelain' : 'fill-stone')}>
              {info.code}
            </text>
          </g>
        )
      })}
      {/* valves + septum */}
      <line x1={180} x2={180} y1={88} y2={198} stroke="var(--color-stone)" strokeOpacity={0.5} />
      {[
        [118, 162],
        [198, 242],
      ].map(([a, b]) => (
        <line key={a} x1={a} x2={b} y1={139} y2={139} stroke="var(--color-stone)" strokeDasharray="4 3" strokeOpacity={0.6} />
      ))}
      <text x={12} y={252} className="fill-ash font-mono text-[7px]">
        R ← viewer’s left
      </text>
    </svg>
  )
}

export function DirectorCell({ className }: { className?: string }) {
  const reduced = usePrefersReducedMotion()
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [started, setStarted] = useState(false)
  const [ref, inView] = useInView<HTMLDivElement>({ rootMargin: '0px' })

  useEffect(() => {
    if (!playing || !inView) return
    const id = window.setTimeout(() => {
      if (step >= circulationTour.length - 1) setPlaying(false)
      else setStep((s) => s + 1)
    }, STEP_MS)
    return () => window.clearTimeout(id)
  }, [playing, inView, step])

  const current = circulationTour[step]
  const active = started ? current.part : null

  const last = circulationTour.length - 1
  const play = () => {
    if (playing) return setPlaying(false)
    if (!started || step >= last) setStep(0)
    setStarted(true)
    setPlaying(true)
  }
  const go = (d: number) => {
    setPlaying(false)
    if (!started) {
      setStarted(true)
      setStep(0)
      return
    }
    setStep((s) => Math.min(last, Math.max(0, s + d)))
  }

  return (
    <Cell meta={capabilities.director} className={className} aside={<DemoBadge>Proposed · Director Mode preview</DemoBadge>}>
      <div ref={ref} className="grid flex-1 gap-6 md:grid-cols-[1.15fr_1fr] md:gap-8 lg:grid-cols-1">
        <Schematic active={active} reduced={reduced} />

        <div className="flex flex-col gap-5">
          <div className="flex items-baseline justify-between border-b border-hairline pb-3">
            <span className="annot">Director · circulation</span>
            <span className="font-mono text-xs tabular-nums text-porcelain">
              {started ? step + 1 : '–'}
              <span className="text-stone">/{circulationTour.length}</span>
            </span>
          </div>

          {/* step progress ticks */}
          <ol className="flex gap-1" aria-label="Tour steps">
            {circulationTour.map((s, i) => (
              <li key={s.part} className="flex-1">
                <button
                  type="button"
                  onClick={() => {
                    setStarted(true)
                    setPlaying(false)
                    setStep(i)
                  }}
                  aria-label={`Step ${i + 1}: ${heartParts[s.part].label}`}
                  aria-current={started && i === step ? 'step' : undefined}
                  className="group block w-full py-2"
                >
                  <span
                    className={cx(
                      'block h-px w-full transition-colors duration-500',
                      started && i <= step ? 'bg-accent' : 'bg-hairline group-hover:bg-stone',
                    )}
                  />
                </button>
              </li>
            ))}
          </ol>

          <div className="min-h-[5.5rem]" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={started ? step : 'idle'}
                initial={{ opacity: 0, y: reduced ? 0 : 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reduced ? 0 : -8 }}
                transition={{ duration: reduced ? 0.15 : 0.6, ease: EASE }}
                className="flex flex-col gap-2"
              >
                {started ? (
                  <>
                    <span className="annot text-accent">
                      {heartParts[current.part].code} · {heartParts[current.part].label}
                    </span>
                    <p className="font-serif text-[1.35rem] leading-snug text-porcelain">{current.caption}</p>
                  </>
                ) : (
                  <p className="font-serif text-[1.35rem] leading-snug text-stone">
                    Press play for a seven-step walk through the double circulation.
                  </p>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="mt-auto flex items-center gap-2">
            <button
              type="button"
              onClick={play}
              className="flex h-10 items-center gap-2.5 rounded-full bg-porcelain pl-4 pr-5 text-[0.85rem] font-medium text-obsidian transition-colors hover:bg-[#2b2e31]"
            >
              <span aria-hidden className="font-mono text-[0.7rem]">
                {playing ? '❙❙' : '▶'}
              </span>
              {playing ? 'Pause' : started && step < circulationTour.length - 1 ? 'Resume' : started ? 'Replay' : 'Play tour'}
            </button>
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={!started || step === 0}
              className="h-10 rounded-full border border-hairline px-4 text-[0.82rem] text-stone transition-colors hover:text-porcelain disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={started && step === circulationTour.length - 1}
              className="h-10 rounded-full border border-hairline px-4 text-[0.82rem] text-stone transition-colors hover:text-porcelain disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </Cell>
  )
}
