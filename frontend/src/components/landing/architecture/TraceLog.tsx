import { AnimatePresence, motion } from 'motion/react'
import { cx, DemoBadge } from '@/components/ui'
import { EASE } from '@/components/motion'
import { archCopy, moduleById } from '@/data/architecture'
import type { RoutePlayer } from './useRoutePlayer'

/** Split `fn(args)` so the function name reads brighter than its arguments. */
function Call({ text }: { text: string }) {
  const i = text.indexOf('(')
  if (i < 0) return <span className="text-porcelain">{text}</span>
  return (
    <>
      <span className="text-porcelain">{text.slice(0, i)}</span>
      <span className="text-stone">{text.slice(i)}</span>
    </>
  )
}

/** Mono call trace for the active request — scripted, clearly labelled. */
export function TraceLog({ player, onReplay }: { player: RoutePlayer; onReplay: () => void }) {
  const { request, step, runId, done } = player
  const lines = request ? request.route.slice(0, Math.max(0, Math.min(step + 1, request.route.length))) : []

  return (
    <div className="flex h-full flex-col border-t border-hairline pt-5 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="annot">Call trace</span>
        <DemoBadge>{archCopy.traceBadge}</DemoBadge>
      </div>

      <p className="mt-5 min-h-[2.6em] font-mono text-[0.75rem] leading-relaxed text-stone">
        <span className="text-ash">user › </span>
        {request ? <span className="text-porcelain">“{request.label}”</span> : <span>select a request above</span>}
      </p>

      <ol className="mt-4 flex min-h-[15rem] flex-col gap-3.5 font-mono text-[0.75rem] leading-snug" aria-live="polite">
        <AnimatePresence initial={false}>
          {lines.map((s, i) => {
            const m = moduleById[s.module]
            const isCurrent = i === step
            return (
              <motion.li
                key={`${runId}-${i}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, ease: EASE }}
                className="grid grid-cols-[1.6rem_1fr] gap-x-2"
              >
                <span className={cx('tabular-nums', isCurrent ? 'text-accent' : 'text-ash')}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="min-w-0">
                  <span className="block break-words">
                    <Call text={s.call} />
                  </span>
                  <span className="mt-1 block text-[0.625rem] uppercase tracking-[0.14em] text-ash">
                    {m.code} · {m.name}
                    {m.status === 'proposed' ? ' · proposed' : ' · prototype'}
                  </span>
                </span>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ol>

      <div className="mt-6 flex items-center justify-between gap-4 border-t border-hairline pt-4">
        <span className="font-mono text-[0.6875rem] text-ash">
          {done ? '// answer composed in the scene' : request ? '// routing…' : '// idle'}
        </span>
        {request && (
          <button
            type="button"
            onClick={onReplay}
            className="annot rounded-sm text-stone transition-colors duration-300 hover:text-porcelain"
          >
            Replay
          </button>
        )}
      </div>
    </div>
  )
}
