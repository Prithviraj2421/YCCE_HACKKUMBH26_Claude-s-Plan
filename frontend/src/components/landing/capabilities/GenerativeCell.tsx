import { useState, type ComponentType } from 'react'
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'motion/react'
import { DemoBadge, cx } from '@/components/ui'
import { EASE } from '@/components/motion'
import {
  capabilities,
  freeFall,
  generativePrompts,
  heartQuiz,
  mitosisMeiosis,
  type GenerativeKind,
} from '@/data/capabilities'
import { Cell } from './Cell'

/* staggered "assembly": children rise into place one after another */
const build: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08, delayChildren: 0.05 } },
}
const piece: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE } },
}
const pieceReduced: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.2 } },
}

function usePiece() {
  return useReducedMotion() ? pieceReduced : piece
}

/* ---------------------------------------------------------------- v = g·t */
function VelocityChart() {
  const p = usePiece()
  const reduce = useReducedMotion()
  const W = 300
  const H = 150
  const pad = { l: 34, r: 10, t: 10, b: 26 }
  const x = (t: number) => pad.l + (t / freeFall.tMax) * (W - pad.l - pad.r)
  const y = (v: number) => H - pad.b - (v / freeFall.vMax) * (H - pad.t - pad.b)
  const seconds = Array.from({ length: freeFall.tMax + 1 }, (_, i) => i)
  const vTicks = [0, 10, 20, 30, 40]
  return (
    <motion.figure variants={p} className="flex flex-col gap-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Line chart: velocity increases linearly with time, v equals g times t, reaching about 39 metres per second after 4 seconds.">
        {vTicks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--color-hairline)" strokeWidth={v === 0 ? 1 : 0.5} />
            <text x={pad.l - 6} y={y(v) + 3} textAnchor="end" className="fill-ash font-mono text-[8px]">
              {v}
            </text>
          </g>
        ))}
        {seconds.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={H - pad.b} y2={H - pad.b + 4} stroke="var(--color-stone)" strokeWidth={0.75} />
            <text x={x(t)} y={H - pad.b + 14} textAnchor="middle" className="fill-ash font-mono text-[8px]">
              {t}s
            </text>
          </g>
        ))}
        <text x={pad.l - 6} y={pad.t - 2} textAnchor="end" className="fill-stone font-mono text-[7px]">
          m/s
        </text>
        <motion.line
          x1={x(0)}
          y1={y(0)}
          x2={x(freeFall.tMax)}
          y2={y(freeFall.g * freeFall.tMax)}
          stroke="var(--color-accent)"
          strokeWidth={1.25}
          initial={{ pathLength: reduce ? 1 : 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: reduce ? 0 : 1.2, ease: EASE, delay: 0.25 }}
        />
        {seconds.slice(1).map((t, i) => (
          <motion.g
            key={t}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.4, delay: reduce ? 0 : 0.5 + i * 0.18 }}
          >
            <circle cx={x(t)} cy={y(freeFall.g * t)} r={2} fill="var(--color-obsidian)" stroke="var(--color-porcelain)" strokeWidth={0.75} />
            <text x={x(t) - 4} y={y(freeFall.g * t) - 6} textAnchor="end" className="fill-stone font-mono text-[7px]">
              {(freeFall.g * t).toFixed(1)}
            </text>
          </motion.g>
        ))}
      </svg>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-mono text-xs text-porcelain">
          v = g·t <span className="text-stone">· g = {freeFall.g} m/s²</span>
        </span>
        <span className="annot text-ash">+9.81 m/s every second</span>
      </figcaption>
    </motion.figure>
  )
}

/* --------------------------------------------------------- Comparison */
function Comparison() {
  const p = usePiece()
  return (
    <motion.div variants={build} className="text-[0.82rem]" role="table" aria-label="Mitosis compared with meiosis">
      <motion.div variants={p} role="row" className="grid grid-cols-[1fr_1fr] gap-4 border-b border-hairline pb-2 sm:grid-cols-[0.9fr_1fr_1fr]">
        <span role="columnheader" className="annot hidden sm:block">
          Aspect
        </span>
        <span role="columnheader" className="font-serif text-lg text-porcelain">
          Mitosis
        </span>
        <span role="columnheader" className="font-serif text-lg text-porcelain">
          Meiosis
        </span>
      </motion.div>
      {mitosisMeiosis.map((r) => (
        <motion.div
          key={r.aspect}
          variants={p}
          role="row"
          className="grid grid-cols-[1fr_1fr] gap-x-4 gap-y-1 border-b border-hairline/70 py-2 sm:grid-cols-[0.9fr_1fr_1fr]"
        >
          <span role="rowheader" className="annot col-span-2 text-ash sm:col-span-1">
            {r.aspect}
          </span>
          <span role="cell" className="text-porcelain/90">
            {r.mitosis}
          </span>
          <span role="cell" className="text-porcelain/90">
            {r.meiosis}
          </span>
        </motion.div>
      ))}
    </motion.div>
  )
}

/* --------------------------------------------------------- Mini quiz */
function MiniQuiz() {
  const p = usePiece()
  const [answers, setAnswers] = useState<(number | null)[]>(() => heartQuiz.map(() => null))
  const answered = answers.filter((a) => a !== null).length
  const score = answers.reduce<number>((s, a, i) => s + (a === heartQuiz[i].answer ? 1 : 0), 0)

  return (
    <motion.div variants={build} className="flex flex-col gap-4">
      {heartQuiz.map((item, qi) => {
        const chosen = answers[qi]
        return (
          <motion.fieldset key={item.q} variants={p} className="flex flex-col gap-2">
            <legend className="mb-2 text-[0.88rem] text-porcelain">
              <span className="mr-2 font-mono text-[0.65rem] text-accent">Q{qi + 1}</span>
              {item.q}
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {item.options.map((opt, oi) => {
                const isChosen = chosen === oi
                const isRight = oi === item.answer
                const reveal = chosen !== null
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={reveal}
                    aria-pressed={isChosen}
                    onClick={() => setAnswers((a) => a.map((v, i) => (i === qi ? oi : v)))}
                    className={cx(
                      'min-h-8 rounded-full border px-3 py-1 text-left text-[0.78rem] transition-colors duration-300',
                      !reveal && 'border-hairline text-stone hover:border-stone/50 hover:text-porcelain',
                      reveal && isRight && 'border-sci-sage/70 bg-sci-sage/10 text-porcelain',
                      reveal && isChosen && !isRight && 'border-sci-blood/60 bg-sci-blood/10 text-porcelain line-through decoration-sci-blood/60',
                      reveal && !isChosen && !isRight && 'border-hairline/60 text-ash',
                    )}
                  >
                    {opt}
                  </button>
                )
              })}
            </div>
            <p aria-live="polite" className="min-h-[1.2em] text-[0.75rem] text-stone">
              {chosen !== null && (
                <>
                  <span className={chosen === item.answer ? 'text-sci-sage' : 'text-sci-blood'}>
                    {chosen === item.answer ? 'Correct. ' : 'Not quite. '}
                  </span>
                  {item.why}
                </>
              )}
            </p>
          </motion.fieldset>
        )
      })}
      <motion.div variants={p} className="flex items-center justify-between border-t border-hairline pt-3">
        <span className="font-mono text-xs tabular-nums text-porcelain">
          {answered === heartQuiz.length ? `Score ${score}/${heartQuiz.length}` : `${answered}/${heartQuiz.length} answered`}
        </span>
        <button
          type="button"
          onClick={() => setAnswers(heartQuiz.map(() => null))}
          className="annot transition-colors hover:text-porcelain"
        >
          Reset
        </button>
      </motion.div>
    </motion.div>
  )
}

const RENDERERS: Record<GenerativeKind, ComponentType> = {
  chart: VelocityChart,
  compare: Comparison,
  quiz: MiniQuiz,
}

export function GenerativeCell({ className }: { className?: string }) {
  const [kind, setKind] = useState<GenerativeKind>('chart')
  const reduce = useReducedMotion()
  const prompt = generativePrompts.find((g) => g.id === kind)!
  const Render = RENDERERS[kind]

  return (
    <Cell meta={capabilities.generative} className={className}>
      <div className="flex flex-1 flex-col gap-5">
        <div role="group" aria-label="Example questions" className="flex flex-wrap gap-1.5">
          {generativePrompts.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={g.id === kind}
              onClick={() => setKind(g.id)}
              className={cx(
                'min-h-8 rounded-full border px-3.5 py-1.5 text-left text-[0.8rem] transition-colors duration-300',
                g.id === kind
                  ? 'border-accent/60 bg-accent/10 text-porcelain'
                  : 'border-hairline text-stone hover:border-stone/50 hover:text-porcelain',
              )}
            >
              {g.question}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <span className="annot text-ash">Rendered component</span>
          <span aria-hidden className="h-px flex-1 bg-hairline" />
          <span className="font-mono text-[0.68rem] text-accent">{prompt.component}</span>
        </div>

        <div className="relative min-h-[260px]" aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={kind}
              variants={build}
              initial="hidden"
              animate="show"
              exit={{ opacity: 0, y: reduce ? 0 : -6, transition: { duration: 0.25 } }}
            >
              <Render />
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
          <p className="font-serif text-[1.15rem] italic text-porcelain">The tutor chooses a component, not just words.</p>
          <DemoBadge>Scripted component selection</DemoBadge>
        </div>
      </div>
    </Cell>
  )
}
