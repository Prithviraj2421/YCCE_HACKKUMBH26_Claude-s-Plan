import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  MeshBasicMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
} from 'three'
import { FLOW_PATHS } from './heartGeometry'

const MARKERS_PER_PATH = 16
// deeper than the tissue so markers read on both the specimen and the paper
const FLOW_COLORS = { deoxygenated: '#2f4a78', oxygenated: '#b3362b' } as const

/**
 * Illustrative flow markers: small beads travelling along the deoxygenated
 * (body → lungs) and oxygenated (lungs → body) routes. Drawn on top of the
 * tissue like an annotated diagram, with a faint guide line.
 */
export function HeartFlow({ bpm }: { bpm: number }) {
  const meshRefs = useRef<(InstancedMesh | null)[]>([])
  const progress = useRef(0)
  const dummy = useMemo(() => new Object3D(), [])
  const tmp = useMemo(() => new Vector3(), [])

  const paths = useMemo(
    () =>
      FLOW_PATHS.map((p) => {
        const curve = new CatmullRomCurve3(
          p.points.map((v) => new Vector3(...v)),
          false,
          'centripetal',
        )
        const lineGeo = new BufferGeometry().setFromPoints(curve.getSpacedPoints(180))
        const lineMat = new LineBasicMaterial({
          color: new Color(FLOW_COLORS[p.kind]),
          transparent: true,
          opacity: 0.35,
          depthTest: false,
          depthWrite: false,
        })
        const line = new Line(lineGeo, lineMat)
        line.renderOrder = 9
        line.raycast = () => null
        const beadMat = new MeshBasicMaterial({
          color: new Color(FLOW_COLORS[p.kind]),
          transparent: true,
          opacity: 0.95,
          depthTest: false,
          depthWrite: false,
        })
        return { kind: p.kind, curve, line, lineGeo, lineMat, beadMat }
      }),
    [],
  )
  const bead = useMemo(() => new SphereGeometry(0.032, 12, 8), [])

  useEffect(
    () => () => {
      bead.dispose()
      for (const p of paths) {
        p.lineGeo.dispose()
        p.lineMat.dispose()
        p.beadMat.dispose()
      }
    },
    [bead, paths],
  )

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    // travel speed follows heart rate; bpm 0 freezes the beads in place
    progress.current = (progress.current + dt * (bpm / 64) * 0.075) % 1
    paths.forEach((p, pi) => {
      const mesh = meshRefs.current[pi]
      if (!mesh) return
      for (let i = 0; i < MARKERS_PER_PATH; i++) {
        const u = (i / MARKERS_PER_PATH + progress.current) % 1
        p.curve.getPointAt(u, tmp)
        dummy.position.copy(tmp)
        // beads ease in/out at the ends of the route
        dummy.scale.setScalar(0.35 + 0.65 * Math.sin(Math.PI * u))
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    })
  })

  return (
    <group name="heart-flow">
      {paths.map((p, pi) => (
        <group key={p.kind}>
          <primitive object={p.line} />
          <instancedMesh
            ref={(el) => {
              meshRefs.current[pi] = el
            }}
            args={[bead, p.beadMat, MARKERS_PER_PATH]}
            renderOrder={10}
            frustumCulled={false}
            raycast={() => null}
          />
        </group>
      ))}
    </group>
  )
}
