import { useCallback, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useTransform } from 'motion/react'
import { brand, sectionIds } from '@/config/brand'
import { Annotation, Button, Container, DemoBadge, cx } from '@/components/ui'
import { EASE } from '@/components/motion'
import { useMediaQuery, usePrefersReducedMotion } from '@/hooks'
import type { HeartPart } from '@/data/heart'
import { RevealStage } from './reveal/RevealStage'
import {
  PartPicker,
  RevealHeadlines,
  ScrubCallouts,
  StaticCallouts,
  StaticParagraph,
  TextbookParagraph,
} from './reveal/RevealText'
import { revealHeadlines, timeline } from './reveal/content'

/**
 * SECTION 02 — Product Reveal.
 * A sticky stage scrubbed by scroll: a flat textbook figure gains volume, light
 * and a heartbeat; the paragraph dissolves into annotations; finally the
 * specimen becomes interactive. Reduced motion gets a static before/after toggle.
 */
export default function ProductReveal() {
  const reduced = usePrefersReducedMotion()
  return reduced ? <StaticReveal /> : <ScrubReveal />
}

/* ------------------------------------------------------------ shared state */
function useSelection() {
  const [selected, setSelected] = useState<HeartPart | null>(null)
  const [hovered, setHovered] = useState<HeartPart | null>(null)
  const onSelect = useCallback((p: HeartPart) => setSelected((s) => (s === p ? null : p)), [])
  return { selected, hovered, onSelect, onHover: setHovered, clear: () => setSelected(null) }
}

const BADGE = `In-browser model · no live AI`

function Eyebrow() {
  return <Annotation index="02">From page to specimen</Annotation>
}

function FinalCaption({
  selection,
  canDrag,
}: {
  selection: ReturnType<typeof useSelection>
  canDrag: boolean
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="annot text-porcelain/80">{canDrag ? 'Drag to rotate · Select a chamber' : 'Select a chamber'}</p>
      <PartPicker selected={selection.selected} onSelect={selection.onSelect} onHover={selection.onHover} />
    </div>
  )
}

function FigLine({ children }: { children: ReactNode }) {
  return (
    <p className="font-serif text-[0.95rem] italic text-stone">
      <span className="not-italic font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-ash">Fig. 4.2 —</span>{' '}
      {children}
    </p>
  )
}

/* ---------------------------------------------------------- scroll version */
function ScrubReveal() {
  const sectionRef = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start start', 'end end'] })
  const [phase, setPhase] = useState(0)
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const selection = useSelection()

  // a handful of threshold flips — never a setState per frame
  useMotionValueEvent(scrollYProgress, 'change', (p) => {
    setPhase(p < timeline.headline1 ? 0 : p < timeline.final ? 1 : 2)
  })

  const getProgress = useCallback(() => scrollYProgress.get(), [scrollYProgress])
  const pageOpacity = useTransform(scrollYProgress, [0.16, 0.48], [1, 0])
  const final = phase === 2

  return (
    <section
      ref={sectionRef}
      id={sectionIds.reveal}
      aria-label={`${brand.name}: from textbook diagram to interactive specimen`}
      className="relative h-[250vh] border-t border-hairline"
    >
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        <Container className="grid h-full grid-rows-[auto_60svh] content-center gap-5 pb-4 pt-20 md:grid-cols-12 md:grid-rows-1 md:items-center md:gap-10 md:py-24">
          {/* text column */}
          <div className="flex min-w-0 flex-col gap-5 md:col-span-5 md:gap-9">
            <Eyebrow />
            <RevealHeadlines phase={phase} className="max-md:!text-[2.05rem] max-md:!leading-[1]" />
            <div className="grid">
              <TextbookParagraph
                progress={scrollYProgress}
                className="max-w-[46ch] [grid-area:1/1] max-md:text-[0.8rem] max-md:[&>span:nth-child(n+4)]:hidden"
              />
              <ScrubCallouts
                progress={scrollYProgress}
                className="[grid-area:1/1] max-md:gap-2.5 max-md:[&_li>span:last-child]:hidden"
              />
            </div>
          </div>

          {/* stage */}
          <div className="relative h-[60svh] min-w-0 md:col-span-7 md:h-[min(76svh,760px)]">
            <RevealStage
              getProgress={getProgress}
              interactive={final}
              controls={final && isDesktop}
              selected={selection.selected}
              hovered={selection.hovered}
              onSelect={selection.onSelect}
              onHover={selection.onHover}
              frameHeight={isDesktop ? 4.4 : 4.9}
              pageOpacity={pageOpacity}
              corner={
                <AnimatePresence>
                  {final && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.6, ease: EASE }}
                    >
                      <DemoBadge>{BADGE}</DemoBadge>
                    </motion.div>
                  )}
                </AnimatePresence>
              }
              caption={
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={phase}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.5, ease: EASE }}
                  >
                    {phase === 0 && <FigLine>The human heart (static).</FigLine>}
                    {phase === 1 && <FigLine>The human heart — opening up.</FigLine>}
                    {phase === 2 && <FinalCaption selection={selection} canDrag={isDesktop} />}
                  </motion.div>
                </AnimatePresence>
              }
            />
          </div>
        </Container>
      </div>
    </section>
  )
}

/* ------------------------------------------------- reduced-motion version */
function StaticReveal() {
  const [mode, setMode] = useState<'textbook' | 'experience'>('textbook')
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const selection = useSelection()
  const experience = mode === 'experience'
  const getProgress = useCallback(() => (experience ? 1 : 0), [experience])
  const final = revealHeadlines[revealHeadlines.length - 1]

  return (
    <section
      id={sectionIds.reveal}
      aria-label={`${brand.name}: from textbook diagram to interactive specimen`}
      className="relative border-t border-hairline py-28 md:py-40"
    >
      <Container className="grid gap-12 md:grid-cols-12 md:gap-10">
        <div className="flex min-w-0 flex-col gap-8 md:col-span-5">
          <Eyebrow />
          <h2 className="max-w-[14ch] font-serif text-headline text-porcelain [&_em]:italic [&_em]:text-accent">
            {final.text} <em>{final.em}</em>
          </h2>
          <div className="grid gap-8 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
            <div className={cx('flex flex-col gap-3 transition-opacity duration-300', experience && 'opacity-50')}>
              <span className="annot">Before · textbook</span>
              <StaticParagraph className="text-[0.92rem]" />
            </div>
            <div className={cx('flex flex-col gap-3 transition-opacity duration-300', !experience && 'opacity-50')}>
              <span className="annot">After · experience</span>
              <StaticCallouts />
            </div>
          </div>
          <div>
            <Button
              variant="ghost"
              aria-pressed={experience}
              onClick={() => {
                setMode(experience ? 'textbook' : 'experience')
                selection.clear()
              }}
            >
              {experience ? 'Show as textbook' : 'Show as experience'}
            </Button>
          </div>
        </div>

        <div className="relative h-[60svh] min-w-0 md:col-span-7 md:h-[min(76svh,760px)]">
          <RevealStage
            getProgress={getProgress}
            still
            interactive={experience}
            controls={experience && isDesktop}
            selected={selection.selected}
            hovered={selection.hovered}
            onSelect={selection.onSelect}
            onHover={selection.onHover}
            frameHeight={isDesktop ? 4.4 : 4.9}
            pageOpacity={experience ? 0 : 1}
            corner={experience ? <DemoBadge>{BADGE}</DemoBadge> : null}
            caption={
              experience ? (
                <FinalCaption selection={selection} canDrag={isDesktop} />
              ) : (
                <FigLine>The human heart (static).</FigLine>
              )
            }
          />
        </div>
      </Container>
    </section>
  )
}
