import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import {
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  Vector3,
} from 'three'
import { elementStyle, molecules, type MoleculeDef, type MoleculeId } from '@/data/molecules'
import { PALETTE, damp, setCursor } from './specimenMaterials'

export { molecules }
export type { MoleculeDef, MoleculeId }

export type MoleculeProps = {
  molecule?: MoleculeId
  highlightAtom?: number | null
  onAtomSelect?: (index: number) => void
  spin?: boolean
}

const TARGET_RADIUS = 1.55
const MAX_FIT = 1.15
const Y_AXIS = new Vector3(0, 1, 0)

/**
 * Atom colours tuned for the light paper page (overrides the data file's
 * dark-theme values): hydrogen becomes a light warm grey so it stays visible
 * against the paper, carbon stays graphite, N/O slightly richer.
 */
const ATOM_COLORS: Partial<Record<keyof typeof elementStyle, string>> = {
  C: '#3a3d40',
  H: '#cfcbc2',
  N: '#4a6189',
  O: '#a9473d',
}

type Layout = {
  def: MoleculeDef
  atoms: { pos: Vector3; radius: number; color: Color }[]
  sticks: Matrix4[]
}

function layoutMolecule(def: MoleculeDef): Layout {
  const centroid = new Vector3()
  def.atoms.forEach((a) => centroid.add(new Vector3(...a.pos)))
  centroid.divideScalar(def.atoms.length)
  let maxR = 0
  const raw = def.atoms.map((a) => {
    const p = new Vector3(...a.pos).sub(centroid)
    maxR = Math.max(maxR, p.length() + elementStyle[a.el].radius)
    return p
  })
  const fit = Math.min(TARGET_RADIUS / Math.max(maxR, 0.01), MAX_FIT)
  const atoms = def.atoms.map((a, i) => ({
    pos: raw[i].clone().multiplyScalar(fit),
    radius: elementStyle[a.el].radius * fit * 0.62,
    color: new Color(ATOM_COLORS[a.el] ?? elementStyle[a.el].color),
  }))

  const stickR = 0.075 * fit
  const sticks: Matrix4[] = []
  const q = new Quaternion()
  const dir = new Vector3()
  const perp = new Vector3()
  const mid = new Vector3()
  const s = new Vector3()
  for (const b of def.bonds) {
    const pa = atoms[b.a].pos
    const pb = atoms[b.b].pos
    dir.subVectors(pb, pa)
    const len = dir.length()
    dir.normalize()
    q.setFromUnitVectors(Y_AXIS, dir)
    perp.crossVectors(dir, new Vector3(0, 0, 1))
    if (perp.lengthSq() < 1e-4) perp.crossVectors(dir, new Vector3(1, 0, 0))
    perp.normalize()
    const offsets = b.order === 2 ? [-1, 1] : [0]
    const r = b.order === 2 ? stickR * 0.62 : stickR
    for (const o of offsets) {
      mid.addVectors(pa, pb).multiplyScalar(0.5).addScaledVector(perp, o * stickR * 1.35)
      s.set(r, len, r)
      sticks.push(new Matrix4().compose(mid.clone(), q.clone(), s.clone()))
    }
  }
  return { def, atoms, sticks }
}

/** Ball-and-stick molecule, instanced; atoms are selectable by index. */
export function Molecule({ molecule = 'caffeine', highlightAtom = null, onAtomSelect, spin = true }: MoleculeProps) {
  const def = useMemo(() => molecules.find((m) => m.id === molecule) ?? molecules[0], [molecule])
  const layout = useMemo(() => layoutMolecule(def), [def])

  const sphere = useMemo(() => new SphereGeometry(1, 32, 20), [])
  const cylinder = useMemo(() => new CylinderGeometry(1, 1, 1, 14, 1, true), [])
  const ring = useMemo(() => new RingGeometry(1.42, 1.5, 64), [])
  const atomMat = useMemo(
    () =>
      new MeshPhysicalMaterial({
        roughness: 0.38,
        metalness: 0,
        clearcoat: 0.6,
        clearcoatRoughness: 0.3,
        sheen: 0.2,
        sheenColor: new Color('#ffffff'),
      }),
    [],
  )
  const stickMat = useMemo(
    () => new MeshPhysicalMaterial({ color: new Color('#8f918c'), roughness: 0.45, metalness: 0.2 }),
    [],
  )
  const ringMat = useMemo(
    () =>
      new MeshBasicMaterial({
        color: new Color(PALETTE.accent),
        transparent: true,
        opacity: 0,
        side: DoubleSide,
        depthWrite: false,
      }),
    [],
  )
  useEffect(
    () => () => {
      sphere.dispose()
      cylinder.dispose()
      ring.dispose()
      atomMat.dispose()
      stickMat.dispose()
      ringMat.dispose()
    },
    [sphere, cylinder, ring, atomMat, stickMat, ringMat],
  )

  const spinRef = useRef<Group>(null)
  const scaleRef = useRef<Group>(null)
  const atomsRef = useRef<InstancedMesh>(null)
  const sticksRef = useRef<InstancedMesh>(null)
  const ringRef = useRef<Mesh>(null)
  const hoverIdx = useRef<number | null>(null)
  const appear = useRef(0.85)
  const colorMix = useRef<number[]>([])

  // write static instance transforms whenever the molecule changes
  useLayoutEffect(() => {
    const atomsMesh = atomsRef.current
    const sticksMesh = sticksRef.current
    if (!atomsMesh || !sticksMesh) return
    const m = new Matrix4()
    layout.atoms.forEach((a, i) => {
      m.makeScale(a.radius, a.radius, a.radius).setPosition(a.pos)
      atomsMesh.setMatrixAt(i, m)
      atomsMesh.setColorAt(i, a.color)
    })
    atomsMesh.instanceMatrix.needsUpdate = true
    if (atomsMesh.instanceColor) atomsMesh.instanceColor.needsUpdate = true
    atomsMesh.computeBoundingSphere()
    layout.sticks.forEach((s, i) => sticksMesh.setMatrixAt(i, s))
    sticksMesh.instanceMatrix.needsUpdate = true
    sticksMesh.computeBoundingSphere()
    colorMix.current = layout.atoms.map(() => 0)
    appear.current = 0.85
  }, [layout])

  useEffect(() => () => setCursor('auto'), [])

  const accent = useMemo(() => new Color(PALETTE.accent), [])
  const tmpColor = useMemo(() => new Color(), [])
  const camQ = useMemo(() => new Quaternion(), [])
  const parentQ = useMemo(() => new Quaternion(), [])

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    if (spin && spinRef.current) spinRef.current.rotation.y += dt * 0.18
    if (scaleRef.current) {
      appear.current = damp(appear.current, 1, 4, dt)
      scaleRef.current.scale.setScalar(appear.current)
    }

    const atomsMesh = atomsRef.current
    if (atomsMesh) {
      let dirty = false
      layout.atoms.forEach((a, i) => {
        const target = i === highlightAtom ? 0.75 : i === hoverIdx.current ? 0.35 : 0
        const cur = colorMix.current[i] ?? 0
        const next = damp(cur, target, 8, dt)
        if (Math.abs(next - cur) > 0.0005) {
          colorMix.current[i] = next
          tmpColor.copy(a.color).lerp(accent, next)
          atomsMesh.setColorAt(i, tmpColor)
          dirty = true
        }
      })
      if (dirty && atomsMesh.instanceColor) atomsMesh.instanceColor.needsUpdate = true
    }

    const ringMesh = ringRef.current
    const target = highlightAtom !== null ? layout.atoms[highlightAtom] : undefined
    ringMat.opacity = damp(ringMat.opacity, target ? 0.9 : 0, 6, dt)
    if (ringMesh) {
      ringMesh.visible = ringMat.opacity > 0.01
      if (target) {
        ringMesh.position.copy(target.pos)
        ringMesh.scale.setScalar(target.radius)
      }
      // billboard: face the camera regardless of the spin of the parent
      if (ringMesh.parent) {
        ringMesh.parent.getWorldQuaternion(parentQ)
        camQ.copy(state.camera.quaternion)
        ringMesh.quaternion.copy(parentQ.invert().multiply(camQ))
      }
    }
  })

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined) return
    e.stopPropagation()
    onAtomSelect?.(e.instanceId)
  }
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.instanceId === undefined) return
    e.stopPropagation()
    hoverIdx.current = e.instanceId
    if (onAtomSelect) setCursor('pointer')
  }
  const onOut = () => {
    hoverIdx.current = null
    setCursor('auto')
  }

  return (
    <group ref={spinRef} name={`molecule-${def.id}`}>
      <group ref={scaleRef}>
        <instancedMesh
          key={`atoms-${def.id}`}
          ref={atomsRef}
          args={[sphere, atomMat, layout.atoms.length]}
          onClick={onClick}
          onPointerMove={onMove}
          onPointerOut={onOut}
        />
        <instancedMesh
          key={`sticks-${def.id}`}
          ref={sticksRef}
          args={[cylinder, stickMat, layout.sticks.length]}
          raycast={() => null}
        />
        <mesh ref={ringRef} geometry={ring} material={ringMat} visible={false} raycast={() => null} />
      </group>
    </group>
  )
}
