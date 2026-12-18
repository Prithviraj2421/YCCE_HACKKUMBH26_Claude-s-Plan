import { useEffect, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { heartParts, type HeartPart } from '@/data/heart'
import { studioCopy, tutorTourNote, type TutorMessage } from '@/data/studio'
import { EASE } from '@/components/motion'
import { cx } from '@/components/ui'

type Props = {
  selected: HeartPart | null
  messages: TutorMessage[]
  composing: boolean
}

/**
 * Right rail: a context-aware tutor thread. Visually quieter than the canvas.
 * All replies are scripted from '@/data/heart'; the input is disabled.
 */
export function TutorPanel({ selected, messages, composing }: Props) {
  const reduce = useReducedMotion()
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: reduce ? 'auto' : 'smooth' })
  }, [messages, composing, reduce])

  const ctx = selected ? heartParts[selected] : null

  return (
    <aside aria-label="Tutor (scripted)" className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-hairline px-5 py-4">
        <span className="annot">Tutor</span>
        <span className="font-mono text-[0.5625rem] uppercase tracking-[0.14em] text-ash">Scripted</span>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
        <span className="annot text-ash">Context</span>
        <span
          className={cx(
            'inline-flex h-6 items-center gap-2 rounded-full border px-2.5 font-mono text-[0.625rem] uppercase tracking-[0.12em] transition-colors duration-500',
            ctx ? 'border-accent/50 text-porcelain' : 'border-hairline text-stone',
          )}
        >
          {ctx ? (
            <>
              <span className="text-accent">{ctx.code}</span>
              {ctx.label}
            </>
          ) : (
            'Heart · whole organ'
          )}
        </span>
      </div>

      <div
        ref={listRef}
        aria-live="polite"
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-5 [scrollbar-width:thin]"
      >
        <AnimatePresence initial={false}>
          {messages.map((m) => (
            <motion.div
              key={m.id}
              layout={!reduce}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduce ? 0.2 : 0.7, ease: EASE }}
              className={cx('flex flex-col gap-1.5', m.role === 'student' && 'items-end')}
            >
              <span className="font-mono text-[0.5625rem] uppercase tracking-[0.14em] text-ash">
                {m.role === 'student' ? 'Student' : 'Tutor'}
              </span>
              <p
                className={cx(
                  'max-w-[34ch] text-[0.8125rem] leading-relaxed',
                  m.role === 'student'
                    ? 'rounded-lg border border-hairline px-3 py-2 text-porcelain'
                    : 'text-stone',
                )}
              >
                {m.text}
              </p>
            </motion.div>
          ))}
        </AnimatePresence>
        {composing && (
          <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-ash">Tutor is composing…</p>
        )}
        {messages.length === 1 && !composing && <p className="text-[0.75rem] leading-relaxed text-ash">{tutorTourNote}</p>}
      </div>

      <div className="border-t border-hairline p-4">
        <label className="sr-only" htmlFor="studio-tutor-input">
          Ask the tutor (unavailable in this preview)
        </label>
        <input
          id="studio-tutor-input"
          disabled
          placeholder={studioCopy.inputPlaceholder}
          className="h-10 w-full cursor-not-allowed rounded-full border border-hairline bg-transparent px-4 text-[0.8125rem] text-stone placeholder:text-ash"
        />
      </div>
    </aside>
  )
}
