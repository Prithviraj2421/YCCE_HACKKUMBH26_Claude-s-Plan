import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { motion, useMotionTemplate, useMotionValueEvent, useScroll, useTransform } from 'motion/react'
import { brand, sectionIds } from '@/config/brand'
import { Annotation, Button, Container, cx } from '@/components/ui'
import { EASE, MaskedLines } from '@/components/motion'
import { hasWebGL, useMediaQuery, usePrefersReducedMotion } from '@/hooks'
import { HeroFallback } from '@/components/three/hero/HeroFallback'
import { DepthRuler, ScaleBar, ScrollIndicator } from '@/components/three/hero/HeroChrome'

// Code-split: the three.js bundle loads after the headline has painted.
const CinematicScene = lazy(() => import('@/components/three/CinematicScene').then((m) => ({ default: m.CinematicScene })))

/** "the unseen." -> "the " + <em>unseen.</em> (last word italic champagne). */
function emphasiseLast(line: string) {
  const i = line.lastIndexOf(' ')
  if (i < 0) return <em>{line}</em>
  return (
    <>
      {line.slice(0, i + 1)}
      <em>{line.slice(i + 1)}</em>
    </>
  )
}

/**
 * SECTION 01 — cinematic hero.
 * A ~220vh section with a sticky 100vh stage. Native scroll progress through
 * it pushes the camera into the specimen, spreads the rings, densifies the
 * contours, lifts/blurs the copy and finally reveals the hand-off line.
 */
export function CinematicHero() {
  const reduced = usePrefersReducedMotion()
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const [webgl] = useState(() => typeof window !== 'undefined' && hasWebGL())
  const [sceneReady, setSceneReady] = useState(false)
  const onReady = useCallback(() => setSceneReady(true), [])

  const sectionRef = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start start', 'end end'] })
  const progressRef = useRef(0)
  useEffect(() => {
    progressRef.current = scrollYProgress.get()
  }, [scrollYProgress])
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    progressRef.current = v
  })

  // copy lifts, blurs and fades as we "enter" the specimen
  const copyOpacity = useTransform(scrollYProgress, reduced ? [0, 0.5] : [0, 0.36], [1, 0])
  const copyY = useTransform(scrollYProgress, [0, 0.4], [0, reduced ? 0 : -72])
  const copyBlurPx = useTransform(scrollYProgress, [0, 0.36], [0, reduced ? 0 : 10])
  const copyFilter = useMotionTemplate`blur(${copyBlurPx}px)`
  const copyPointer = useTransform(scrollYProgress, (v) => (v > 0.3 ? 'none' : 'auto'))
  const chromeOpacity = useTransform(scrollYProgress, [0, 0.1], [1, 0])
  const endOpacity = useTransform(scrollYProgress, [0.6, 0.82], [0, 1])
  const endY = useTransform(scrollYProgress, [0.6, 0.85], [reduced ? 0 : 18, 0])
  const endDim = useTransform(scrollYProgress, [0.84, 1], [0, 0.6])
  // reduced motion: no camera push, the stage simply fades
  const stageOpacity = useTransform(scrollYProgress, [0.35, 1], [1, reduced ? 0.25 : 1])

  return (
    <section
      id={sectionIds.hero}
      ref={sectionRef}
      aria-label={`${brand.name} — introduction`}
      className={cx('relative', reduced ? 'h-[120vh]' : 'h-[150vh]')}
    >
      <div className="sticky top-0 h-[100svh] w-full overflow-hidden bg-obsidian">
        {/* ---------------------------------------------------- visual stage */}
        <motion.div className="absolute inset-0" style={{ opacity: stageOpacity }}>
          {webgl ? (
            <div
              className={cx(
                'absolute inset-0 transition-opacity duration-[1600ms] ease-[var(--ease-cinema)]',
                sceneReady ? 'opacity-100' : 'opacity-0',
              )}
            >
              <Suspense fallback={null}>
                <CinematicScene progressRef={progressRef} reduced={reduced} isDesktop={isDesktop} onReady={onReady} />
              </Suspense>
            </div>
          ) : (
            <HeroFallback />
          )}
        </motion.div>

        {/* vignette + legibility scrims (no gradients of colour, only obsidian) */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_70%_at_50%_40%,transparent_35%,rgba(245,243,238,0.88)_100%)] md:bg-[radial-gradient(ellipse_70%_80%_at_62%_50%,transparent_38%,rgba(245,243,238,0.9)_100%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] bg-linear-to-t from-obsidian via-obsidian/70 to-transparent md:h-[48%] md:via-obsidian/40"
        />
        <motion.div aria-hidden className="pointer-events-none absolute inset-0 bg-obsidian" style={{ opacity: endDim }} />

        {/* --------------------------------------------------------- copy */}
        <motion.div
          className="absolute inset-0 flex flex-col justify-end pt-16"
          style={{ opacity: copyOpacity, y: copyY, filter: copyFilter, pointerEvents: copyPointer }}
        >
          <Container className="pb-[15svh] md:pb-[16vh] [@media(max-height:720px)]:pb-[11svh]">
            <div className="flex max-w-[46rem] flex-col gap-7 md:gap-8 [@media(max-height:720px)]:gap-5">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 1.2, delay: 0.15, ease: EASE }}
              >
                <Annotation index="01">An interactive STEM learning studio</Annotation>
              </motion.div>

              <h1 className="font-serif text-display text-porcelain [&_em]:italic [&_em]:text-accent">
                <MaskedLines
                  animateOnMount
                  delay={0.25}
                  stagger={0.12}
                  lines={brand.taglineLines.map((l, i) =>
                    i === brand.taglineLines.length - 1 ? emphasiseLast(l) : l,
                  )}
                />
              </h1>

              <motion.p
                className="max-w-[44ch] text-[1.02rem] leading-relaxed text-stone md:text-[1.08rem]"
                initial={{ opacity: 0, y: reduced ? 0 : 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 1.2, delay: 0.75, ease: EASE }}
              >
                {brand.supporting}
              </motion.p>

              <motion.div
                className="flex flex-wrap items-center gap-x-8 gap-y-4"
                initial={{ opacity: 0, y: reduced ? 0 : 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 1.2, delay: 0.95, ease: EASE }}
              >
                <Button arrow href={'#' + sectionIds.demo}>
                  Ask your first question
                </Button>
                <Button variant="quiet" href={'#' + sectionIds.architecture}>
                  Watch how it works
                </Button>
              </motion.div>
            </div>
          </Container>
        </motion.div>

        {/* ------------------------------------------------ stage chrome */}
        <motion.div className="pointer-events-none absolute inset-x-0 bottom-0" style={{ opacity: chromeOpacity }}>
          <Container className="relative hidden items-end justify-between pb-7 md:flex [@media(max-height:720px)]:hidden">
            <span className="annot max-w-[30ch] text-[0.625rem] leading-relaxed text-ash">
              Fig. 01 — Procedural surface, rendered live in your browser
            </span>
            <div className="absolute bottom-7 left-1/2 -translate-x-1/2">
              <ScrollIndicator reduced={reduced} />
            </div>
            <span className="annot text-[0.625rem] text-ash">
              {brand.project.event} · {brand.project.domain} {brand.project.problem}
            </span>
          </Container>
        </motion.div>

        {!reduced && <DepthRuler progress={scrollYProgress} />}

        {/* ------------------------------------------------ hand-off line */}
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center"
          style={{ opacity: endOpacity, y: endY }}
        >
          <p className="font-mono text-[0.75rem] uppercase tracking-[0.18em] text-porcelain md:text-[0.8125rem]">
            Scale ×10⁶ <span className="text-accent">—</span> from question to structure
          </p>
          <ScaleBar />
        </motion.div>
      </div>
    </section>
  )
}

export default CinematicHero
