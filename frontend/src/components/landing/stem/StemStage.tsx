import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import type { Group } from 'three'
import { GearAssembly, MathSurface, Molecule, NetworkGraph, SceneLighting } from '@/components/three/specimens'
import type { MoleculeId, SurfaceFn } from '@/components/three/specimens'
import type { StemDomainId } from '@/data/stem'

export type StemStageProps = {
  domain: StemDomainId
  molecule: MoleculeId
  atom: number | null
  onAtomSelect: (index: number) => void
  gearSpeed: number
  exploded: number
  surface: SurfaceFn
  reduced: boolean
  mobile: boolean
}

const OUT_S = 0.38
const IN_S = 0.56

type Phase = { mode: 'idle' | 'out' | 'in'; t: number; fromScale: number; fromZ: number; fromRot: number }

/**
 * Canvas contents for the STEM stage. Handles the cinematic swap between
 * specimens: the outgoing one recedes (scale, dolly back, slight turn), the
 * incoming one settles forward. Everything is driven by refs in useFrame;
 * the only state change is the single swap of the mounted specimen.
 */
export function StemStage(props: StemStageProps) {
  const { domain, reduced, mobile } = props
  const [shown, setShown] = useState<StemDomainId>(domain)
  const target = useRef(domain)
  const group = useRef<Group>(null)
  const phase = useRef<Phase>({ mode: reduced ? 'idle' : 'in', t: 0, fromScale: 1, fromZ: 0, fromRot: 0 })

  useEffect(() => {
    target.current = domain
    if (domain === shown && phase.current.mode !== 'out') return
    if (reduced) {
      setShown(domain)
      phase.current.mode = 'idle'
      return
    }
    const g = group.current
    phase.current = {
      mode: 'out',
      t: 0,
      fromScale: g ? g.scale.x : 1,
      fromZ: g ? g.position.z : 0,
      fromRot: g ? g.rotation.y : 0,
    }
  }, [domain, shown, reduced])

  useFrame((_, delta) => {
    const g = group.current
    if (!g) return
    const p = phase.current
    const d = Math.min(delta, 1 / 30)
    if (p.mode === 'idle') {
      g.scale.setScalar(1)
      g.position.z = 0
      g.rotation.y = 0
      return
    }
    if (p.mode === 'out') {
      p.t = Math.min(p.t + d / OUT_S, 1)
      const e = p.t * p.t * p.t // ease-in: accelerate away
      g.scale.setScalar(p.fromScale + (0.06 - p.fromScale) * e)
      g.position.z = p.fromZ + (-1.4 - p.fromZ) * e
      g.rotation.y = p.fromRot + (-0.4 - p.fromRot) * e
      if (p.t >= 1) {
        phase.current = { mode: 'in', t: 0, fromScale: 0.06, fromZ: -1.4, fromRot: 0.4 }
        setShown(target.current)
      }
      return
    }
    // in: long decelerating settle (cinema ease approximation)
    p.t = Math.min(p.t + d / IN_S, 1)
    const e = 1 - Math.pow(1 - p.t, 4)
    g.scale.setScalar(0.06 + 0.94 * e)
    g.position.z = -1.4 * (1 - e)
    g.rotation.y = 0.4 * (1 - e)
    if (p.t >= 1) p.mode = 'idle'
  })

  return (
    <>
      <SceneLighting />
      <group ref={group}>
        <Specimen {...props} domain={shown} />
      </group>
      <OrbitControls
        makeDefault
        enablePan={false}
        enableZoom={!mobile}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.6}
        minDistance={3.6}
        maxDistance={8}
        minPolarAngle={Math.PI * 0.18}
        maxPolarAngle={Math.PI * 0.72}
      />
    </>
  )
}

function Specimen({ domain, molecule, atom, onAtomSelect, gearSpeed, exploded, surface, reduced }: StemStageProps) {
  switch (domain) {
    case 'science':
      return <Molecule molecule={molecule} highlightAtom={atom} onAtomSelect={onAtomSelect} spin={!reduced} />
    case 'technology':
      return <NetworkGraph running={!reduced} />
    case 'engineering':
      return <GearAssembly speed={gearSpeed} exploded={exploded} />
    case 'mathematics':
      return <MathSurface fn={surface} animate={!reduced} />
  }
}
