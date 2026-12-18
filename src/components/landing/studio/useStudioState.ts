import { useCallback, useEffect, useRef, useState } from 'react'
import { circulationTour, heartParts, type HeartPart } from '@/data/heart'
import { tutorIntro, type TutorMessage } from '@/data/studio'

const TOUR_STEP_MS = 3400
const MAX_MESSAGES = 5

/**
 * All state of the studio preview in one place. The canvas, the controls,
 * the topic tree and the tutor panel are thin views over this.
 */
export function useStudioState(reduced: boolean) {
  const [selected, setSelected] = useState<HeartPart | null>(null)
  const [hovered, setHovered] = useState<HeartPart | null>(null)
  const [playing, setPlaying] = useState(!reduced)
  const [bpm, setBpm] = useState(64)
  const [labels, setLabels] = useState(true)
  const [flow, setFlow] = useState(false)
  const [isolate, setIsolate] = useState(false)
  /** index into circulationTour, or -1 when not on the tour */
  const [tourStep, setTourStep] = useState(-1)
  const [touring, setTouring] = useState(false)
  const [messages, setMessages] = useState<TutorMessage[]>([tutorIntro])
  const [composing, setComposing] = useState(false)
  const replyTimer = useRef<number | undefined>(undefined)
  const msgId = useRef(0)
  const selectedRef = useRef<HeartPart | null>(null)

  // Respect a reduced-motion preference that changes at runtime.
  useEffect(() => {
    if (reduced) setPlaying(false)
  }, [reduced])

  const pushExchange = useCallback(
    (student: string, tutor: string, context: HeartPart) => {
      const n = ++msgId.current
      window.clearTimeout(replyTimer.current)
      setMessages((m) => [...m, { id: `s${n}`, role: 'student' as const, text: student, context }].slice(-MAX_MESSAGES))
      const reply = () => {
        setComposing(false)
        setMessages((m) => [...m, { id: `t${n}`, role: 'tutor' as const, text: tutor, context }].slice(-MAX_MESSAGES))
      }
      if (reduced) reply()
      else {
        setComposing(true)
        replyTimer.current = window.setTimeout(reply, 650)
      }
    },
    [reduced],
  )

  useEffect(() => () => window.clearTimeout(replyTimer.current), [])

  /** Manual selection (canvas, part list). Leaves the tour. */
  const select = useCallback(
    (p: HeartPart | null) => {
      setTouring(false)
      setTourStep(-1)
      if (p && p !== selectedRef.current) {
        const info = heartParts[p]
        pushExchange(info.question, info.answer, p)
      }
      selectedRef.current = p
      setSelected(p)
    },
    [pushExchange],
  )

  /** Jump to a tour step (scrubber). */
  const goToStep = useCallback(
    (i: number) => {
      const step = circulationTour[i]
      if (!step) return
      setTourStep(i)
      selectedRef.current = step.part
      setSelected(step.part)
      const info = heartParts[step.part]
      pushExchange(`Stage ${i + 1} of ${circulationTour.length}: ${info.label}`, `${step.caption} ${info.summary}`, step.part)
    },
    [pushExchange],
  )

  const toggleTour = useCallback(() => {
    if (!touring && (tourStep < 0 || tourStep >= circulationTour.length - 1)) goToStep(0)
    setTouring(!touring)
  }, [goToStep, tourStep, touring])

  // Auto-advance through the circulation tour.
  useEffect(() => {
    if (!touring) return
    const id = window.setTimeout(() => {
      if (tourStep >= circulationTour.length - 1) setTouring(false)
      else goToStep(tourStep + 1)
    }, TOUR_STEP_MS)
    return () => window.clearTimeout(id)
  }, [touring, tourStep, goToStep])

  const scrub = useCallback(
    (i: number) => {
      setTouring(false)
      goToStep(i)
    },
    [goToStep],
  )

  return {
    selected,
    hovered,
    setHovered,
    select,
    playing,
    setPlaying,
    bpm,
    setBpm,
    labels,
    setLabels,
    flow,
    setFlow,
    isolate,
    setIsolate,
    tourStep,
    touring,
    toggleTour,
    scrub,
    messages,
    composing,
  }
}

export type StudioState = ReturnType<typeof useStudioState>
