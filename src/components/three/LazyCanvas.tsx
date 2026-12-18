import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { Canvas, useThree, type CanvasProps } from '@react-three/fiber'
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
 * - Mounts the canvas well before it scrolls into view, so shader compilation
 *   (a one-off ~300 ms stall per canvas) happens offscreen, not mid-scroll.
 * - Desktop: once mounted, a canvas is KEPT (frameloop="never" while offscreen),
 *   so scrolling back and forth never recompiles. Low tier (phones): unmounts
 *   when far away to save GPU memory.
 * - Shaders are compiled with renderer.compileAsync (KHR_parallel_shader_compile)
 *   BEFORE the first frame is drawn, so compilation never blocks the main
 *   thread (on Windows/ANGLE a heavy material can stall it for ~1 s).
 * - Adaptive DPR by device tier.
 * - Static fallback when WebGL is missing.
 */
export function LazyCanvas({ children, fallback, className, mountMargin, ...canvasProps }: Props) {
  const tier = useDeviceTier()
  const keep = tier !== 'low'
  const [mountRef, near] = useInView<HTMLDivElement>({
    rootMargin: mountMargin ?? (keep ? '900px' : '400px'),
    once: keep,
  })
  const [visRef, visible] = useInView<HTMLDivElement>({ rootMargin: '0px' })
  const [webgl] = useState(hasWebGL)
  const [ready, setReady] = useState(false)
  const [warm, setWarm] = useState(false)
  useEffect(() => setReady(true), [])

  const dpr: [number, number] = tier === 'low' ? [1, 1.25] : tier === 'mid' ? [1, 1.5] : [1, 2]

  return (
    <div ref={mountRef} className={className ?? 'absolute inset-0'}>
      <div ref={visRef} className="absolute inset-0">
        {ready && webgl && near ? (
          <Canvas
            dpr={dpr}
            frameloop={visible && warm ? 'always' : 'never'}
            gl={{ antialias: tier !== 'low', alpha: true, powerPreference: 'high-performance' }}
            {...canvasProps}
          >
            <Suspense fallback={null}>
              {children}
              <Warmup onReady={() => setWarm(true)} />
            </Suspense>
          </Canvas>
        ) : (
          fallback ?? null
        )}
      </div>
    </div>
  )
}

/**
 * Mounted alongside the scene's children (same Suspense boundary), so by the
 * time it runs every material is in the scene. Compiles them off the main
 * thread, then lets the canvas start drawing.
 */
function Warmup({ onReady }: { onReady: () => void }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  useEffect(() => {
    let alive = true
    // In production, skip the synchronous shader-error readback.
    gl.debug.checkShaderErrors = import.meta.env.DEV
    const id = requestAnimationFrame(() => {
      gl.compileAsync(scene, camera)
        .catch(() => undefined)
        .finally(() => alive && onReady())
    })
    return () => {
      alive = false
      cancelAnimationFrame(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera])
  return null
}
