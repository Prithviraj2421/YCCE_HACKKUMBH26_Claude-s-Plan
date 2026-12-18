import { useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeElements } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import * as THREE from 'three'
import { buildIcosphereArrays } from './hero/icosphere'
import { GLOW_FRAG, GLOW_VERT, SPECIMEN_FRAG, SPECIMEN_VERT } from './hero/shaders'
import { ArmillaryRing, type RingSpec } from './hero/ArmillaryRing'

export type SpecimenQuality = 'low' | 'mid' | 'high'

/**
 * Tunable look of the specimen. Colours follow the light "printed on paper"
 * theme: pale paper-stock body, ink contour lines, bronze accent.
 */
export const SPECIMEN_PARAMS = {
  radius: 1.08,
  /** displacement amplitude relative to radius */
  amplitude: 0.13,
  /** spatial frequency of the noise field */
  frequency: 1.35,
  /** noise evolution speed (field units / s) */
  timeSpeed: 0.055,
  /** iso-contour levels per unit of displacement height (at rest) */
  contourDensity: 7.5,
  /** extra contour density at full push-in (multiplier added) */
  contourDensityPush: 2.6,
  lineAlpha: 0.95,
  rimStrength: 0.5,
  /** icosphere subdivision per quality tier (tris = 20 * (d+1)^2) */
  detail: { low: 22, mid: 44, high: 64 } as Record<SpecimenQuality, number>,
  colors: {
    /** paper stock, a touch darker/cooler than the page (#F5F3EE) */
    body: '#e9e6de',
    /** ink */
    line: '#16181a',
    /** soft darker, faintly bronze edge (replaces the bright fresnel) */
    rim: '#a39780',
    accent: '#8c6d32',
    /** halo: a light warm shadow behind the core (normal-blended) */
    glow: '#6b6355',
  },
  /** view-space key light direction (upper left, slightly front) */
  light: [-0.55, 0.65, 0.55] as [number, number, number],
  glow: { size: 6.4, opacity: 0.1 },
  /** slow precession of the whole armillary (rad/s) */
  armillaryPrecession: 0.018,
  rings: [
    { radius: 1.62, tilt: [1.2, 0.18, 0], color: '#8c6d32', opacity: 0.7, speed: 0.045, beadSpeed: 0.11, ticks: 180, spread: 0.85 },
    { radius: 1.86, tilt: [0.32, 0.95, 0.2], color: '#16181a', opacity: 0.22, speed: -0.03, beadSpeed: -0.08, ticks: 240, spread: 1.25 },
    { radius: 2.12, tilt: [-0.62, -0.42, 1.1], color: '#16181a', opacity: 0.14, speed: 0.02, beadSpeed: 0.06, ticks: 300, spread: 1.7 },
  ] as RingSpec[],
}

export type ScientificSpecimenProps = {
  /** 0..1 scroll push-in. Use for static or React-driven progress. */
  progress?: number
  /**
   * Alternative to `progress` for per-frame driven values (no re-renders).
   * When provided it takes precedence.
   */
  progressRef?: { current: number }
  /** Overall brightness of lines/rim/glow, 0..1+. Default 1. */
  intensity?: number
  quality?: SpecimenQuality
  /** Nearly static surface, frozen rings. */
  reduced?: boolean
  /** Hide the armillary rings (e.g. for tiny thumbnails). */
  rings?: boolean
} & Omit<ThreeElements['group'], 'children' | 'ref'>

/**
 * Indexed unit icosphere (no uv/normal; the shader derives both).
 * Built with a fast generator (see hero/icosphere.ts) and cached for the page's lifetime: the hero and the closing scene share it
 * (three.js keeps separate GPU buffers per renderer automatically).
 */
const icosphereCache = new Map<number, THREE.BufferGeometry>()
function useIcosphere(detail: number) {
  return useMemo(() => {
    const cached = icosphereCache.get(detail)
    if (cached) return cached
    const { positions, indices } = buildIcosphereArrays(detail)
    const merged = new THREE.BufferGeometry()
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    merged.setIndex(new THREE.BufferAttribute(indices, 1))
    merged.computeBoundingSphere()
    if (merged.boundingSphere) merged.boundingSphere.radius = 1.6
    icosphereCache.set(detail, merged)
    return merged
  }, [detail])
}

/**
 * "Specimen 001": a slowly evolving topological surface drawn with
 * topographic iso-contours, ringed by a precision armillary and a soft halo.
 * Self-contained R3F group — camera control lives in CameraController.
 */
export function ScientificSpecimen({
  progress = 0,
  progressRef,
  intensity = 1,
  quality = 'mid',
  reduced = false,
  rings = true,
  ...group
}: ScientificSpecimenProps) {
  const P = SPECIMEN_PARAMS
  const geometry = useIcosphere(P.detail[quality])
  const smooth = useRef(progressRef?.current ?? progress)
  const propProgress = useRef(progress)
  propProgress.current = progress
  const armillary = useRef<THREE.Group>(null)
  const core = useRef<THREE.Group>(null)

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SPECIMEN_VERT,
        fragmentShader: SPECIMEN_FRAG,
        uniforms: {
          uTime: { value: Math.random() * 40 },
          uAmp: { value: P.amplitude },
          uFreq: { value: P.frequency },
          uRadius: { value: P.radius },
          uBody: { value: new THREE.Color(P.colors.body) },
          uLine: { value: new THREE.Color(P.colors.line) },
          uRim: { value: new THREE.Color(P.colors.rim) },
          uAccent: { value: new THREE.Color(P.colors.accent) },
          uLight: { value: new THREE.Vector3(...P.light).normalize() },
          uDensity: { value: P.contourDensity },
          uLineAlpha: { value: P.lineAlpha },
          uRimStrength: { value: P.rimStrength },
          uFade: { value: 1 },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const glow = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: GLOW_VERT,
        fragmentShader: GLOW_FRAG,
        uniforms: { uColor: { value: new THREE.Color(P.colors.glow) }, uOpacity: { value: P.glow.opacity } },
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const plane = useMemo(() => new THREE.PlaneGeometry(1, 1), [])
  useEffect(
    () => () => {
      material.dispose()
      glow.dispose()
      plane.dispose()
    },
    [material, glow, plane],
  )

  const timeScale = reduced ? 0.06 : 1

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const target = progressRef ? progressRef.current : propProgress.current
    smooth.current += (target - smooth.current) * (1 - Math.exp(-dt * 5))
    const p = smooth.current
    const u = material.uniforms
    u.uTime.value += dt * P.timeSpeed * timeScale
    u.uDensity.value = P.contourDensity * (1 + P.contourDensityPush * p * p)
    u.uLineAlpha.value = P.lineAlpha * intensity
    u.uRimStrength.value = P.rimStrength * intensity * (1 - p * 0.5)
    glow.uniforms.uOpacity.value = P.glow.opacity * intensity * (1 - p * 0.7)
    if (core.current && !reduced) core.current.rotation.y += dt * 0.025
    if (armillary.current && !reduced) {
      armillary.current.rotation.y += dt * P.armillaryPrecession
      armillary.current.rotation.x = Math.sin(u.uTime.value * 1.3) * 0.04
    }
  })

  return (
    <group {...group}>
      <Billboard>
        <mesh geometry={plane} material={glow} scale={P.glow.size} position={[0, 0, -0.4]} renderOrder={-1} />
      </Billboard>
      <group ref={core}>
        <mesh geometry={geometry} material={material} />
      </group>
      {rings && (
        <group ref={armillary}>
          {P.rings.map((r, i) => (
            <ArmillaryRing key={i} {...r} progress={smooth} timeScale={reduced ? 0 : 1} />
          ))}
        </group>
      )}
    </group>
  )
}
