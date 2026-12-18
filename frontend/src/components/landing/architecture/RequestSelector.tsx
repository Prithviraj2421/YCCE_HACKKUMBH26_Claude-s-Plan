import { motion } from 'motion/react'
import { cx } from '@/components/ui'
import { archRequests } from '@/data/architecture'
import { STEP_MS, type RoutePlayer } from './useRoutePlayer'

/**
 * Three example requests as editorial tabs: a top rule that fills in
 * champagne as the route progresses (CSS transition, not per-frame state).
 */
export function RequestSelector({ player, reduced }: { player: RoutePlayer; reduced: boolean }) {
  const { request, step } = player
  return (
    <div role="group" aria-label="Example requests" className="grid grid-cols-1 md:grid-cols-3 md:gap-8">
      {archRequests.map((r, i) => {
        const active = request?.id === r.id
        const progress = active ? Math.min(1, Math.max(0, (step + 1) / r.route.length)) : 0
        return (
          <button
            key={r.id}
            type="button"
            aria-pressed={active}
            onClick={() => player.play(r.id)}
            className={cx(
              'group relative flex flex-col items-start gap-3 py-5 text-left transition-colors duration-500',
              active ? 'text-porcelain' : 'text-stone hover:text-porcelain',
            )}
          >
            <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-hairline" />
            <motion.span
              aria-hidden
              className="absolute left-0 top-0 h-px w-full origin-left bg-accent"
              initial={false}
              animate={{ scaleX: progress }}
              transition={{ duration: reduced ? 0 : STEP_MS / 1000, ease: 'linear' }}
            />
            <span className="annot flex items-center gap-3">
              <span className={active ? 'text-accent' : 'text-ash'}>R.{String(i + 1).padStart(2, '0')}</span>
              <span>{r.subject}</span>
            </span>
            <span className="font-serif text-[1.55rem] leading-[1.1] tracking-[-0.01em]">
              “{r.label}”
            </span>
          </button>
        )
      })}
    </div>
  )
}
