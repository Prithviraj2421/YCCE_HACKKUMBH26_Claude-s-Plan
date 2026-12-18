import { useState } from 'react'
import { OrbitControls } from '@react-three/drei'
import { LazyCanvas } from '@/components/three/LazyCanvas'
import { Heart, SceneLighting } from '@/components/three/specimens'
import { Chip, cx } from '@/components/ui'
import { heartPartOrder, heartParts, type HeartPart } from '@/data/heart'
import { capabilities } from '@/data/capabilities'
import { usePrefersReducedMotion, useMediaQuery } from '@/hooks'
import { Cell } from './Cell'

/** Static stand-in while the canvas is not mounted or WebGL is missing. */
function HeartFallback({ selected }: { selected: HeartPart }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-center">
      <span className="annot">Specimen · {heartParts[selected].code}</span>
      <span className="font-serif text-2xl text-porcelain">{heartParts[selected].label}</span>
      <span className="max-w-[30ch] text-sm text-stone">{heartParts[selected].summary}</span>
    </div>
  )
}

export function HeartCell({
  selected,
  onSelect,
  className,
}: {
  selected: HeartPart
  onSelect: (p: HeartPart) => void
  className?: string
}) {
  const reduced = usePrefersReducedMotion()
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const [rotate, setRotate] = useState(!reduced)
  const [isolate, setIsolate] = useState(false)
  const [labels, setLabels] = useState(true)
  const [hovered, setHovered] = useState<HeartPart | null>(null)

  return (
    <Cell meta={capabilities.explore} className={className}>
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* stage */}
        <div className="relative h-[360px] w-full md:h-[480px] lg:h-[560px]">
          <div aria-hidden className="ticks absolute inset-x-0 top-0 opacity-60" />
          <div aria-hidden className="ticks absolute inset-x-0 bottom-0 rotate-180 opacity-60" />
          <span aria-hidden className="annot absolute left-0 top-4 text-ash">
            Fig. 4.1 — Cor humanum, anterior view
          </span>
          <span aria-hidden className="annot absolute bottom-4 right-0 text-ash">
            {isDesktop ? 'Drag to orbit' : 'Use the controls below'}
          </span>
          <LazyCanvas
            className="absolute inset-0"
            camera={{ position: [0, 0.1, 7.4], fov: 32 }}
            fallback={<HeartFallback selected={selected} />}
            aria-label={`Interactive 3D heart. Selected: ${heartParts[selected].label}`}
          >
            <SceneLighting />
            <Heart
              selected={selected}
              hovered={hovered}
              onSelect={onSelect}
              onHover={setHovered}
              bpm={reduced ? 0 : 64}
              showLabels={labels}
              isolate={isolate}
            />
            <OrbitControls
              makeDefault
              enabled={isDesktop}
              enablePan={false}
              enableZoom={false}
              enableDamping
              dampingFactor={0.08}
              autoRotate={rotate && !reduced}
              autoRotateSpeed={0.7}
              minPolarAngle={Math.PI * 0.25}
              maxPolarAngle={Math.PI * 0.75}
            />
          </LazyCanvas>
        </div>

        {/* view controls */}
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-hairline pt-5">
          <span className="annot mr-2">View</span>
          <Chip active={rotate && !reduced} disabled={reduced} onClick={() => setRotate((v) => !v)} title={reduced ? 'Disabled: reduced motion' : undefined}>
            Rotate
          </Chip>
          <Chip active={isolate} onClick={() => setIsolate((v) => !v)}>
            Isolate
          </Chip>
          <Chip active={labels} onClick={() => setLabels((v) => !v)}>
            Labels
          </Chip>
        </div>

        {/* keyboard / touch selection list (mirrors 3D picking) */}
        <div className="mt-4 flex flex-col gap-3">
          <span id="cap-heart-parts" className="annot">
            Structure
          </span>
          <div role="group" aria-labelledby="cap-heart-parts" className="flex flex-wrap gap-1.5">
            {heartPartOrder.map((p) => {
              const info = heartParts[p]
              const active = p === selected
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${info.code} ${info.label}`}
                  onClick={() => onSelect(p)}
                  onMouseEnter={() => setHovered(p)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(p)}
                  onBlur={() => setHovered(null)}
                  className={cx(
                    'flex h-8 items-center gap-2 rounded-full border px-3 text-[0.78rem] transition-colors duration-300',
                    active
                      ? 'border-accent/60 bg-accent/10 text-porcelain'
                      : 'border-hairline text-stone hover:border-stone/50 hover:text-porcelain',
                  )}
                >
                  <span className={cx('font-mono text-[0.625rem] tracking-[0.12em]', active ? 'text-accent' : 'text-ash')}>
                    {info.code}
                  </span>
                  <span className="hidden sm:inline">{info.label}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </Cell>
  )
}
