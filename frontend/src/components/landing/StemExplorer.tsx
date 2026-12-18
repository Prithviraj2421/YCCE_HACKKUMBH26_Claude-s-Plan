import { useCallback, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { sectionIds } from '@/config/brand'
import { Container, DemoBadge, SectionHeading } from '@/components/ui'
import { EASE, Reveal } from '@/components/motion'
import { LazyCanvas } from '@/components/three/LazyCanvas'
import type { MoleculeId, SurfaceFn } from '@/components/three/specimens'
import { hasWebGL, useMediaQuery, usePrefersReducedMotion } from '@/hooks'
import { stemDomains, stemFootnote, type StemDomainId } from '@/data/stem'
import { StemStage } from './stem/StemStage'
import { DomainTabs, PANEL_ID, tabId } from './stem/DomainTabs'
import { DomainControls } from './stem/DomainControls'

/** Section 03 — one stage, four disciplines, one visual language. */
export default function StemExplorer() {
  const reduced = usePrefersReducedMotion()
  const mobile = !useMediaQuery('(min-width: 768px)')

  const [domain, setDomain] = useState<StemDomainId>('science')
  const [molecule, setMolecule] = useState<MoleculeId>('caffeine')
  const [atom, setAtom] = useState<number | null>(null)
  const [gearSpeed, setGearSpeed] = useState(reduced ? 0 : 1)
  const [exploded, setExploded] = useState(0)
  const [surface, setSurface] = useState<SurfaceFn>('ripple')

  const onAtomSelect = useCallback((i: number) => setAtom((cur) => (cur === i ? null : i)), [])
  const active = stemDomains.find((d) => d.id === domain) ?? stemDomains[0]

  return (
    <section id={sectionIds.stem} aria-label="Explore STEM" className="relative py-28 md:py-40">
      <Container>
        <div className="grid gap-10 md:grid-cols-12 md:items-end">
          <SectionHeading
            className="md:col-span-8"
            index="03"
            eyebrow="Across STEM"
            title={
              <>
                One visual language
                <br />
                for <em>every</em> discipline.
              </>
            }
          />
          <Reveal className="md:col-span-4" delay={0.1}>
            <p className="max-w-[40ch] text-[1.02rem] leading-relaxed text-stone">
              A molecule, an algorithm, a gear train, a surface. The same calm instrument for each: something to turn
              over, take apart and question.
            </p>
          </Reveal>
        </div>

        <Reveal className="mt-16 md:mt-24" delay={0.05}>
          <DomainTabs domains={stemDomains} active={domain} onChange={setDomain} reduced={reduced} />
        </Reveal>

        <div id={PANEL_ID} role="tabpanel" aria-labelledby={tabId(domain)} className="mt-8 md:mt-10">
          {/* ---------------------------------------------------------- stage */}
          <div className="relative h-[62vh] min-h-[380px] overflow-hidden md:h-[75vh] md:min-h-[560px]">
            <StageFrame />
            <LazyCanvas
              camera={{ position: [0, 1.5, 5.4], fov: 38, near: 0.1, far: 50 }}
              fallback={<StageFallback />}
            >
              <StemStage
                domain={domain}
                molecule={molecule}
                atom={atom}
                onAtomSelect={onAtomSelect}
                gearSpeed={gearSpeed}
                exploded={exploded}
                surface={surface}
                reduced={reduced}
                mobile={mobile}
              />
            </LazyCanvas>

            {/* dissolve veil keyed to the domain swap */}
            {!reduced && (
              <motion.div
                key={domain}
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,var(--color-obsidian)_70%)]"
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.9, 0] }}
                transition={{ duration: 0.9, ease: EASE, times: [0, 0.42, 1] }}
              />
            )}

            {/* corner annotations */}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 p-4 md:p-6">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={domain}
                  initial={{ opacity: 0, y: reduced ? 0 : 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: reduced ? 0 : -6 }}
                  transition={{ duration: reduced ? 0.2 : 0.5, ease: EASE }}
                  className="flex flex-col gap-1.5"
                >
                  <span className="annot">
                    <span className="text-accent">{active.index}</span>
                    <span className="mx-2 text-ash">/</span>
                    {active.name}
                  </span>
                  <span className="font-serif text-[1.35rem] leading-tight text-porcelain md:text-[1.6rem]">
                    {active.specimen}
                  </span>
                </motion.div>
              </AnimatePresence>
              <DemoBadge className="hidden shrink-0 sm:inline-flex">Prototype model · rendered in-browser</DemoBadge>
            </div>

            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-6 p-4 md:p-6">
              <p className="annot max-w-[52ch] normal-case tracking-[0.04em] text-stone" aria-live="polite">
                {active.caption}
              </p>
              <span className="annot hidden shrink-0 text-ash md:block">Drag to rotate</span>
            </div>
          </div>

          {/* --------------------------------------------------- instruments */}
          <div className="mt-6 flex min-h-[64px] items-center border-b border-hairline pb-6 md:mt-8 md:pb-8">
            <DomainControls
              domain={domain}
              molecule={molecule}
              onMolecule={setMolecule}
              atom={atom}
              onAtom={setAtom}
              gearSpeed={gearSpeed}
              onGearSpeed={setGearSpeed}
              exploded={exploded}
              onExploded={setExploded}
              surface={surface}
              onSurface={setSurface}
            />
          </div>

          {/* ------------------------------------------------- topics + note */}
          <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-baseline md:justify-between">
            <p className="text-[0.9rem] text-stone">
              <span className="annot mr-3 text-ash">Example topics</span>
              {active.topics.join(' · ')}
            </p>
            <p className="annot text-ash">
              <span className="mr-2 text-accent-dim">*</span>
              {stemFootnote}
            </p>
          </div>
        </div>
        <DemoBadge className="mt-6 max-w-full sm:hidden">Prototype model · rendered in-browser</DemoBadge>
      </Container>
    </section>
  )
}

/** Hairline frame with measurement ticks — the specimen case. */
function StageFrame() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_55%,color-mix(in_oklab,var(--color-graphite)_70%,transparent)_0%,transparent_65%)]" />
      <div className="ticks absolute inset-x-0 top-0 opacity-60" />
      <div className="ticks absolute inset-x-0 bottom-0 rotate-180 opacity-60" />
      <div className="absolute left-1/2 top-1/2 h-px w-6 -translate-x-1/2 bg-hairline" />
      <div className="absolute left-1/2 top-1/2 h-6 w-px -translate-y-1/2 bg-hairline" />
    </div>
  )
}

function StageFallback() {
  // LazyCanvas also shows the fallback before the canvas mounts; stay empty then.
  if (typeof window === 'undefined' || hasWebGL()) return null
  return (
    <div className="absolute inset-0 grid place-items-center">
      <p className="annot max-w-[36ch] text-center leading-relaxed">
        3D stage unavailable on this device. The descriptions and example topics below still apply.
      </p>
    </div>
  )
}
