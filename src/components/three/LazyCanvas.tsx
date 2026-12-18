import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { Canvas, type CanvasProps } from '@react-three/fiber'
import { hasWebGL, useDeviceTier, useInView } from '@/hooks'

type Props = Omit<CanvasProps, 'children'> & {
  children: ReactNode
  /** Rendered when WebGL is unavailable or before mount. */
  fallback?: ReactNode
  className?: string
  /** Extra distance before the viewport at which the canvas mounts. */
  mountMargin?: string
}

/**
 * The only way sections should create a WebGL canvas.
 * - Mounts the canvas only when near the viewport and UNMOUNTS it when far away,
 *   so at most ~2 contexts live at once.
 * - Pauses rendering (frameloop="never") while it is offscreen.
 * - Adaptive DPR by device tier.
 * - Static fallback when WebGL is missing.
 */
export function LazyCanvas({ children, fallback, className, mountMargin = '300px', ...canvasProps }: Props) {
  const [mountRef, near] = useInView<HTMLDivElement>({ rootMargin: mountMargin })
  const [visRef, visible] = useInView<HTMLDivElement>({ rootMargin: '0px' })
  const tier = useDeviceTier()
  const [webgl] = useState(hasWebGL)
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])

  const dpr: [number, number] = tier === 'low' ? [1, 1.25] : tier === 'mid' ? [1, 1.5] : [1, 2]

  return (
    <div ref={mountRef} className={className ?? 'absolute inset-0'}>
      <div ref={visRef} className="absolute inset-0">
        {ready && webgl && near ? (
          <Canvas
            dpr={dpr}
            frameloop={visible ? 'always' : 'never'}
            gl={{ antialias: tier !== 'low', alpha: true, powerPreference: 'high-performance' }}
            {...canvasProps}
          >
            <Suspense fallback={null}>{children}</Suspense>
          </Canvas>
        ) : (
          fallback ?? null
        )}
      </div>
    </div>
  )
}
