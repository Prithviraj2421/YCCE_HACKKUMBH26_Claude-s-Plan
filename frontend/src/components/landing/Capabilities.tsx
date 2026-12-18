import { Container, SectionHeading } from '@/components/ui'
import { DrawLine, MaskedLines, Reveal } from '@/components/motion'
import { sectionIds } from '@/config/brand'
import { GenerativeCell } from './capabilities/GenerativeCell'
import { PendulumCell } from './capabilities/PendulumCell'
import { DirectorCell } from './capabilities/DirectorCell'

/**
 * Section 04 — Core capabilities.
 * A specimen-catalogue bento: cells share 1px hairlines (gap-px over a hairline
 * background) instead of floating cards. All three cells are SVG / DOM — no
 * WebGL here; the heart lives in the demo and the studio.
 */
export default function Capabilities() {
  return (
    <section id={sectionIds.capabilities} aria-label="Core capabilities" className="relative py-24 md:py-28">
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
              Three working previews. Each one runs in your browser right now — the tutor's words are scripted, the
              physics and the interactions are real.
            </p>
          </Reveal>
        </div>

        <DrawLine className="mb-8 mt-10 md:mt-14" />

        <Reveal y={32}>
          <div className="grid grid-cols-1 gap-px overflow-hidden border border-hairline bg-hairline md:grid-cols-2 lg:grid-cols-12">
            <GenerativeCell className="lg:col-span-4" />
            <PendulumCell className="lg:col-span-4" />
            <DirectorCell className="md:col-span-2 lg:col-span-4" />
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
