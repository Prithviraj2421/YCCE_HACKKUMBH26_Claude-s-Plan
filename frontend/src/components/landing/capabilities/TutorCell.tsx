import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { DemoBadge, cx } from '@/components/ui'
import { EASE } from '@/components/motion'
import { heartParts, type HeartPart } from '@/data/heart'
import { capabilities } from '@/data/capabilities'
import { useInView, usePrefersReducedMotion } from '@/hooks'
import { Cell } from './Cell'

/**
 * Character reveal for the scripted answer. Restarts when `text` changes,
 * waits until `active`, and is instant under reduced motion.
 */
function useTypewriter(text: string, active: boolean, instant: boolean) {
  const [count, setCount] = useState(instant ? text.length : 0)
  const textRef = useRef(text)

  useEffect(() => {
    textRef.current = text
    if (instant) {
      setCount(text.length)
      return
    }
    setCount(0)
    if (!active) return
    let n = 0
    let timer = 0
    const start = window.setTimeout(function tick() {
      n = Math.min(text.length, n + 2)
      setCount(n)
      if (n < text.length) timer = window.setTimeout(tick, 22)
    }, 380)
    return () => {
      window.clearTimeout(start)
      window.clearTimeout(timer)
    }
  }, [text, active, instant])

  const skip = () => setCount(textRef.current.length)
  return { shown: text.slice(0, count), done: count >= text.length, skip }
}

export function TutorCell({ selected, className }: { selected: HeartPart; className?: string }) {
  const reduced = usePrefersReducedMotion()
  const [ref, inView] = useInView<HTMLDivElement>({ once: true, rootMargin: '0px 0px -15% 0px' })
  const info = heartParts[selected]
  const { shown, done, skip } = useTypewriter(info.answer, inView, reduced)

  return (
    <Cell meta={capabilities.tutor} className={className}>
      <div ref={ref} className="flex flex-1 flex-col gap-5">
        {/* context binding */}
        <div className="flex flex-wrap items-center gap-3">
          <span className="annot">Context</span>
          <span aria-hidden className="h-px w-6 bg-hairline" />
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={selected}
              initial={{ opacity: 0, y: reduced ? 0 : 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduced ? 0 : -6 }}
              transition={{ duration: 0.4, ease: EASE }}
              className="inline-flex h-7 items-center gap-2 rounded-full border border-accent/50 bg-accent/10 px-3 text-[0.8rem] text-porcelain"
            >
              <span className="font-mono text-[0.625rem] tracking-[0.12em] text-accent">{info.code}</span>
              {info.label}
            </motion.span>
          </AnimatePresence>
          <span className="annot text-ash">bound to selection in 4.1</span>
        </div>

        {/* exchange */}
        <div className="flex flex-col gap-4 border-l border-hairline pl-5">
          <div className="flex flex-col gap-1.5">
            <span className="annot text-ash">Student</span>
            <p className="font-serif text-[1.3rem] leading-snug text-porcelain">{info.question}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="annot text-ash">Tutor · referencing {info.code}</span>
            <p className="min-h-[7.5em] text-[0.95rem] leading-relaxed text-porcelain/90">
              <span aria-hidden>
                {shown}
                {!done && <span className="ml-0.5 inline-block h-[1em] w-px translate-y-[0.15em] bg-accent" />}
              </span>
              <span className="sr-only">{info.answer}</span>
            </p>
          </div>
        </div>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-2">
          <DemoBadge>Scripted tutor response</DemoBadge>
          <button
            type="button"
            onClick={skip}
            disabled={done}
            className={cx(
              'annot transition-colors duration-300',
              done ? 'pointer-events-none opacity-0' : 'hover:text-porcelain',
            )}
          >
            Skip typing
          </button>
        </div>
      </div>
    </Cell>
  )
}
