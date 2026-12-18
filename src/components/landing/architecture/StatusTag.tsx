import { cx } from '@/components/ui'
import { statusLabel, type ModuleStatus } from '@/data/architecture'

/** Hairline status tag: "prototype" carries a filled mark, "proposed" an open one. */
export function StatusTag({ status, className }: { status: ModuleStatus; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 font-mono text-[0.5625rem] uppercase tracking-[0.16em]',
        status === 'prototype' ? 'text-accent' : 'text-stone',
        className,
      )}
    >
      <span
        aria-hidden
        className={cx(
          'h-[5px] w-[5px] rounded-full border',
          status === 'prototype' ? 'border-accent bg-accent' : 'border-stone/70 bg-transparent',
        )}
      />
      {statusLabel[status]}
    </span>
  )
}
