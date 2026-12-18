import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Container, DemoBadge, SectionHeading } from '@/components/ui'
import { EASE } from '@/components/motion'
import { useInView, usePrefersReducedMotion } from '@/hooks'
import { sectionIds } from '@/config/brand'
import { STEP, demoScripts, pipelineSteps, routeQuestion, type RouteResult } from '@/data/demoScripts'
import type { HeartPart } from '@/data/heart'
import type { MoleculeId } from '@/data/molecules'
import { QuestionForm } from './demo/QuestionForm'
import { PipelineSteps } from './demo/PipelineSteps'
import { DemoStage, type StageState } from './demo/DemoStage'
import { TutorPanel } from './demo/TutorPanel'

const DEFAULT_Q = demoScripts.heart.question

const initialStage = (topic: StageState['topic']): StageState => ({
  topic,
  heart: { bpm: 64, selected: null, hovered: null, isolate: false },
  molecule: { id: 'caffeine', atom: null },
  orbit: { mass: 1, distance: 1 },
})

/**
 * SECTION 05 — Signature interaction: "From question to experience".
 * A scripted, in-browser pipeline: keyword router -> six animated steps ->
 * composed result (3D specimen + tutor panel). No network, no live AI.
 */
export default function QuestionToExperience() {
  const reduced = usePrefersReducedMotion()
  const [question, setQuestion] = useState(DEFAULT_Q)
  const [route, setRoute] = useState<RouteResult | null>(null)
  /** Active pipeline step; -1 idle, STEP.done when finished. */
  const [step, setStep] = useState(-1)
  const [runId, setRunId] = useState(0)
  const [resetKey, setResetKey] = useState(0)
  const [stage, setStage] = useState<StageState>(() => initialStage('heart'))
  const [bpmTouched, setBpmTouched] = useState(false)

  const run = useCallback(
    (q: string) => {
      const text = q.trim()
      if (!text) return
      const r = routeQuestion(text)
      setRoute(r)
      setStage(initialStage(r.topic))
      setBpmTouched(false)
      setRunId((n) => n + 1)
      setStep(reduced ? STEP.done : 0)
    },
    [reduced],
  )
  const skip = useCallback(() => setStep(STEP.done), [])

  // Advance the scripted pipeline.
  useEffect(() => {
    if (step < 0 || step >= STEP.done) return
    const t = window.setTimeout(() => setStep((s) => s + 1), pipelineSteps[step].ms)
    return () => window.clearTimeout(t)
  }, [step, runId])

  // Run the default question once, the first time the section is properly in view.
  const [viewRef, inView] = useInView<HTMLDivElement>({ threshold: 0.25, once: true })
  const autoRan = useRef(false)
  useEffect(() => {
    if (inView && !autoRan.current && runId === 0) {
      autoRan.current = true
      run(DEFAULT_Q)
    }
  }, [inView, run, runId])

  // --- interaction handlers -------------------------------------------------
  const onHeartSelect = useCallback(
    (p: HeartPart) =>
      setStage((s) => ({
        ...s,
        heart: { ...s.heart, selected: s.heart.selected === p ? null : p, isolate: s.heart.selected === p ? false : s.heart.isolate },
      })),
    [],
  )
  const onHeartHover = useCallback((p: HeartPart | null) => setStage((s) => (s.heart.hovered === p ? s : { ...s, heart: { ...s.heart, hovered: p } })), [])
  const onBpm = useCallback((v: number) => {
    setBpmTouched(true)
    setStage((s) => ({ ...s, heart: { ...s.heart, bpm: v } }))
  }, [])
  const onIsolate = useCallback((v: boolean) => setStage((s) => ({ ...s, heart: { ...s.heart, isolate: v } })), [])
  const onMolecule = useCallback((id: MoleculeId) => setStage((s) => ({ ...s, molecule: { id, atom: null } })), [])
  const onAtomSelect = useCallback(
    (i: number) => setStage((s) => ({ ...s, molecule: { ...s.molecule, atom: s.molecule.atom === i ? null : i } })),
    [],
  )
  const onOrbit = useCallback((patch: Partial<StageState['orbit']>) => setStage((s) => ({ ...s, orbit: { ...s.orbit, ...patch } })), [])
  const onReset = useCallback(() => {
    setStage((s) => initialStage(s.topic))
    setBpmTouched(false)
    setResetKey((k) => k + 1)
  }, [])

  // Reduced motion: the heart is still until the student moves the rate slider.
  const stageForCanvas = useMemo<StageState>(
    () => (reduced && !bpmTouched ? { ...stage, heart: { ...stage.heart, bpm: 0 } } : stage),
    [reduced, bpmTouched, stage],
  )

  const running = step >= 0 && step < STEP.done
  const rendered = step >= STEP.render
  const explained = step >= STEP.explain
  const interactive = step >= STEP.interact
  const liveLabel = step < 0 ? '' : step >= STEP.done ? 'Experience ready. Controls enabled.' : `Step ${step + 1} of 6: ${pipelineSteps[step].label}`

  return (
    <section id={sectionIds.demo} aria-label="From question to experience — scripted product demo" className="relative border-t border-hairline py-24 md:py-28">
      <Container>
        <div className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeading
            index="02"
            eyebrow="Signature interaction"
            title={
              <>
                From <em>question</em> to experience.
              </>
            }
            lede="Type a question. Watch it become something you can turn over, take apart and ask about — the tutor follows what you select."
          />
          <DemoBadge className="self-start lg:self-end">Product demo — scripted pipeline, runs entirely in your browser, no live AI</DemoBadge>
        </div>

        <div ref={viewRef} className="mt-14 md:mt-20">
          <QuestionForm value={question} onChange={setQuestion} onRun={run} running={running} onSkip={skip} />
          <AnimatePresence>
            {route?.fallback && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.5, ease: EASE }}
                className="mt-4 font-mono text-[0.6875rem] text-stone"
                role="status"
              >
                <span className="text-accent">Note</span> — Prototype supports three sample topics. Showing the closest: {demoScripts[route.topic].question}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        <p className="sr-only" aria-live="polite">
          {liveLabel}
        </p>

        <div className="mt-12 grid grid-cols-1 gap-10 lg:mt-16 lg:grid-cols-[minmax(0,3fr)_minmax(0,6fr)_minmax(0,3.2fr)] lg:gap-8 xl:gap-12">
          <div className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between">
              <span className="annot">Pipeline</span>
              <span className="font-mono text-[0.625rem] tabular-nums text-ash">
                {step < 0 ? 'idle' : `${Math.min(step, 6)}/6`}
              </span>
            </div>
            <PipelineSteps step={step} route={route} reduced={reduced} />
          </div>

          <DemoStage
            state={stageForCanvas}
            rendered={rendered}
            interactive={interactive}
            reduced={reduced}
            runId={runId}
            resetKey={resetKey}
            onHeartSelect={onHeartSelect}
            onHeartHover={onHeartHover}
            onAtomSelect={onAtomSelect}
          />

          <TutorPanel
            state={stage}
            explained={explained}
            interactive={interactive}
            reduced={reduced}
            onHeartSelect={onHeartSelect}
            onBpm={onBpm}
            onIsolate={onIsolate}
            onMolecule={onMolecule}
            onAtomSelect={onAtomSelect}
            onOrbit={onOrbit}
            onReset={onReset}
          />
        </div>
      </Container>
    </section>
  )
}
