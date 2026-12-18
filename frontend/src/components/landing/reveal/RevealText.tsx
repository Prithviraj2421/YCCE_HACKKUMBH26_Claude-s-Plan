import { motion, useMotionTemplate, useTransform, type MotionValue } from 'motion/react'
import { EASE } from '@/components/motion'
import { cx } from '@/components/ui'
import { heartParts, type HeartPart } from '@/data/heart'
import { revealCallouts, revealHeadlines, selectableParts, textbookLines, timeline, type Callout } from './content'

/* ---------------------------------------------------------------- Headlines */
/**
 * Three stacked headlines crossfading by phase. The <h2> carries the final
 * statement for assistive tech; the visual stack is aria-hidden.
 */
export function RevealHeadlines({ phase, className }: { phase: number; className?: string }) {
  const last = revealHeadlines[revealHeadlines.length - 1]
  return (
    <h2 className={cx('font-serif text-headline text-porcelain', className)}>
      <span className="sr-only">
        {last.text} {last.em}
      </span>
      <span aria-hidden className="grid">
        {revealHeadlines.map((h, i) => (
          <motion.span
            key={h.key}
            className="block max-w-[14ch] [grid-area:1/1] [&_em]:italic [&_em]:text-accent"
            initial={false}
            animate={{ opacity: phase === i ? 1 : 0, y: phase === i ? 0 : phase > i ? -14 : 14 }}
            transition={{ duration: 0.9, ease: EASE }}
          >
            {h.text}
            {h.em && (
              <>
                {' '}
                <em>{h.em}</em>
              </>
            )}
          </motion.span>
        ))}
      </span>
    </h2>
  )
}

/* ---------------------------------------------------------- Textbook lines */
function DissolvingLine({ text, index, progress }: { text: string; index: number; progress: MotionValue<number> }) {
  const a = timeline.textDissolveStart + index * timeline.textDissolveStep
  const b = a + timeline.textDissolveSpan
  const opacity = useTransform(progress, [a, b], [1, 0])
  const blur = useTransform(progress, [a, b], [0, 7])
  const y = useTransform(progress, [a, b], [0, -6])
  const filter = useMotionTemplate`blur(${blur}px)`
  return (
    <motion.span className="block" style={{ opacity, filter, y }}>
      {text}
    </motion.span>
  )
}

const paragraphClass =
  'font-serif text-[1.02rem] leading-[1.45] text-stone/75 [hyphens:auto] md:text-[1.08rem]'

/** Scroll-scrubbed textbook paragraph: each line dissolves on its own. */
export function TextbookParagraph({ progress, className }: { progress: MotionValue<number>; className?: string }) {
  return (
    <p className={cx(paragraphClass, className)}>
      {textbookLines.map((l, i) => (
        <DissolvingLine key={i} text={l} index={i} progress={progress} />
      ))}
    </p>
  )
}

/** Static version (reduced motion). */
export function StaticParagraph({ className }: { className?: string }) {
  return <p className={cx(paragraphClass, className)}>{textbookLines.join(' ')}</p>
}

/* ----------------------------------------------------------------- Callouts */
function CalloutItem({ c }: { c: Callout }) {
  return (
    <>
      <span className="flex items-center gap-3">
        <span className="font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-accent">{c.code}</span>
        <span className="h-px w-6 bg-hairline" aria-hidden />
        <span className="font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-porcelain">{c.title}</span>
      </span>
      <span className="mt-1.5 block max-w-[38ch] text-[0.9rem] leading-relaxed text-stone">{c.body}</span>
    </>
  )
}

function ScrubCallout({ c, index, progress }: { c: Callout; index: number; progress: MotionValue<number> }) {
  const a = timeline.calloutStart + index * timeline.calloutStep
  const b = a + timeline.calloutSpan
  const opacity = useTransform(progress, [a, b], [0, 1])
  const y = useTransform(progress, [a, b], [10, 0])
  const clip = useTransform(progress, [a, b], [100, 0])
  const clipPath = useMotionTemplate`inset(0 ${clip}% 0 0)`
  return (
    <motion.li className="relative border-l border-hairline pl-4" style={{ opacity, y }}>
      <motion.span aria-hidden className="absolute -left-px top-0 h-full w-px bg-accent/70" style={{ clipPath }} />
      <CalloutItem c={c} />
    </motion.li>
  )
}

/** Mono annotation callouts that replace the paragraph as the specimen opens. */
export function ScrubCallouts({ progress, className }: { progress: MotionValue<number>; className?: string }) {
  return (
    <ul className={cx('flex flex-col gap-5', className)} aria-label="Specimen annotations">
      {revealCallouts.map((c, i) => (
        <ScrubCallout key={c.code} c={c} index={i} progress={progress} />
      ))}
    </ul>
  )
}

export function StaticCallouts({ className }: { className?: string }) {
  return (
    <ul className={cx('flex flex-col gap-5', className)} aria-label="Specimen annotations">
      {revealCallouts.map((c) => (
        <li key={c.code} className="border-l border-accent/50 pl-4">
          <CalloutItem c={c} />
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------------------------------------- Part picker */
/** Keyboard-accessible equivalent of clicking a part in 3D, plus its caption. */
export function PartPicker({
  selected,
  onSelect,
  onHover,
  className,
}: {
  selected: HeartPart | null
  onSelect: (p: HeartPart) => void
  onHover?: (p: HeartPart | null) => void
  className?: string
}) {
  const info = selected ? heartParts[selected] : null
  return (
    <div className={cx('flex flex-col gap-3', className)}>
      <div role="group" aria-label="Select a part of the heart" className="flex flex-wrap gap-1.5">
        {selectableParts.map((p) => {
          const active = selected === p
          return (
            <button
              key={p}
              type="button"
              aria-pressed={active}
              title={heartParts[p].label}
              onClick={() => onSelect(p)}
              onPointerEnter={() => onHover?.(p)}
              onPointerLeave={() => onHover?.(null)}
              onFocus={() => onHover?.(p)}
              onBlur={() => onHover?.(null)}
              className={cx(
                'h-7 rounded-full border px-2.5 font-mono text-[0.625rem] uppercase tracking-[0.14em] transition-colors duration-300',
                active
                  ? 'border-accent/60 bg-accent/10 text-porcelain'
                  : 'border-hairline text-stone hover:border-stone/50 hover:text-porcelain',
              )}
            >
              <span aria-hidden>{heartParts[p].code}</span>
              <span className="sr-only">{heartParts[p].label}</span>
            </button>
          )
        })}
      </div>
      <p aria-live="polite" className="min-h-[2.8em] max-w-[52ch] text-[0.875rem] leading-snug text-stone">
        {info ? (
          <>
            <span className="font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-accent">{info.code}</span>
            <span className="mx-2 text-porcelain">{info.label}</span>
            <span className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-ash">{info.blood}</span>
            <span className="mt-1 block">{info.summary}</span>
          </>
        ) : (
          <span className="text-ash">No part selected.</span>
        )}
      </p>
    </div>
  )
}
