import { useCallback, useEffect, useMemo, useState } from 'react'
import { archRequests, type ArchModuleId, type ArchRequest } from '@/data/architecture'

/** Time each step of a route stays active (ms). */
export const STEP_MS = 1500

export interface RoutePlayer {
  request: ArchRequest | null
  /** -1 = about to start, 0..n-1 = active step, n = complete */
  step: number
  /** increments on every (re)play — use as an animation key */
  runId: number
  done: boolean
  play: (id: string) => void
  /** route order of each module in the active request (first occurrence) */
  orderOf: (id: ArchModuleId) => number
  /** module has been reached (or is current) in the active route */
  reached: (id: ArchModuleId) => boolean
  current: ArchModuleId | null
}

/**
 * Steps through a request's route with timeouts (a handful of state updates
 * per request, never per frame). Reduced motion: jumps straight to complete.
 */
export function useRoutePlayer(reduced: boolean): RoutePlayer {
  const [requestId, setRequestId] = useState<string | null>(null)
  const [step, setStep] = useState(-1)
  const [runId, setRunId] = useState(0)

  const request = useMemo(() => archRequests.find((r) => r.id === requestId) ?? null, [requestId])
  const len = request?.route.length ?? 0

  useEffect(() => {
    if (!request || reduced || step >= len) return
    const t = window.setTimeout(() => setStep((s) => s + 1), step < 0 ? 280 : STEP_MS)
    return () => window.clearTimeout(t)
  }, [request, reduced, step, len, runId])

  const play = useCallback(
    (id: string) => {
      const r = archRequests.find((q) => q.id === id)
      setRequestId(id)
      setRunId((n) => n + 1)
      setStep(reduced && r ? r.route.length : -1)
    },
    [reduced],
  )

  const orderOf = useCallback(
    (id: ArchModuleId) => (request ? request.route.findIndex((s) => s.module === id) : -1),
    [request],
  )
  const reached = useCallback(
    (id: ArchModuleId) => {
      const o = orderOf(id)
      return o >= 0 && o <= step
    },
    [orderOf, step],
  )

  const current = request && step >= 0 && step < len ? request.route[step].module : null

  return { request, step, runId, done: !!request && step >= len, play, orderOf, reached, current }
}

/** Technical-drawing S-curve from the tutor (a) to a module (b). */
export function curve(ax: number, ay: number, bx: number, by: number, reverse = false) {
  const c1x = ax + (bx - ax) * 0.55
  const c2x = ax + (bx - ax) * 0.42
  return reverse
    ? `M${bx},${by} C${c2x},${by} ${c1x},${ay} ${ax},${ay}`
    : `M${ax},${ay} C${c1x},${ay} ${c2x},${by} ${bx},${by}`
}
