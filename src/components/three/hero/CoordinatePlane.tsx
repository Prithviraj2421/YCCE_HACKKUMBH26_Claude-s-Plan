import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { GRID_FRAG, GRID_VERT } from './shaders'

type Props = {
  /** World y of the plane. */
  y: number
  /** Centre of the radial falloff (usually under the specimen). */
  center: [number, number, number]
  extent?: number
  spacing?: number
  color?: string
  opacity?: number
  fog?: number
  /** 0..1 progress — the plane recedes as the camera pushes in. */
  progressRef?: { current: number }
}

/**
 * A plotted coordinate plane: a dot lattice (every 5th dot slightly larger),
 * two faint axes through the specimen and a plumb line up to it.
 */
export function CoordinatePlane({
  y,
  center,
  extent = 18,
  spacing = 0.42,
  color = '#edece7',
  opacity = 0.5,
  fog = 0.075,
  progressRef,
}: Props) {
  const dpr = useThree((s) => s.viewport.dpr)
  const [cx, , cz] = center

  const { points, axes, mat, axisMat } = useMemo(() => {
    const n = Math.floor(extent / spacing)
    const half = (n * spacing) / 2
    const pos: number[] = []
    const major: number[] = []
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n; j++) {
        pos.push(cx - half + i * spacing, y, cz - half + j * spacing)
        major.push(i % 5 === 0 && j % 5 === 0 ? 1 : 0)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('aMajor', new THREE.Float32BufferAttribute(major, 1))
    const mat = new THREE.ShaderMaterial({
      vertexShader: GRID_VERT,
      fragmentShader: GRID_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uSize: { value: 1.6 },
        uPixelRatio: { value: 1 },
        uCenter: { value: new THREE.Vector3(cx, y, cz) },
        uFog: { value: fog },
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: opacity },
      },
    })
    const points = new THREE.Points(g, mat)

    const L = half * 0.7
    const a = [cx - L, y, cz, cx + L, y, cz, cx, y, cz - L, cx, y, cz + L, cx, y, cz, cx, y + 1.25, cz]
    const ag = new THREE.BufferGeometry()
    ag.setAttribute('position', new THREE.Float32BufferAttribute(a, 3))
    const axisMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.09, depthWrite: false })
    const axes = new THREE.LineSegments(ag, axisMat)
    return { points, axes, mat, axisMat }
  }, [cx, cz, y, extent, spacing, color, opacity, fog])

  useEffect(
    () => () => {
      points.geometry.dispose()
      axes.geometry.dispose()
      mat.dispose()
      axisMat.dispose()
    },
    [points, axes, mat, axisMat],
  )

  useFrame(() => {
    mat.uniforms.uPixelRatio.value = dpr
    const p = progressRef?.current ?? 0
    const k = 1 - Math.min(1, p * 1.4)
    mat.uniforms.uOpacity.value = opacity * k
    axisMat.opacity = 0.09 * k
  })

  return (
    <group>
      <primitive object={points} />
      <primitive object={axes} />
    </group>
  )
}
