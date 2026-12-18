import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  MeshPhysicalMaterial,
  Path,
  Shape,
  Vector2,
} from 'three'
import { damp } from './specimenMaterials'

export type GearAssemblyProps = {
  /** angular speed multiplier; 0 = still */
  speed?: number
  /** 0..1 separates the gears along their axes */
  exploded?: number
}

const MODULE = 0.075
const THICKNESS = 0.16

type GearSpec = { teeth: number; center: [number, number]; finish: 'steel' | 'dark' | 'brass' }

/** Layout: each gear meshes with the previous at centre distance m·(N1+N2)/2. */
function layout(): (GearSpec & { phase: number; ratio: number })[] {
  const specs: GearSpec[] = []
  const a: GearSpec = { teeth: 24, center: [0, 0], finish: 'steel' }
  const d1 = (MODULE * (24 + 12)) / 2
  const ang1 = -0.35
  const b: GearSpec = { teeth: 12, center: [d1 * Math.cos(ang1), d1 * Math.sin(ang1)], finish: 'dark' }
  const d2 = (MODULE * (12 + 18)) / 2
  const ang2 = 0.75
  const c: GearSpec = {
    teeth: 18,
    center: [b.center[0] + d2 * Math.cos(ang2), b.center[1] + d2 * Math.sin(ang2)],
    finish: 'brass',
  }
  specs.push(a, b, c)

  // centre the assembly
  const cx = (Math.min(...specs.map((s) => s.center[0])) + Math.max(...specs.map((s) => s.center[0]))) / 2
  const cy = (Math.min(...specs.map((s) => s.center[1])) + Math.max(...specs.map((s) => s.center[1]))) / 2
  specs.forEach((s) => (s.center = [s.center[0] - cx, s.center[1] - cy]))

  // initial phases so teeth interleave at each contact line, and signed speed ratios
  const out: (GearSpec & { phase: number; ratio: number })[] = []
  specs.forEach((s, i) => {
    if (i === 0) {
      out.push({ ...s, phase: 0, ratio: 1 })
      return
    }
    const prev = out[i - 1]
    const phi = Math.atan2(s.center[1] - prev.center[1], s.center[0] - prev.center[0])
    const pPrev = (Math.PI * 2) / prev.teeth
    const pThis = (Math.PI * 2) / s.teeth
    const phase = phi + Math.PI + pThis * ((phi - prev.phase) / pPrev - 0.5)
    // opposite direction, speed scaled by tooth ratio
    const ratio = -prev.ratio * (prev.teeth / s.teeth)
    out.push({ ...s, phase, ratio })
  })
  return out
}

/** Spur gear outline with approximated involute flanks, bore, keyway and lightening holes. */
function gearShape(teeth: number) {
  const r = (MODULE * teeth) / 2
  const ra = r + MODULE
  const rf = r - 1.25 * MODULE
  const p = (Math.PI * 2) / teeth
  const shape = new Shape()
  const flank = 5
  const pts: Vector2[] = []
  for (let i = 0; i < teeth; i++) {
    const c = i * p
    // root land, rising flank, tip land, falling flank
    pts.push(new Vector2(Math.cos(c - p * 0.5) * rf, Math.sin(c - p * 0.5) * rf))
    for (let k = 0; k <= flank; k++) {
      const t = k / flank
      const rad = rf + (ra - rf) * t
      const half = p * (0.3 - 0.17 * Math.pow(t, 1.4))
      pts.push(new Vector2(Math.cos(c - half) * rad, Math.sin(c - half) * rad))
    }
    for (let k = flank; k >= 0; k--) {
      const t = k / flank
      const rad = rf + (ra - rf) * t
      const half = p * (0.3 - 0.17 * Math.pow(t, 1.4))
      pts.push(new Vector2(Math.cos(c + half) * rad, Math.sin(c + half) * rad))
    }
  }
  shape.setFromPoints(pts)

  // bore with keyway
  const bore = 0.07
  const hole = new Path()
  const kw = 0.022
  hole.moveTo(bore, -kw)
  hole.lineTo(bore + 0.025, -kw)
  hole.lineTo(bore + 0.025, kw)
  hole.lineTo(bore, kw)
  hole.absarc(0, 0, bore, Math.asin(kw / bore), Math.PI * 2 - Math.asin(kw / bore), false)
  shape.holes.push(hole)

  // lightening holes on larger gears
  if (teeth >= 18) {
    const count = teeth >= 24 ? 6 : 5
    const mid = (bore + rf) / 2 + 0.02
    const hr = (rf - bore) * 0.26
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.PI / count
      const h = new Path()
      h.absarc(Math.cos(a) * mid, Math.sin(a) * mid, hr, 0, Math.PI * 2, true)
      shape.holes.push(h)
    }
  }
  return shape
}

function finishMaterial(finish: GearSpec['finish']) {
  // light-page metals: mid-grey steel, darker gunmetal, and the one bronze accent gear
  const color = finish === 'steel' ? '#a9aaa5' : finish === 'dark' ? '#5f625f' : '#a8874a'
  return new MeshPhysicalMaterial({
    color: new Color(color),
    metalness: 0.88,
    roughness: finish === 'dark' ? 0.46 : 0.34,
    anisotropy: 0.55,
    anisotropyRotation: Math.PI / 2,
    clearcoat: 0.08,
  })
}

/**
 * Engineering specimen: three meshing spur gears (24 / 12 / 18 teeth).
 * Adjacent gears counter-rotate; angular speed scales inversely with tooth count.
 */
export function GearAssembly({ speed = 1, exploded = 0 }: GearAssemblyProps) {
  const gears = useMemo(layout, [])
  const res = useMemo(() => {
    const geos = gears.map((g) => {
      const geo = new ExtrudeGeometry(gearShape(g.teeth), {
        depth: THICKNESS,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.008,
        bevelSegments: 2,
        curveSegments: 10,
      })
      geo.translate(0, 0, -THICKNESS / 2)
      return geo
    })
    const mats = gears.map((g) => finishMaterial(g.finish))
    // raised hub collar (annulus) around the bore
    const hubShape = new Shape().absarc(0, 0, 0.13, 0, Math.PI * 2, false)
    hubShape.holes.push(new Path().absarc(0, 0, 0.062, 0, Math.PI * 2, true))
    const hubGeo = new ExtrudeGeometry(hubShape, {
      depth: THICKNESS + 0.08,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
      curveSegments: 28,
    })
    hubGeo.translate(0, 0, -(THICKNESS + 0.08) / 2)
    const axleGeo = new CylinderGeometry(0.055, 0.055, 1.5, 28)
    axleGeo.rotateX(Math.PI / 2)
    const axleMat = new MeshPhysicalMaterial({ color: new Color('#7e817c'), metalness: 0.9, roughness: 0.3 })
    return { geos, mats, hubGeo, axleGeo, axleMat }
  }, [gears])

  useEffect(
    () => () => {
      res.geos.forEach((g) => g.dispose())
      res.mats.forEach((m) => m.dispose())
      res.hubGeo.dispose()
      res.axleGeo.dispose()
      res.axleMat.dispose()
    },
    [res],
  )

  const spinRefs = useRef<(Group | null)[]>([])
  const slideRefs = useRef<(Group | null)[]>([])
  const angle = useRef(0)
  const explode = useRef(exploded)

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    angle.current += dt * 0.55 * speed
    explode.current = damp(explode.current, Math.min(1, Math.max(0, exploded)), 4, dt)
    gears.forEach((g, i) => {
      const spin = spinRefs.current[i]
      if (spin) spin.rotation.z = g.phase + angle.current * g.ratio
      const slide = slideRefs.current[i]
      if (slide) slide.position.z = (i - 1) * 0.55 * explode.current
    })
  })

  return (
    <group name="gear-assembly">
      {gears.map((g, i) => (
        <group key={g.teeth} position={[g.center[0], g.center[1], 0]}>
          {/* axle stays put; the gear slides along it when exploded */}
          <mesh geometry={res.axleGeo} material={res.axleMat} position={[0, 0, (i - 1) * 0.28 - 0.2]} />
          <group
            ref={(el) => {
              slideRefs.current[i] = el
            }}
          >
            <group
              ref={(el) => {
                spinRefs.current[i] = el
              }}
            >
              <mesh geometry={res.geos[i]} material={res.mats[i]} />
              <mesh geometry={res.hubGeo} material={res.mats[i]} />
            </group>
          </group>
        </group>
      ))}
    </group>
  )
}
