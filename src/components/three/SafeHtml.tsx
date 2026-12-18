import { useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'

/**
 * Minimal, React-19-safe replacement for drei's <Html> (screen-space DOM
 * anchored to a 3D point).
 *
 * Why: drei's <Html> unmounts its inner React root synchronously inside a
 * layout-effect cleanup. With React 19 that logs "Attempted to synchronously
 * unmount a root…" and, when a whole <Canvas> is removed (LazyCanvas does this
 * when a section scrolls far away), throws a NotFoundError. Here, the inner
 * root unmount is deferred out of the commit phase and DOM removal is guarded.
 *
 * Supports the subset of props this project uses.
 */
type Props = {
  position?: [number, number, number]
  children: ReactNode
  style?: CSSProperties
  className?: string
  /** [max, min] like drei — we only use the max as the layer's z-index. */
  zIndexRange?: [number, number]
  // accepted for drop-in compatibility, not needed here
  occlude?: boolean
  pointerEvents?: string
  distanceFactor?: number
  center?: boolean
}

const v = new THREE.Vector3()

export function Html({ position = [0, 0, 0], children, style, className, zIndexRange = [10, 0] }: Props) {
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const group = useRef<THREE.Group>(null)
  const elRef = useRef<HTMLDivElement | null>(null)
  const root = useRef<Root | null>(null)
  const last = useRef('')

  // mount the layer next to the canvas
  useLayoutEffect(() => {
    const target = gl.domElement.parentNode as HTMLElement | null
    if (!target) return
    // fresh container per mount (StrictMode re-runs effects; a container is never reused)
    const el = document.createElement('div')
    elRef.current = el
    last.current = ''
    el.style.cssText = `position:absolute;top:0;left:0;pointer-events:none;will-change:transform;z-index:${zIndexRange[0]};`
    target.appendChild(el)
    const r = createRoot(el)
    root.current = r
    return () => {
      root.current = null
      elRef.current = null
      // defer: never unmount a root while React is committing
      setTimeout(() => {
        r.unmount()
        if (el.parentNode) el.parentNode.removeChild(el)
      }, 0)
    }
  }, [gl, zIndexRange[0]])

  // render / update content
  useLayoutEffect(() => {
    root.current?.render(
      <div className={className} style={style}>
        {children}
      </div>,
    )
  })

  const pos = useMemo(() => new THREE.Vector3(...position), [position[0], position[1], position[2]])

  useFrame(() => {
    const g = group.current
    const el = elRef.current
    if (!g || !el) return
    v.copy(pos).applyMatrix4(g.matrixWorld)
    // hidden when behind the camera
    const camSpace = v.clone().applyMatrix4(camera.matrixWorldInverse)
    v.project(camera)
    const x = (v.x * 0.5 + 0.5) * size.width
    const y = (-v.y * 0.5 + 0.5) * size.height
    const visible = camSpace.z < 0
    const key = `${x.toFixed(1)}|${y.toFixed(1)}|${visible}`
    if (key === last.current) return
    last.current = key
    el.style.transform = `translate3d(${x}px, ${y}px, 0)`
    el.style.display = visible ? 'block' : 'none'
  })

  return <group ref={group} />
}
