import type { ReactNode } from 'react'
import { motion, type MotionValue } from 'motion/react'
import { LazyCanvas } from '@/components/three/LazyCanvas'
import { cx } from '@/components/ui'
import { RevealScene, type RevealSceneProps } from './RevealScene'

type Props = RevealSceneProps & {
  /** Opacity of the "textbook page" furniture (frame, running head, folio). */
  pageOpacity: MotionValue<number> | number
  /** Figure caption / controls rendered under the specimen. */
  caption: ReactNode
  /** Small overlay in the top-right corner (e.g. honesty badge). */
  corner?: ReactNode
  className?: string
}

function Fallback() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <p className="annot max-w-[30ch] text-center">3D view unavailable on this device — the annotations alongside still describe each chamber.</p>
    </div>
  )
}

/**
 * The figure: a textbook-page frame that fades away as the illustration becomes
 * a specimen, the WebGL canvas, and a caption row.
 */
export function RevealStage({ pageOpacity, caption, corner, className, ...scene }: Props) {
  return (
    <figure className={cx('relative flex h-full min-h-0 w-full flex-col', className)}>
      <div className="relative min-h-0 flex-1">
        {/* textbook page furniture */}
        <motion.div aria-hidden className="pointer-events-none absolute inset-0" style={{ opacity: pageOpacity }}>
          <div className="absolute inset-0 border border-hairline" />
          <div className="absolute inset-x-5 top-4 flex items-center justify-between font-mono text-[0.625rem] uppercase tracking-[0.14em] text-ash">
            <span>Biology · Ch. 4 — Circulation</span>
            <span>p. 112</span>
          </div>
          <div className="ticks absolute inset-x-5 bottom-4 opacity-70" />
        </motion.div>

        {/* specimen crosshair ticks, always present, very faint */}
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-px -translate-x-1/2 -translate-y-1/2 bg-hairline" />
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-px w-3 -translate-x-1/2 -translate-y-1/2 bg-hairline" />

        <div className={cx('absolute inset-0', !scene.interactive && 'pointer-events-none')}>
          <LazyCanvas
            className="absolute inset-0"
            camera={{ position: [0, 0, 22], fov: 12, near: 0.1, far: 100 }}
            fallback={<Fallback />}
          >
            <RevealScene {...scene} />
          </LazyCanvas>
        </div>

        {corner && <div className="absolute right-4 top-4 z-10">{corner}</div>}
      </div>
      <figcaption className="relative mt-4 min-h-[5.5rem] md:min-h-[6.5rem]">{caption}</figcaption>
    </figure>
  )
}
