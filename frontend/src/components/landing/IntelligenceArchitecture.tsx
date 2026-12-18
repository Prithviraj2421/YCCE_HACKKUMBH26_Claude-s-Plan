import { useCallback, useEffect, useState } from 'react'
import { Container, SectionHeading } from '@/components/ui'
import { Reveal } from '@/components/motion'
import { useInView, useMediaQuery, usePrefersReducedMotion } from '@/hooks'
import { sectionIds } from '@/config/brand'
import { archCopy, archRequests, type ArchModuleId } from '@/data/architecture'
import { useRoutePlayer } from './architecture/useRoutePlayer'
import { ArchitectureDiagram } from './architecture/ArchitectureDiagram'
import { RequestSelector } from './architecture/RequestSelector'
import { TraceLog } from './architecture/TraceLog'
import { RouteSequence } from './architecture/RouteSequence'
import { ModuleInspector } from './architecture/ModuleInspector'
import { StatusTag } from './architecture/StatusTag'

/**
 * 06 — Intelligence architecture.
 * A proposed, MCP-inspired modular design shown as a technical drawing (SVG +
 * DOM, no WebGL). Selecting a request routes a scripted call trace through
 * the modules it needs.
 */
export default function IntelligenceArchitecture() {
  const reduced = usePrefersReducedMotion()
  const wide = useMediaQuery('(min-width: 768px)')
  const player = useRoutePlayer(reduced)
  const [hovered, setHovered] = useState<ArchModuleId | null>(null)
  const [pinned, setPinned] = useState<ArchModuleId | null>(null)
  const [stageRef, inView] = useInView<HTMLDivElement>({ threshold: 0.35, once: true })

  // First time the diagram is in view, route the first request once.
  const { play, request } = player
  useEffect(() => {
    if (inView && !request) play(archRequests[0].id)
  }, [inView])

  const onInspect = useCallback((id: ArchModuleId | null) => setHovered(id), [])
  const onPin = useCallback((id: ArchModuleId) => setPinned((p) => (p === id ? null : id)), [])
  const replay = useCallback(() => request && play(request.id), [request, play])

  return (
    <section
      id={sectionIds.architecture}
      aria-label="How it works — intelligence architecture"
      className="relative border-t border-hairline py-28 md:py-40"
    >
      <Container>
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-end">
          <SectionHeading
            className="lg:col-span-7"
            index={archCopy.index}
            eyebrow={archCopy.eyebrow}
            title={
              <>
                The tutor doesn’t just answer.
                <br />
                It <em>orchestrates.</em>
              </>
            }
            lede={archCopy.lede}
          />
          <Reveal className="lg:col-span-5 lg:pl-8" delay={0.1}>
            <aside aria-label="Architecture status" className="border-l border-hairline pl-6">
              <div className="flex items-center gap-3">
                <span className="annot text-porcelain">{archCopy.proposedTitle}</span>
                <span className="h-px w-6 bg-hairline" />
                <StatusTag status="proposed" />
              </div>
              <p className="mt-3 text-[0.95rem] leading-relaxed text-stone">{archCopy.proposedNote}</p>
              <p className="mt-4 font-mono text-[0.6875rem] leading-relaxed text-ash">
                <span className="text-accent/80">note · </span>
                {archCopy.mcpNote}
              </p>
            </aside>
          </Reveal>
        </div>

        <Reveal className="mt-16 md:mt-24">
          <RequestSelector player={player} reduced={reduced} />
        </Reveal>

        <div ref={stageRef} className="mt-10 md:mt-14">
          {wide ? (
            <div className="grid grid-cols-1 gap-10 xl:grid-cols-12 xl:gap-0">
              <Reveal className="flex flex-col gap-6 xl:col-span-8 xl:pr-10">
                <ArchitectureDiagram
                  player={player}
                  reduced={reduced}
                  inspect={hovered ?? pinned}
                  onInspect={onInspect}
                  onPin={onPin}
                />
                <ModuleInspector id={hovered ?? pinned} />
              </Reveal>
              <Reveal className="xl:col-span-4" delay={0.12}>
                <TraceLog player={player} onReplay={replay} />
              </Reveal>
            </div>
          ) : (
            <RouteSequence player={player} />
          )}
        </div>
      </Container>
    </section>
  )
}
