import { useRef, type ReactNode } from 'react'
import { motion, useScroll, useTransform } from 'motion/react'
import { sectionIds } from '@/config/brand'
import { heartParts } from '@/data/heart'
import { studioCopy } from '@/data/studio'
import { Container, DemoBadge, SectionHeading } from '@/components/ui'
import { Reveal } from '@/components/motion'
import { useMediaQuery, usePrefersReducedMotion } from '@/hooks'
import { useStudioState, type StudioState } from './studio/useStudioState'
import { WindowChrome } from './studio/WindowChrome'
import { TopicTree } from './studio/TopicTree'
import { TutorPanel } from './studio/TutorPanel'
import { StudioControls } from './studio/StudioControls'
import { StudioCanvas } from './studio/StudioCanvas'
import { MobilePanels } from './studio/MobilePanels'

/**
 * 07 — The Learning Studio. A limited but genuinely working preview:
 * topic tree, live heart specimen, scripted context-aware tutor, controls.
 */
export default function StudioPreview() {
  const reduced = usePrefersReducedMotion()
  const wide = useMediaQuery('(min-width: 1024px)')
  const s = useStudioState(reduced)

  return (
    <section
      id={sectionIds.studio}
      aria-label="Learning Studio preview"
      className="relative overflow-hidden border-t border-hairline py-24 md:py-28"
    >
      <Container>
        <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
          <SectionHeading
            index="06"
            eyebrow="The Learning Studio"
            title={
              <>
                The canvas is the <em>classroom.</em>
              </>
            }
            lede={studioCopy.lede}
          />
          <Reveal delay={0.2} className="shrink-0">
            <DemoBadge>{studioCopy.badge}</DemoBadge>
          </Reveal>
        </div>

        <TiltFrame reduced={reduced}>
          <WindowChrome />
          {wide ? (
            <div className="grid grid-cols-[220px_minmax(0,1fr)_300px]">
              <div className="h-[min(68vh,640px)] border-r border-hairline">
                <TopicTree selected={s.selected} onSelect={s.select} onHover={s.setHovered} />
              </div>
              <Stage s={s} className="h-[min(68vh,640px)]" />
              <div className="h-[min(68vh,640px)] border-l border-hairline bg-obsidian/40">
                <TutorPanel selected={s.selected} messages={s.messages} composing={s.composing} />
              </div>
            </div>
          ) : (
            <Stage s={s} className="h-[62vh] min-h-[380px] max-h-[560px]" />
          )}
          <StudioControls s={s} />
          {!wide && <MobilePanels s={s} />}
        </TiltFrame>
      </Container>
    </section>
  )
}

/** Hairline "app window" that straightens from a slight tilt as it scrolls in. */
function TiltFrame({ reduced, children }: { reduced: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 0.25'] })
  const rotateX = useTransform(scrollYProgress, [0, 1], [reduced ? 0 : 16, 0])
  const scale = useTransform(scrollYProgress, [0, 1], [reduced ? 1 : 0.93, 1])
  const y = useTransform(scrollYProgress, [0, 1], [reduced ? 0 : 60, 0])

  return (
    <div ref={ref} className="mt-14 md:mt-20" style={{ perspective: '1800px' }}>
      <motion.div
        style={{ rotateX, scale, y, transformOrigin: '50% 0%' }}
        className="overflow-hidden rounded-[14px] border border-hairline bg-graphite/40 shadow-[0_60px_120px_-40px_rgba(40,32,18,0.22)]"
      >
        {children}
      </motion.div>
    </div>
  )
}

/** The canvas column with its in-frame readouts. */
function Stage({ s, className }: { s: StudioState; className?: string }) {
  const info = s.selected ? heartParts[s.selected] : null
  return (
    <div className={'relative min-w-0 bg-obsidian ' + (className ?? '')}>
      <StudioCanvas s={s} />
      <div className="pointer-events-none absolute left-4 top-4 flex max-w-[min(30ch,60%)] flex-col gap-2 md:left-5 md:top-5">
        <span className="annot text-ash">Specimen · Heart</span>
        {info && (
          <p className="text-[0.75rem] leading-relaxed text-stone">
            <span className="mr-2 font-mono text-[0.625rem] tracking-[0.12em] text-accent">{info.code}</span>
            {info.summary}
          </p>
        )}
      </div>
      <span className="annot pointer-events-none absolute bottom-4 left-4 text-[0.625rem] text-ash md:left-5">
        {studioCopy.canvasHint}
      </span>
      <div aria-hidden className="ticks pointer-events-none absolute inset-x-0 bottom-0 opacity-60" />
    </div>
  )
}
