import { useState } from 'react'
import { Container, SectionHeading } from '@/components/ui'
import { DrawLine, MaskedLines, Reveal } from '@/components/motion'
import { sectionIds } from '@/config/brand'
import type { HeartPart } from '@/data/heart'
import { HeartCell } from './capabilities/HeartCell'
import { TutorCell } from './capabilities/TutorCell'
import { GenerativeCell } from './capabilities/GenerativeCell'
import { PendulumCell } from './capabilities/PendulumCell'
import { DirectorCell } from './capabilities/DirectorCell'

/**
 * Section 04 — Core capabilities.
 * A specimen-catalogue bento: cells share 1px hairlines (gap-px over a hairline
 * background) instead of floating cards. Only cell 4.1 owns a WebGL canvas;
 * everything else is SVG / DOM. The heart selection is lifted here so the
 * tutor cell (4.2) answers about whatever is selected in 4.1.
 */
export default function Capabilities() {
  const [selected, setSelected] = useState<HeartPart>('leftVentricle')

  return (
    <section id={sectionIds.capabilities} aria-label="Core capabilities" className="relative py-28 md:py-40">
      <Container>
        <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
          <SectionHeading
            index="04"
            eyebrow="Capabilities"
            className="lg:col-span-8"
            title={<MaskedLines lines={['Not a chatbot with diagrams.', <em key="em">An instrument for understanding.</em>]} />}
          />
          <Reveal className="lg:col-span-4" delay={0.2}>
            <p className="max-w-[40ch] text-[1.05rem] leading-relaxed text-stone">
              Five working previews. Each one runs in your browser right now — the tutor's words are scripted, the
              physics and the interactions are real.
            </p>
          </Reveal>
        </div>

        <DrawLine className="mb-10 mt-14 md:mt-20" />

        <Reveal y={32}>
          <div className="grid grid-cols-1 gap-px overflow-hidden border border-hairline bg-hairline md:grid-cols-2 lg:grid-cols-12">
            <HeartCell selected={selected} onSelect={setSelected} className="md:col-span-2 lg:col-span-7 lg:row-span-2" />
            <TutorCell selected={selected} className="lg:col-span-5" />
            <GenerativeCell className="lg:col-span-5" />
            <PendulumCell className="md:col-span-2 lg:col-span-5" />
            <DirectorCell className="md:col-span-2 lg:col-span-7" />
          </div>
        </Reveal>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <span className="annot text-ash">Fig. 4 — Catalogue of capabilities, working previews</span>
          <span className="annot text-ash">Not a live AI service · demonstrations run locally</span>
        </div>
      </Container>
    </section>
  )
}
