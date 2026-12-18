import { useEffect, useRef, useState, type RefObject } from 'react'

/** True when the user prefers reduced motion. Reactive. */
export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

/** Detects WebGL support once. */
let webglCache: boolean | null = null
export function hasWebGL() {
  if (webglCache !== null) return webglCache
  try {
    const c = document.createElement('canvas')
    webglCache = !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')))
  } catch {
    webglCache = false
  }
  return webglCache
}

export type DeviceTier = 'low' | 'mid' | 'high'
/** Rough device quality tier: mobile/narrow or low-core devices get "low". */
export function getDeviceTier(): DeviceTier {
  if (typeof window === 'undefined') return 'mid'
  const narrow = window.innerWidth < 768
  const coarse = window.matchMedia('(pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency ?? 4
  if (narrow || coarse || cores <= 4) return 'low'
  if (cores >= 8 && window.devicePixelRatio <= 2) return 'high'
  return 'mid'
}
export function useDeviceTier() {
  const [tier] = useState<DeviceTier>(getDeviceTier)
  return tier
}

/** Reactive viewport check (e.g. md breakpoint). */
export function useMediaQuery(query: string) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatch(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return match
}

/**
 * Visibility of an element. `once` keeps it true after first entry.
 * rootMargin lets heavy content mount a bit before it scrolls into view.
 */
export function useInView<T extends Element>(
  opts: { rootMargin?: string; threshold?: number; once?: boolean } = {},
): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)
  const { rootMargin = '0px', threshold = 0, once = false } = opts
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setInView(true)
          if (once) io.disconnect()
        } else if (!once) setInView(false)
      },
      { rootMargin, threshold },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [rootMargin, threshold, once])
  return [ref, inView]
}

/** Normalised pointer (-1..1) stored in a ref — no re-renders. */
export function usePointerRef() {
  const p = useRef({ x: 0, y: 0 })
  useEffect(() => {
    const on = (e: PointerEvent) => {
      p.current.x = (e.clientX / window.innerWidth) * 2 - 1
      p.current.y = -((e.clientY / window.innerHeight) * 2 - 1)
    }
    window.addEventListener('pointermove', on, { passive: true })
    return () => window.removeEventListener('pointermove', on)
  }, [])
  return p
}
