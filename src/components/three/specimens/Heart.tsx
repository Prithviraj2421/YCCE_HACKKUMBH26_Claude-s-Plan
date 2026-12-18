import { useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import type { Group, Mesh } from 'three'
import { heartParts, type HeartPart } from '@/data/heart'
import { HEART_OFFSET, HEART_PARTS, buildPartGeometry, type PartSpec } from './heartGeometry'
import {
  PALETTE,
  createOutlineMaterial,
  createTissueMaterial,
  damp,
  setCursor,
  smoothstep,
} from './specimenMaterials'
import { HeartFlow } from './HeartFlow'
import { HeartLabels } from './HeartLabels'

export type HeartProps = {
  selected?: HeartPart | null
  hovered?: HeartPart | null
  onSelect?: (p: HeartPart) => void
  onHover?: (p: HeartPart | null) => void
  /** beats per minute; default 64; 0 = still */
  bpm?: number
  /** 0 = flattened textbook illustration, 1 = full 3D specimen */
  depth?: number
  /** animated flow markers along the circulation */
  showFlow?: boolean
  /** mono leader-line annotations */
  showLabels?: boolean
  /** when true and `selected` is set, other parts fade back */
  isolate?: boolean
  /** pointer select / hover; default true */
  interactive?: boolean
}

const FLAT_Z = 0.04
const ISOLATE_OPACITY = 0.12

/** Smooth contraction bump inside [a, b] of the cardiac cycle (0..1). */
function bump(t: number, a: number, b: number) {
  if (t < a || t > b) return 0
  const x = (t - a) / (b - a)
  // fast rise, slower relaxation
  return Math.sin(Math.PI * Math.pow(x, 0.7)) ** 2
}

type PartRuntime = {
  spec: PartSpec
  visual: ReturnType<typeof buildPartGeometry>['visual']
  hit: ReturnType<typeof buildPartGeometry>['hit']
  tissue: ReturnType<typeof createTissueMaterial>
  outline: ReturnType<typeof createOutlineMaterial>
  /** smoothed state */
  highlight: number
  opacity: number
}

const noRaycast = () => null

export function Heart({
  selected = null,
  hovered = null,
  onSelect,
  onHover,
  bpm = 64,
  depth = 1,
  showFlow = false,
  showLabels = false,
  isolate = false,
  interactive = true,
}: HeartProps) {
  const rootRef = useRef<Group>(null)
  const pivotRefs = useRef<(Group | null)[]>([])
  const tissueRefs = useRef<(Mesh | null)[]>([])
  const outlineRefs = useRef<(Mesh | null)[]>([])
  const phase = useRef(0)
  const depthSmooth = useRef(depth)
  const flatRef = useRef(1 - smoothstep(0, 0.7, depth))

  const parts = useMemo<PartRuntime[]>(
    () =>
      HEART_PARTS.map((spec) => {
        const { visual, hit } = buildPartGeometry(spec)
        return {
          spec,
          visual,
          hit,
          tissue: createTissueMaterial(spec.color, { doubleSide: spec.shape.kind === 'vessel' }),
          outline: createOutlineMaterial(spec.shape.kind === 'vessel' ? 0.014 : 0.018),
          highlight: 0,
          opacity: 1,
        }
      }),
    [],
  )

  useEffect(
    () => () => {
      for (const p of parts) {
        p.visual.dispose()
        p.hit.dispose()
        p.tissue.material.dispose()
        p.outline.material.dispose()
      }
    },
    [parts],
  )

  // reset the cursor if we unmount while hovering
  useEffect(() => () => setCursor('auto'), [])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    phase.current = (phase.current + (dt * Math.max(0, bpm)) / 60) % 1
    const t = phase.current
    const atrial = bpm > 0 ? bump(t, 0.0, 0.17) : 0
    const ventricular = bpm > 0 ? bump(t, 0.2, 0.52) : 0
    const arterial = bpm > 0 ? bump(t, 0.24, 0.6) : 0

    depthSmooth.current = damp(depthSmooth.current, Math.min(1, Math.max(0, depth)), 4, dt)
    const d = depthSmooth.current
    const eased = d * d * (3 - 2 * d)
    const flat = 1 - smoothstep(0.0, 0.72, d)
    flatRef.current = flat
    if (rootRef.current) rootRef.current.scale.z = FLAT_Z + (1 - FLAT_Z) * eased

    const isolating = isolate && selected !== null
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]
      const part = p.spec.part
      const targetHi = part === selected ? 1 : part === hovered ? 0.45 : 0
      const targetOp = isolating && part !== selected ? ISOLATE_OPACITY : 1
      p.highlight = damp(p.highlight, targetHi, 7, dt)
      p.opacity = damp(p.opacity, targetOp, 5, dt)

      const pivot = pivotRefs.current[i]
      if (pivot) {
        let s = 1
        if (p.spec.beat === 'atrium') s = 1 - 0.055 * atrial
        else if (p.spec.beat === 'ventricle') s = 1 - 0.065 * ventricular + 0.012 * atrial
        else if (p.spec.beat === 'artery') s = 1 + 0.035 * arterial
        else s = 1 - 0.015 * atrial
        pivot.scale.setScalar(s)
      }

      const tu = p.tissue.uniforms
      tu.uFlat.value = flat
      tu.uHighlight.value = p.highlight
      const m = p.tissue.material
      m.opacity = p.opacity
      const translucent = p.opacity < 0.995
      m.transparent = translucent
      m.depthWrite = p.opacity > 0.5

      const om = p.outline.material
      const outlineOpacity = flat * 0.9 * p.opacity
      om.opacity = outlineOpacity
      om.color.set(p.highlight > 0.5 ? PALETTE.accent : PALETTE.porcelain)
      const outline = outlineRefs.current[i]
      if (outline) outline.visible = outlineOpacity > 0.01
    }
  })

  const handleOver = (part: HeartPart) => (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return
    e.stopPropagation()
    setCursor('pointer')
    onHover?.(part)
  }
  const handleOut = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return
    e.stopPropagation()
    setCursor('auto')
    onHover?.(null)
  }
  const handleClick = (part: HeartPart) => (e: ThreeEvent<MouseEvent>) => {
    if (!interactive) return
    e.stopPropagation()
    onSelect?.(part)
  }

  return (
    <group ref={rootRef} name="heart-specimen">
      <group position={HEART_OFFSET}>
        {parts.map((p, i) => (
          <group
            key={p.spec.part}
            position={p.spec.center}
            ref={(el) => {
              pivotRefs.current[i] = el
            }}
          >
            <mesh
              geometry={p.visual}
              material={p.tissue.material}
              raycast={noRaycast}
              ref={(el) => {
                tissueRefs.current[i] = el
              }}
            />
            <mesh
              geometry={p.visual}
              material={p.outline.material}
              raycast={noRaycast}
              renderOrder={-1}
              ref={(el) => {
                outlineRefs.current[i] = el
              }}
            />
            {/* invisible hit proxy: low-poly, padded for thin vessels; never rendered */}
            <mesh
              geometry={p.hit}
              visible={false}
              name={`hit-${p.spec.part}`}
              userData={{ part: p.spec.part, label: heartParts[p.spec.part].label }}
              onPointerOver={interactive ? handleOver(p.spec.part) : undefined}
              onPointerOut={interactive ? handleOut : undefined}
              onClick={interactive ? handleClick(p.spec.part) : undefined}
            />
          </group>
        ))}
        {showFlow && <HeartFlow bpm={bpm} />}
        {showLabels && <HeartLabels selected={selected} hovered={hovered} isolate={isolate} />}
      </group>
    </group>
  )
}
