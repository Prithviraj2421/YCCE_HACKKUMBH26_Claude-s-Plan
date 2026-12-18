import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { brand, sectionIds } from '@/config/brand'
import { Button } from '@/components/ui'
import { MaskedLines, Reveal } from '@/components/motion'
import { useDeviceTier, usePrefersReducedMotion } from '@/hooks'
import { LazyCanvas } from '@/components/three/LazyCanvas'
import { ScientificSpecimen } from '@/components/three/ScientificSpecimen'

/**
 * 08 — Closing. Returns to the hero's specimen: calm, fixed camera with a
 * slow drift, one sentence, one action.
 */
export default function FinalCTA() {
  const reduced = usePrefersReducedMotion()
  const tier = useDeviceTier()

  return (
    <section
      id={sectionIds.closing}
      aria-label="Begin"
      className="relative isolate flex min-h-[100svh] flex-col overflow-hidden border-t border-hairline"
    >
      <div aria-hidden className="absolute inset-0 -z-10">
        <LazyCanvas className="absolute inset-0" camera={{ position: [0, 0.2, 7.4], fov: 34, near: 0.1, far: 60 }}>
          <DriftRig reduced={reduced} />
          <ScientificSpecimen position={[0, -0.95, 0]} intensity={0.85} quality={tier} reduced={reduced} progress={0.15} />
        </LazyCanvas>
        {/* fade the specimen into the void at the edges so text stays legible */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_62%,transparent_0%,transparent_38%,var(--color-obsidian)_78%)]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[42%] bg-gradient-to-b from-obsidian via-obsidian/70 to-transparent" />
      </div>

      <div className="flex flex-1 flex-col items-center px-6 pt-[16vh] text-center md:pt-[18vh]">
        <Reveal>
          <p className="annot text-accent">{brand.closingKicker}</p>
        </Reveal>
        <h2 className="mt-7 font-serif text-headline text-porcelain">
          <MaskedLines lines={[...brand.closingHeadline]} delay={0.1} />
        </h2>
        <Reveal delay={0.45} className="mt-11">
          <Button arrow href={brand.studioHref}>
            {brand.primaryCta}
          </Button>
        </Reveal>
      </div>

      <MeasureBar />
    </section>
  )
}

/** Fixed camera with a very slow, decelerated drift. No input, no rerenders. */
function DriftRig({ reduced }: { reduced: boolean }) {
  const camera = useThree((s) => s.camera)
  const t = useRef(0)
  useFrame((_, dt) => {
    if (!reduced) t.current += Math.min(dt, 0.05)
    const k = t.current
    camera.position.set(Math.sin(k * 0.06) * 0.45, 0.2 + Math.sin(k * 0.041) * 0.14, 7.4 + Math.sin(k * 0.033) * 0.2)
    camera.lookAt(0, -0.55, 0)
  })
  return null
}

/** Measurement ticks along the bottom edge, with a few mono readings. */
function MeasureBar() {
  const marks = ['0.00', '0.25', '0.50', '0.75', '1.00']
  return (
    <div aria-hidden className="relative px-6 pb-6 md:px-10 lg:px-14">
      <div className="mb-3 flex justify-between font-mono text-[0.5625rem] uppercase tracking-[0.14em] text-ash">
        <span>{brand.name} · specimen 001</span>
        <span className="hidden sm:inline">end of transmission</span>
        <span>{brand.project.event}</span>
      </div>
      <div className="relative">
        <div className="ticks opacity-80" />
        <div className="absolute inset-x-0 top-0 flex justify-between">
          {marks.map((m) => (
            <span key={m} className="h-3 w-px bg-stone/40" />
          ))}
        </div>
        <div className="mt-3 flex justify-between font-mono text-[0.5625rem] tabular-nums text-ash/70">
          {marks.map((m) => (
            <span key={m}>{m}</span>
          ))}
        </div>
      </div>
    </div>
  )
}
