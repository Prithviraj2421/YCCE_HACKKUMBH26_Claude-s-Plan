import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'
import { cx } from '@/components/ui'
import { EASE } from '@/components/motion'
import { demoScripts, pipelineSteps, type RouteResult } from '@/data/demoScripts'

type Status = 'pending' | 'active' | 'done'

function Token({ children, accent }: { children: ReactNode; accent?: boolean }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[0.625rem] tracking-[0.06em]',
        accent ? 'border-accent/40 text-porcelain' : 'border-hairline text-stone',
      )}
    >
      {children}
    </span>
  )
}

function StepDetail({ index, route }: { index: number; route: RouteResult }) {
  const s = demoScripts[route.topic]
  switch (index) {
    case 0:
      return (
        <div className="flex flex-wrap gap-1.5">
          <Token accent>topic: {s.topic}</Token>
          <Token>domain: {s.domain}</Token>
          <Token>level: {s.level}</Token>
          {route.matched.length > 0 && <Token>keys: {route.matched.join(' · ')}</Token>}
        </div>
      )
    case 1:
      return (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap gap-1.5">
            {s.sources.map((src) => (
              <Token key={src.title}>
                {src.title} · {src.ref}
              </Token>
            ))}
          </div>
          <span className="font-mono text-[0.5625rem] uppercase tracking-[0.14em] text-ash">sample sources · illustrative</span>
        </div>
      )
    case 2:
      return (
        <div className="flex flex-wrap gap-1.5">
          <Token accent>{s.component}</Token>
          {s.modes.map((m) => (
            <Token key={m}>{m}</Token>
          ))}
        </div>
      )
    case 3:
      return <span className="font-mono text-[0.6875rem] text-stone">WebGL scene assembled · lighting · camera</span>
    case 4:
      return <span className="font-mono text-[0.6875rem] text-stone">Tutor explanation composed for level: {s.level}</span>
    case 5:
      return <span className="font-mono text-[0.6875rem] text-stone">Hotspots and controls live — try selecting</span>
    default:
      return null
  }
}

/**
 * Vertical mono list of the six pipeline steps. `step` is the index of the
 * active step (6 = all done, -1 = idle).
 */
export function PipelineSteps({ step, route, reduced }: { step: number; route: RouteResult | null; reduced: boolean }) {
  return (
    <ol className="flex flex-col" aria-label="Pipeline steps">
      {pipelineSteps.map((p, i) => {
        const status: Status = step > i ? 'done' : step === i ? 'active' : 'pending'
        return (
          <li key={p.id} className="border-t border-hairline py-3.5 last:border-b" aria-current={status === 'active' ? 'step' : undefined}>
            <div className="flex items-baseline gap-3">
              <span className={cx('font-mono text-[0.6875rem] tabular-nums', status === 'pending' ? 'text-ash' : 'text-accent')}>
                {String(i + 1).padStart(2, '0')}
              </span>
              <span
                className={cx(
                  'flex-1 text-[0.875rem] tracking-[-0.005em] transition-colors duration-500',
                  status === 'pending' ? 'text-ash' : 'text-porcelain',
                )}
              >
                {p.label}
              </span>
              <span
                className={cx(
                  'font-mono text-[0.5625rem] uppercase tracking-[0.16em]',
                  status === 'done' ? 'text-stone' : status === 'active' ? 'text-accent' : 'text-ash',
                )}
              >
                {status}
              </span>
            </div>
            {/* hairline progress */}
            <div className="relative mt-2.5 ml-8 h-px overflow-hidden bg-hairline">
              {status === 'done' && <div className="absolute inset-0 bg-stone/60" />}
              {status === 'active' && (
                <motion.div
                  key={`${route?.topic}-${i}`}
                  className="absolute inset-0 origin-left bg-accent"
                  initial={{ scaleX: reduced ? 1 : 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: reduced ? 0 : p.ms / 1000, ease: 'linear' }}
                />
              )}
            </div>
            <AnimatePresence initial={false}>
              {route && status !== 'pending' && (
                <motion.div
                  className="ml-8 overflow-hidden"
                  initial={reduced ? false : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.5, ease: EASE }}
                >
                  <div className="pt-2.5">
                    <StepDetail index={i} route={route} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </li>
        )
      })}
    </ol>
  )
}
