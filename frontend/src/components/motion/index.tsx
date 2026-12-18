import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react'
import type { ReactNode } from 'react'

/**
 * Motion language
 * - ease: cubic-bezier(0.16, 1, 0.3, 1)  ("cinema") — long, decelerating
 * - durations: 0.9–1.4s for reveals, 0.3–0.5s for UI feedback
 * - stagger: 0.06–0.1s. Never bounce. Text rises from a mask, it never floats.
 */
export const EASE = [0.16, 1, 0.3, 1] as const

/** Fade + slight rise when scrolled into view (once). */
export function Reveal({
  children,
  delay = 0,
  y = 24,
  className,
  as = 'div',
  ...rest
}: { children: ReactNode; delay?: number; y?: number; className?: string; as?: 'div' | 'section' | 'li' } & Omit<
  HTMLMotionProps<'div'>,
  'children'
>) {
  const reduce = useReducedMotion()
  const M = motion[as] as typeof motion.div
  return (
    <M
      className={className}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -12% 0px' }}
      transition={{ duration: reduce ? 0.3 : 1.1, ease: EASE, delay }}
      {...rest}
    >
      {children}
    </M>
  )
}

/**
 * Masked line reveal for headlines. Each line slides up from behind a mask.
 * `lines` lets you compose intentional line breaks.
 * Set `animateOnMount` for above-the-fold (hero) usage.
 */
export function MaskedLines({
  lines,
  className,
  lineClassName,
  delay = 0,
  stagger = 0.09,
  animateOnMount = false,
}: {
  lines: ReactNode[]
  className?: string
  lineClassName?: string
  delay?: number
  stagger?: number
  animateOnMount?: boolean
}) {
  const reduce = useReducedMotion()
  const trigger = animateOnMount
    ? { animate: { y: '0%', opacity: 1 } }
    : { whileInView: { y: '0%', opacity: 1 }, viewport: { once: true, margin: '0px 0px -10% 0px' } }
  return (
    <span className={className}>
      {lines.map((l, i) => (
        <span key={i} className="block overflow-hidden pb-[0.08em]">
          <motion.span
            className={'block ' + (lineClassName ?? '')}
            initial={reduce ? { opacity: 0, y: '0%' } : { y: '105%', opacity: 0 }}
            {...trigger}
            transition={{ duration: reduce ? 0.4 : 1.3, ease: EASE, delay: delay + i * stagger }}
          >
            {l}
          </motion.span>
        </span>
      ))}
    </span>
  )
}

/** Animated hairline that draws from left to right on view. */
export function DrawLine({ className, delay = 0 }: { className?: string; delay?: number }) {
  return (
    <motion.div
      className={'h-px origin-left bg-hairline ' + (className ?? '')}
      initial={{ scaleX: 0 }}
      whileInView={{ scaleX: 1 }}
      viewport={{ once: true }}
      transition={{ duration: 1.6, ease: EASE, delay }}
    />
  )
}
