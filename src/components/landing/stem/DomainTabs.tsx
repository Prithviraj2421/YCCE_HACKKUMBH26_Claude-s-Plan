import { useRef, type KeyboardEvent } from 'react'
import { motion } from 'motion/react'
import { EASE } from '@/components/motion'
import { cx } from '@/components/ui'
import type { StemDomain, StemDomainId } from '@/data/stem'

export const tabId = (id: StemDomainId) => `stem-tab-${id}`
export const PANEL_ID = 'stem-panel'

/**
 * Editorial index of the four domains, implemented as a WAI-ARIA tablist
 * (roving tabindex, arrow / Home / End keys, automatic activation).
 */
export function DomainTabs({
  domains,
  active,
  onChange,
  reduced,
}: {
  domains: StemDomain[]
  active: StemDomainId
  onChange: (id: StemDomainId) => void
  reduced: boolean
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = domains.findIndex((d) => d.id === active)
    let next = -1
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % domains.length
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + domains.length) % domains.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = domains.length - 1
    if (next < 0) return
    e.preventDefault()
    onChange(domains[next].id)
    refs.current[next]?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label="STEM disciplines"
      aria-orientation="horizontal"
      onKeyDown={onKeyDown}
      className="grid grid-cols-2 border-y border-hairline md:grid-cols-4"
    >
      {domains.map((d, i) => {
        const selected = d.id === active
        return (
          <button
            key={d.id}
            ref={(el) => {
              refs.current[i] = el
            }}
            id={tabId(d.id)}
            role="tab"
            type="button"
            aria-selected={selected}
            aria-controls={PANEL_ID}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(d.id)}
            className={cx(
              'group relative flex flex-col items-start gap-3 py-6 pr-4 text-left transition-colors duration-500 md:py-8 md:pr-8',
              i % 2 === 1 && 'pl-4 md:pl-0',
              i > 0 && 'md:border-l md:border-hairline md:pl-8',
              i % 2 === 1 && 'border-l border-hairline',
              i >= 2 && 'border-t border-hairline md:border-t-0',
            )}
          >
            <span className="annot flex items-center gap-3">
              <span className={selected ? 'text-accent' : 'text-ash'}>{d.index}</span>
              <span className="hidden h-px w-5 bg-hairline sm:block" />
            </span>
            <span className="flex items-baseline gap-3">
              <span
                className={cx(
                  'font-serif text-[3.25rem] leading-[0.9] transition-colors duration-500 md:text-[4.5rem]',
                  selected ? 'text-porcelain' : 'text-ash group-hover:text-stone',
                )}
              >
                {d.letter}
              </span>
              <span
                className={cx(
                  'font-mono text-[0.75rem] uppercase tracking-[0.14em] transition-colors duration-500',
                  selected ? 'text-porcelain' : 'text-stone group-hover:text-porcelain',
                )}
              >
                <span aria-hidden className="mr-2 text-ash">
                  —
                </span>
                {d.name}
              </span>
            </span>
            <span
              className={cx(
                'hidden max-w-[30ch] text-[0.9rem] leading-snug transition-colors duration-500 sm:block',
                selected ? 'text-stone' : 'text-ash',
              )}
            >
              {d.line}
            </span>
            {selected && (
              <motion.span
                layoutId="stem-tab-underline"
                aria-hidden
                className="absolute inset-x-0 -bottom-px h-px bg-accent"
                transition={{ duration: reduced ? 0 : 0.9, ease: EASE }}
              />
            )}
          </button>
        )
      })}
    </div>
  )
}
