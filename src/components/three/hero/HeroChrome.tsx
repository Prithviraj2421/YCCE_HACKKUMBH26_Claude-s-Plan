import { useRef } from 'react'
import { motion, useMotionValueEvent, useTransform, type MotionValue } from 'motion/react'
import { EASE } from '@/components/motion'

const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶' }
const magnification = (p: number) => {
  const n = Math.min(6, Math.max(0, Math.round(p * 6)))
  return n === 0 ? '×1' : `×10${SUP[String(n)]}`
}

/**
 * Right-edge depth ruler (desktop): ticks, a marker that travels with scroll
 * progress and a magnification readout written straight to the DOM.
 */
export function DepthRuler({ progress }: { progress: MotionValue<number> }) {
  const top = useTransform(progress, [0, 1], ['0%', '100%'])
  const readout = useRef<HTMLSpanElement>(null)
  useMotionValueEvent(progress, 'change', (v) => {
    if (readout.current) {
      const s = magnification(v)
      if (readout.current.textContent !== s) readout.current.textContent = s
    }
  })
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute right-6 top-1/2 hidden h-[34vh] -translate-y-1/2 md:block lg:right-10"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 1.6, delay: 1.4, ease: EASE }}
    >
      <div className="relative h-full w-3">
        <div
          className="absolute inset-y-0 right-0 w-[6px]"
          style={{ backgroundImage: 'repeating-linear-gradient(180deg, var(--color-hairline) 0 1px, transparent 1px 10px)' }}
        />
        <div className="absolute inset-y-0 right-0 w-px bg-hairline" />
        <motion.div className="absolute right-0 h-px w-3 bg-accent" style={{ top }} />
      </div>
      <div className="annot absolute -bottom-10 right-0 flex flex-col items-end gap-1 text-[0.625rem]">
        <span>Scale</span>
        <span ref={readout} className="text-porcelain tabular-nums">
          ×1
        </span>
      </div>
    </motion.div>
  )
}

/** Thin vertical line with a slowly travelling tick + mono "Scroll". */
export function ScrollIndicator({ reduced }: { reduced: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3" aria-hidden>
      <span className="annot text-[0.625rem]">Scroll</span>
      <span className="relative block h-12 w-px overflow-hidden bg-hairline">
        <motion.span
          className="absolute left-0 top-0 block h-3 w-px bg-porcelain/80"
          initial={{ y: '-100%' }}
          animate={reduced ? { y: '150%' } : { y: ['-100%', '400%'] }}
          transition={reduced ? { duration: 0 } : { duration: 2.6, ease: EASE, repeat: Infinity, repeatDelay: 0.6 }}
        />
      </span>
    </div>
  )
}

/** A short measurement scale bar used under the hand-off line. */
export function ScaleBar() {
  return (
    <span aria-hidden className="relative block h-2 w-40">
      <span className="absolute inset-x-0 bottom-0 h-px bg-porcelain/40" />
      {Array.from({ length: 11 }, (_, i) => (
        <span
          key={i}
          className="absolute bottom-0 w-px bg-porcelain/40"
          style={{ left: `${i * 10}%`, height: i % 5 === 0 ? 8 : 4 }}
        />
      ))}
    </span>
  )
}
