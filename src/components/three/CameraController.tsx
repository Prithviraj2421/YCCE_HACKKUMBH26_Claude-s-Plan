import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { usePointerRef } from '@/hooks'

export type CameraRig = {
  /** Resting distance from the look target. */
  distance: number
  /** Distance from the specimen centre at full push-in. */
  endDistance: number
  /** Resting camera height above the look target. */
  elevation: number
  /** Breathing dolly amplitude (world units) and speed (rad/s). */
  driftAmp: number
  driftSpeed: number
  /** Slow orbit amplitude (rad) and speed (rad/s). */
  orbitAmp: number
  orbitSpeed: number
  /** Pointer parallax amplitude (rad of orbit / world units of height). */
  parallax: number
  /** Exponential smoothing rate for pointer + scroll (higher = snappier). */
  damping: number
}

type Props = {
  rig: CameraRig
  /** Where the camera looks at rest (scene composition centre). */
  restTarget: [number, number, number]
  /** Specimen centre; the push-in converges here. */
  focus: [number, number, number]
  /** Raw 0..1 scroll progress, read per frame. */
  progressRef: { current: number }
  reduced?: boolean
  /** Disable pointer parallax (touch devices). */
  parallax?: boolean
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/**
 * Cinematic camera: breathing dolly, a tiny orbit, smoothed pointer parallax
 * and the scroll push-in. Everything mutates the camera in useFrame — no
 * React state is touched per frame.
 */
export function CameraController({ rig, restTarget, focus, progressRef, reduced = false, parallax = true }: Props) {
  const camera = useThree((s) => s.camera)
  const pointer = usePointerRef()
  const sm = useRef({ px: 0, py: 0, p: 0, t: 0 })
  const target = useRef(new THREE.Vector3())
  const rest = useRef(new THREE.Vector3())
  const foc = useRef(new THREE.Vector3())

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const s = sm.current
    const k = 1 - Math.exp(-dt * rig.damping)
    if (!reduced) s.t += dt
    const pIn = reduced ? 0 : progressRef.current
    s.p += (pIn - s.p) * Math.min(1, k * 1.6)
    if (parallax && !reduced) {
      s.px += (pointer.current.x - s.px) * k
      s.py += (pointer.current.y - s.py) * k
    }
    const push = easeInOut(THREE.MathUtils.clamp(s.p, 0, 1))
    const calm = 1 - push

    rest.current.set(...restTarget)
    foc.current.set(...focus)
    target.current.lerpVectors(rest.current, foc.current, push)

    const drift = Math.sin(s.t * rig.driftSpeed) * rig.driftAmp * calm
    const dist = THREE.MathUtils.lerp(rig.distance, rig.endDistance, push) + drift
    const orbit =
      Math.sin(s.t * rig.orbitSpeed) * rig.orbitAmp * calm + s.px * rig.parallax * 0.22 * calm + push * 0.35
    const elev = THREE.MathUtils.lerp(rig.elevation, 0.15, push) + s.py * rig.parallax * 0.6 * calm
    const ratio = dist / rig.distance

    camera.position.set(
      target.current.x + Math.sin(orbit) * dist,
      target.current.y + elev * ratio + Math.sin(s.t * rig.driftSpeed * 0.7) * 0.05 * calm,
      target.current.z + Math.cos(orbit) * dist,
    )
    camera.lookAt(target.current)
  })

  return null
}
