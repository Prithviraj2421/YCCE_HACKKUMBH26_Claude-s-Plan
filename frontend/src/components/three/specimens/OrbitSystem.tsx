import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Line,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three'
import { PALETTE, damp } from './specimenMaterials'

export type OrbitSystemProps = {
  /** 0.5..2, default 1 */
  starMass?: number
  /** 0.6..1.6 multiplier of the orbit size */
  planetDistance?: number
  showTrail?: boolean
}

const ECC = 0.22
const BASE_A = 1.2
/** Tuned so M=1, a=1.2 gives a ~8 s period. */
const G = 1.07
const GRID_N = 25
const GRID_SEG = 64
const GRID_HALF = 2.4
const GRID_Y = -0.42
const TRAIL = 120

/** Depth of the gravity well at radius r (0 at the grid edge). */
function well(r: number, mass: number) {
  const soft = 0.38
  const edge = 1 / Math.sqrt(GRID_HALF * GRID_HALF * 2 + soft * soft)
  return -0.22 * mass * (1 / Math.sqrt(r * r + soft * soft) - edge)
}

/** Solves Kepler's equation M = E − e·sin E (Newton). */
function eccentricAnomaly(M: number, e: number) {
  let E = M
  for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E))
  return E
}

/**
 * A star with a planet on a Keplerian ellipse. Mean motion n = √(GM/a³), so
 * a heavier star or a tighter orbit visibly shortens the period. A faint
 * spacetime grid below sinks into a well whose depth scales with mass.
 */
export function OrbitSystem({ starMass = 1, planetDistance = 1, showTrail = true }: OrbitSystemProps) {
  const massRef = useRef(starMass)
  const aRef = useRef(BASE_A * planetDistance)
  const meanAnomaly = useRef(0)
  const gridMass = useRef(-1)

  const starRef = useRef<Mesh>(null)
  const planetRef = useRef<Group>(null)
  const orbitRef = useRef<Group>(null)

  const res = useMemo(() => {
    const starGeo = new SphereGeometry(1, 48, 32)
    // warm bronze/amber star, a little self-lit so it reads as the light source on paper
    const starMat = new MeshStandardMaterial({
      color: new Color('#c89b4a'),
      emissive: new Color('#8c6d32'),
      emissiveIntensity: 0.55,
      roughness: 0.55,
      metalness: 0,
    })
    const coronaGeo = new TorusGeometry(1.45, 0.006, 6, 96)
    const coronaMat = new MeshBasicMaterial({ color: new Color(PALETTE.accent), transparent: true, opacity: 0.6 })
    const planetGeo = new SphereGeometry(0.075, 32, 20)
    const planetMat = new MeshPhysicalMaterial({
      color: new Color('#4e6a8c'),
      roughness: 0.6,
      clearcoat: 0.2,
    })

    // unit ellipse with the focus (star) at the origin
    const pts: number[] = []
    for (let i = 0; i < 160; i++) {
      const E = (i / 160) * Math.PI * 2
      pts.push(Math.cos(E) - ECC, 0, Math.sqrt(1 - ECC * ECC) * Math.sin(E))
    }
    const orbitGeo = new BufferGeometry()
    orbitGeo.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3))
    const orbitMat = new LineBasicMaterial({ color: new Color(PALETTE.porcelain), transparent: true, opacity: 0.3 })
    const orbitLine = new LineLoop(orbitGeo, orbitMat)

    // apsis ticks (periapsis / apoapsis) as short radial hairlines
    const tickGeo = new BufferGeometry()
    tickGeo.setAttribute(
      'position',
      new BufferAttribute(
        new Float32Array([1 - ECC - 0.06, 0, 0, 1 - ECC + 0.06, 0, 0, -1 - ECC - 0.06, 0, 0, -1 - ECC + 0.06, 0, 0]),
        3,
      ),
    )
    const tickMat = new LineBasicMaterial({ color: new Color(PALETTE.accent), transparent: true, opacity: 0.7 })
    const ticks = new LineSegments(tickGeo, tickMat)

    // spacetime grid: GRID_N lines in each direction, each polyline split into segments
    const gridVerts = GRID_N * 2 * GRID_SEG * 2
    const gridPos = new Float32Array(gridVerts * 3)
    // rgba: ink lines whose alpha fades toward the edges (normal blending)
    const gridCol = new Float32Array(gridVerts * 4)
    const gridGeo = new BufferGeometry()
    gridGeo.setAttribute('position', new BufferAttribute(gridPos, 3))
    gridGeo.setAttribute('color', new BufferAttribute(gridCol, 4))
    const gridMat = new LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    })
    const grid = new LineSegments(gridGeo, gridMat)
    grid.position.y = GRID_Y
    const base = new Color(PALETTE.porcelain)
    const GRID_ALPHA = 0.2
    let k = 0
    for (let dirI = 0; dirI < 2; dirI++) {
      for (let l = 0; l < GRID_N; l++) {
        const c = -GRID_HALF + (l / (GRID_N - 1)) * GRID_HALF * 2
        for (let s = 0; s < GRID_SEG; s++) {
          for (const ss of [s, s + 1]) {
            const t = -GRID_HALF + (ss / GRID_SEG) * GRID_HALF * 2
            const x = dirI === 0 ? t : c
            const z = dirI === 0 ? c : t
            const r = Math.sqrt(x * x + z * z) / (GRID_HALF * 1.05)
            const fade = Math.max(0, 1 - r * r)
            gridPos[k * 3] = x
            gridPos[k * 3 + 2] = z
            gridCol[k * 4] = base.r
            gridCol[k * 4 + 1] = base.g
            gridCol[k * 4 + 2] = base.b
            gridCol[k * 4 + 3] = GRID_ALPHA * fade
            k++
          }
        }
      }
    }

    const trailPos = new Float32Array(TRAIL * 3)
    const trailCol = new Float32Array(TRAIL * 4)
    const trailGeo = new BufferGeometry()
    trailGeo.setAttribute('position', new BufferAttribute(trailPos, 3))
    trailGeo.setAttribute('color', new BufferAttribute(trailCol, 4))
    const trailMat = new LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    })
    const trail = new Line(trailGeo, trailMat)
    trail.frustumCulled = false
    const accent = new Color(PALETTE.accent)
    for (let i = 0; i < TRAIL; i++) {
      const f = Math.pow(1 - i / TRAIL, 1.6) * 0.9
      trailCol[i * 4] = accent.r
      trailCol[i * 4 + 1] = accent.g
      trailCol[i * 4 + 2] = accent.b
      trailCol[i * 4 + 3] = f
    }

    return {
      starGeo,
      starMat,
      coronaGeo,
      coronaMat,
      planetGeo,
      planetMat,
      orbitLine,
      orbitGeo,
      orbitMat,
      ticks,
      tickGeo,
      tickMat,
      grid,
      gridGeo,
      gridMat,
      trail,
      trailGeo,
      trailMat,
      trailFilled: { value: false },
    }
  }, [])

  useEffect(
    () => () => {
      const r = res
      ;[r.starGeo, r.coronaGeo, r.planetGeo, r.orbitGeo, r.tickGeo, r.gridGeo, r.trailGeo].forEach((g) => g.dispose())
      ;[r.starMat, r.coronaMat, r.planetMat, r.orbitMat, r.tickMat, r.gridMat, r.trailMat].forEach((m) => m.dispose())
    },
    [res],
  )

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    massRef.current = damp(massRef.current, Math.min(2, Math.max(0.5, starMass)), 3, dt)
    aRef.current = damp(aRef.current, BASE_A * Math.min(1.6, Math.max(0.6, planetDistance)), 3, dt)
    const M = massRef.current
    const a = aRef.current

    // Kepler: n = sqrt(GM / a^3)
    const n = Math.sqrt((G * M) / (a * a * a))
    meanAnomaly.current = (meanAnomaly.current + n * dt) % (Math.PI * 2)
    const E = eccentricAnomaly(meanAnomaly.current, ECC)
    const x = a * (Math.cos(E) - ECC)
    const z = a * Math.sqrt(1 - ECC * ECC) * Math.sin(E)

    if (planetRef.current) planetRef.current.position.set(x, 0, z)
    if (orbitRef.current) orbitRef.current.scale.setScalar(a)
    if (starRef.current) starRef.current.scale.setScalar(0.2 * Math.pow(M, 0.33))

    // grid well: only recompute while the mass is changing
    if (Math.abs(gridMass.current - M) > 0.0015) {
      gridMass.current = M
      const pos = res.gridGeo.attributes.position as BufferAttribute
      const arr = pos.array as Float32Array
      for (let i = 0; i < pos.count; i++) {
        const gx = arr[i * 3]
        const gz = arr[i * 3 + 2]
        arr[i * 3 + 1] = well(Math.sqrt(gx * gx + gz * gz), M)
      }
      pos.needsUpdate = true
      res.gridGeo.computeBoundingSphere()
    }

    // trail: shift history, newest at index 0
    res.trail.visible = showTrail
    if (showTrail) {
      const tp = res.trailGeo.attributes.position as BufferAttribute
      const arr = tp.array as Float32Array
      if (!res.trailFilled.value) {
        for (let i = 0; i < TRAIL; i++) arr.set([x, 0, z], i * 3)
        res.trailFilled.value = true
      } else {
        arr.copyWithin(3, 0, (TRAIL - 1) * 3)
        arr[0] = x
        arr[1] = 0
        arr[2] = z
      }
      tp.needsUpdate = true
    } else {
      res.trailFilled.value = false
    }
  })

  return (
    <group name="orbit-system">
      <primitive object={res.grid} />
      <mesh ref={starRef} geometry={res.starGeo} material={res.starMat} scale={0.2}>
        <mesh geometry={res.coronaGeo} material={res.coronaMat} rotation={[Math.PI / 2, 0, 0]} />
      </mesh>
      <group ref={orbitRef}>
        <primitive object={res.orbitLine} />
        <primitive object={res.ticks} />
      </group>
      <primitive object={res.trail} />
      <group ref={planetRef}>
        <mesh geometry={res.planetGeo} material={res.planetMat} />
      </group>
    </group>
  )
}
