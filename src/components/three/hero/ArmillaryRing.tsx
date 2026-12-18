import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

export type RingSpec = {
  radius: number
  /** Euler tilt of the ring plane (radians). */
  tilt: [number, number, number]
  color: string
  opacity: number
  /** Rotation speed of the ring around its own axis (rad/s). */
  speed: number
  /** Speed of the marker bead relative to the ring (rad/s). */
  beadSpeed: number
  /** Number of minor ticks around the circumference. */
  ticks: number
  /** How far the ring spreads outward at full scroll push-in (multiplier). */
  spread: number
}

type Props = RingSpec & {
  /** Smoothed 0..1 progress, read every frame. */
  progress: { current: number }
  timeScale: number
}

const SEGMENTS = 256

/**
 * One precision ring: a hairline loop, radial measurement ticks (every 10th
 * longer) and a single marker bead travelling along it. All objects are
 * created once; useFrame only mutates transforms.
 */
export function ArmillaryRing({ radius, tilt, color, opacity, speed, beadSpeed, ticks, spread, progress, timeScale }: Props) {
  const spin = useRef<THREE.Group>(null)
  const scaler = useRef<THREE.Group>(null)
  const bead = useRef<THREE.Mesh>(null)

  const { loop, tickLines, beadGeo, beadMat, lineMat, tickMat } = useMemo(() => {
    const lineMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    const tickMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: opacity * 0.85, depthWrite: false })
    const pts: number[] = []
    for (let i = 0; i < SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2
      pts.push(Math.cos(a) * radius, Math.sin(a) * radius, 0)
    }
    const loopGeo = new THREE.BufferGeometry()
    loopGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    const loop = new THREE.LineLoop(loopGeo, lineMat)

    const t: number[] = []
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2
      const major = i % 10 === 0
      const len = major ? 0.075 : i % 5 === 0 ? 0.045 : 0.022
      const c = Math.cos(a)
      const s = Math.sin(a)
      t.push(c * radius, s * radius, 0, c * (radius + len), s * (radius + len), 0)
    }
    const tickGeo = new THREE.BufferGeometry()
    tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(t, 3))
    const tickLines = new THREE.LineSegments(tickGeo, tickMat)

    const beadGeo = new THREE.IcosahedronGeometry(0.022, 1)
    const beadMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: Math.min(1, opacity * 2.4) })
    return { loop, tickLines, beadGeo, beadMat, lineMat, tickMat }
  }, [radius, color, opacity, ticks])

  useEffect(
    () => () => {
      loop.geometry.dispose()
      tickLines.geometry.dispose()
      beadGeo.dispose()
      beadMat.dispose()
      lineMat.dispose()
      tickMat.dispose()
    },
    [loop, tickLines, beadGeo, beadMat, lineMat, tickMat],
  )

  const angle = useRef(Math.random() * Math.PI * 2)
  const beadAngle = useRef(Math.random() * Math.PI * 2)

  useFrame((_, dt) => {
    const d = Math.min(dt, 0.05) * timeScale
    angle.current += speed * d
    beadAngle.current += beadSpeed * d
    const p = progress.current
    if (spin.current) spin.current.rotation.z = angle.current
    if (scaler.current) {
      const s = 1 + spread * p * p
      scaler.current.scale.setScalar(s)
    }
    if (bead.current) {
      const a = beadAngle.current
      bead.current.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0)
    }
    // rings thin out as the camera passes through them
    const fade = 1 - THREE.MathUtils.smoothstep(p, 0.55, 0.95) * 0.85
    lineMat.opacity = opacity * fade
    tickMat.opacity = opacity * 0.85 * fade
    beadMat.opacity = Math.min(1, opacity * 2.4) * fade
  })

  return (
    <group rotation={tilt}>
      <group ref={scaler}>
        <group ref={spin}>
          <primitive object={loop} />
          <primitive object={tickLines} />
        </group>
        <mesh ref={bead} geometry={beadGeo} material={beadMat} />
      </group>
    </group>
  )
}
