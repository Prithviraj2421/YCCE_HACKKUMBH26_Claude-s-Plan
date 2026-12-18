/**
 * CinematicScene — the hero's WebGL stage ("The Specimen").
 *
 * Tunable parameters live in HERO_PARAMS below:
 *   camera.*      fov, resting distance, push-in end distance, breathing dolly
 *                 (driftAmp/driftSpeed), micro orbit (orbitAmp/orbitSpeed),
 *                 pointer parallax strength and smoothing (damping).
 *   layout.*      where the specimen sits: right of centre on desktop,
 *                 centred/smaller (behind the copy) on mobile.
 *   fog           exponential fog density towards the paper colour.
 *   background    paper colour (matches --color-obsidian, now #F5F3EE). Used
 *                 as the fog colour only: the canvas itself is transparent so
 *                 the section's paper shows through without a seam.
 *   grid.*        the plotted coordinate plane far below (y, spacing, opacity).
 *   specimen      = SPECIMEN_PARAMS (ScientificSpecimen.tsx): noise amplitude,
 *                 frequency, evolution speed, contour density (+ push-in
 *                 density), colours, glow, ring radii / tilts / speeds / ticks.
 *
 * The canvas is created through LazyCanvas, so it pauses (frameloop "never")
 * once the hero's sticky stage leaves the viewport and unmounts when far away.
 */
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { LazyCanvas } from './LazyCanvas'
import { CameraController, type CameraRig } from './CameraController'
import { ScientificSpecimen, SPECIMEN_PARAMS, type SpecimenQuality } from './ScientificSpecimen'
import { CoordinatePlane } from './hero/CoordinatePlane'
import { SceneAnnotations } from './hero/SceneAnnotations'
import { useDeviceTier, useMediaQuery } from '@/hooks'

const desktopRig: CameraRig = {
  distance: 9.4,
  endDistance: 2.55,
  elevation: 0.55,
  driftAmp: 0.32,
  driftSpeed: 0.16,
  orbitAmp: 0.11,
  orbitSpeed: 0.055,
  parallax: 0.55,
  damping: 2.4,
}

export const HERO_PARAMS = {
  camera: {
    fov: 30,
    desktop: desktopRig,
    mobile: { ...desktopRig, distance: 13.2, endDistance: 2.2, elevation: 0.4, parallax: 0 } satisfies CameraRig,
  },
  layout: {
    desktop: { focus: [1.55, 0.05, 0] as [number, number, number], rest: [0.1, 0, 0] as [number, number, number], scale: 1 },
    mobile: { focus: [0, 0.95, 0] as [number, number, number], rest: [0, 0.2, 0] as [number, number, number], scale: 0.78 },
  },
  background: '#f5f3ee',
  fog: 0.062,
  grid: { y: -2.55, spacing: 0.42, extent: 18, opacity: 0.4 },
  specimen: SPECIMEN_PARAMS,
} as const

/** Calls `onReady` once, after the first frame has actually rendered. */
function FirstFrame({ onReady }: { onReady?: () => void }) {
  const done = useRef(false)
  useFrame(() => {
    if (done.current) return
    done.current = true
    requestAnimationFrame(() => onReady?.())
  })
  return null
}

export type CinematicSceneProps = {
  /** 0..1 scroll progress through the hero, mutated by the section. */
  progressRef: { current: number }
  reduced?: boolean
  isDesktop?: boolean
  onReady?: () => void
  className?: string
}

export function CinematicScene({ progressRef, reduced = false, isDesktop = true, onReady, className }: CinematicSceneProps) {
  // annotation labels need room beside the specimen
  const wideEnough = useMediaQuery('(min-width: 1200px)')
  const tier = useDeviceTier()
  const quality: SpecimenQuality = isDesktop ? tier : 'low'
  const layout = isDesktop ? HERO_PARAMS.layout.desktop : HERO_PARAMS.layout.mobile
  const rig = isDesktop ? HERO_PARAMS.camera.desktop : HERO_PARAMS.camera.mobile
  // the push-in must end at the same distance from a scaled-down specimen
  const scaledRig: CameraRig = { ...rig, endDistance: rig.endDistance * layout.scale }

  return (
    <LazyCanvas
      className={className}
      mountMargin="600px"
      camera={{ fov: HERO_PARAMS.camera.fov, near: 0.05, far: 60, position: [0, rig.elevation, rig.distance] }}
    >
      <fogExp2 attach="fog" args={[HERO_PARAMS.background, HERO_PARAMS.fog]} />
      <FirstFrame onReady={onReady} />
      <CameraController
        rig={scaledRig}
        restTarget={layout.rest}
        focus={layout.focus}
        progressRef={progressRef}
        reduced={reduced}
        parallax={isDesktop}
      />
      <ScientificSpecimen
        position={layout.focus}
        scale={layout.scale}
        progressRef={reduced ? undefined : progressRef}
        quality={quality}
        reduced={reduced}
      />
      <CoordinatePlane
        y={HERO_PARAMS.grid.y}
        center={layout.focus}
        spacing={tier === 'low' ? HERO_PARAMS.grid.spacing * 1.35 : HERO_PARAMS.grid.spacing}
        extent={HERO_PARAMS.grid.extent}
        opacity={HERO_PARAMS.grid.opacity}
        progressRef={reduced ? undefined : progressRef}
      />
      {isDesktop && wideEnough && (
        <group position={layout.focus}>
          <SceneAnnotations progressRef={progressRef} radius={SPECIMEN_PARAMS.radius} reduced={reduced} />
        </group>
      )}
    </LazyCanvas>
  )
}
