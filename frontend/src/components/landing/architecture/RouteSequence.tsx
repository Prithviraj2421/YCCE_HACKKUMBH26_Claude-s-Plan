import { cx, DemoBadge } from '@/components/ui'
import { archCopy, archModules, moduleById, tutor } from '@/data/architecture'
import type { RoutePlayer } from './useRoutePlayer'
import { StatusTag } from './StatusTag'

/**
 * Mobile: the diagram collapses to a vertical sequence — the active route
 * as a numbered rail (doubling as the call trace), then every module with
 * its description so nothing depends on hover.
 */
export function RouteSequence({ player }: { player: RoutePlayer }) {
  const { request, step } = player
  return (
    <div className="flex flex-col gap-10">
      <div>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <span className="annot">Route</span>
          <DemoBadge>{archCopy.traceBadge}</DemoBadge>
        </div>
        <div className="rounded-full border border-stone/40 px-5 py-3 text-center">
          <span className="font-serif text-[1.3rem] text-porcelain">
            AI <em className="text-accent">Tutor</em>
          </span>
          <span className="ml-3 font-mono text-[0.5625rem] uppercase tracking-[0.16em] text-stone">orchestrator</span>
        </div>
        <ol className="relative ml-4 mt-0 border-l border-hairline pl-6" aria-live="polite">
          {(request?.route ?? []).map((s, i) => {
            const m = moduleById[s.module]
            const reached = i <= step
            const current = i === step
            return (
              <li key={`${request?.id}-${i}`} className="relative py-4">
                <span
                  aria-hidden
                  className={cx(
                    'absolute -left-[29px] top-[1.35rem] h-[7px] w-[7px] rounded-full border bg-obsidian transition-colors duration-500',
                    current ? 'border-accent bg-accent' : reached ? 'border-accent' : 'border-ash',
                  )}
                />
                <div className={cx('transition-opacity duration-500', reached ? 'opacity-100' : 'opacity-40')}>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[0.625rem] tabular-nums text-accent/80">{String(i + 1).padStart(2, '0')}</span>
                    <span className="font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-porcelain">
                      {m.id === 'tutor' ? 'AI Tutor' : m.name}
                    </span>
                  </div>
                  <code className="mt-1.5 block break-words font-mono text-[0.6875rem] leading-snug text-stone">{s.call}</code>
                </div>
              </li>
            )
          })}
          {!request && <li className="py-4 font-mono text-[0.6875rem] text-ash">// select a request above</li>}
        </ol>
      </div>

      <div>
        <span className="annot">Modules</span>
        <ul className="mt-4 divide-y divide-hairline border-y border-hairline">
          {[tutor, ...archModules].map((m) => (
            <li key={m.id} className="flex flex-col gap-1.5 py-4">
              <span className="flex items-center justify-between gap-3">
                <span className="font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-porcelain">
                  <span className="mr-2 text-accent/80">{m.code}</span>
                  {m.name}
                </span>
                <StatusTag status={m.status} />
              </span>
              <span className="text-[0.875rem] leading-relaxed text-stone">{m.description}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
