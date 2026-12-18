import type { ReactNode } from 'react'
import { cx } from '@/components/ui'
import type { CapabilityMeta } from '@/data/capabilities'

/**
 * One catalogue cell of the capabilities bento. Cells sit on a 1px hairline
 * grid (the parent paints the lines via gap-px), so there are no floating cards.
 */
export function Cell({
  meta,
  className,
  aside,
  children,
}: {
  meta: CapabilityMeta
  className?: string
  /** right-aligned slot in the header (badges) */
  aside?: ReactNode
  children: ReactNode
}) {
  const headingId = `cap-${meta.id}-title`
  return (
    <article aria-labelledby={headingId} className={cx('relative flex min-w-0 flex-col bg-obsidian p-6 md:p-8', className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-3">
          <span className="font-mono text-micro tracking-[0.14em] text-accent">{meta.index}</span>
          <h3 id={headingId} className="font-serif text-[1.65rem] leading-[1.05] tracking-[-0.01em] text-porcelain md:text-[1.9rem]">
            {meta.title}
          </h3>
          <p className="max-w-[44ch] text-[0.95rem] leading-relaxed text-stone">{meta.sentence}</p>
        </div>
        {aside}
      </header>
      <div className="mt-7 flex min-h-0 flex-1 flex-col">{children}</div>
    </article>
  )
}
