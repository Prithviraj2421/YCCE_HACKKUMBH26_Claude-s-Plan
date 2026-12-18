import { useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import type { PerspectiveCamera } from 'three'
import { Heart, SceneLighting } from '@/components/three/specimens'
import type { HeartPart } from '@/data/heart'
import { smoothstep, timeline } from './content'

export type RevealSceneProps = {
  /** Reads the current reveal progress (0..1) — called every frame, never causes renders by itself. */
  getProgress: () => number
  /** No heartbeat / no camera drift (reduced motion). */
  still?: boolean
  /** Final phase: heart is selectable, labels on. */
  interactive: boolean
  /** Mount drag-to-rotate controls (desktop final phase only). */
  controls: boolean
  selected: HeartPart | null
  hovered: HeartPart | null
  onSelect: (p: HeartPart) => void
  onHover: (p: HeartPart | null) => void
  /** Vertical world units kept in frame. */
  frameHeight?: number
}

const STEPS = 48
const quant = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * STEPS) / STEPS

/**
 * Scene children for the reveal canvas.
 * Progress is sampled in useFrame and quantised, so the Heart re-renders at most
 * ~48 times across the entire scroll (it smooths depth internally).
 */
export function RevealScene(props: RevealSceneProps) {
  const { getProgress, still = false, interactive, controls, frameHeight = 4.6 } = props
  const [q, setQ] = useState(() => quant(getProgress()))
  const qRef = useRef(q)

  useFrame(() => {
    const n = quant(getProgress())
    if (n !== qRef.current) {
      qRef.current = n
      setQ(n)
    }
  })

  const depth = smoothstep(timeline.depthStart, timeline.depthEnd, q)
  const bpm = still ? 0 : Math.round((64 * smoothstep(timeline.bpmStart, timeline.bpmEnd, q)) / 4) * 4
  const showFlow = !still && q >= timeline.flowAt

  return (
    <>
      {/* constant lighting: the flat phase is unlit line-art inside the Heart shader */}
      <SceneLighting />
      <CameraRig getProgress={getProgress} active={!controls} still={still} frameHeight={frameHeight} />
      {controls && (
        <OrbitControls
          enableZoom={false}
          enablePan={false}
          enableDamping
          dampingFactor={0.08}
          rotateSpeed={0.55}
          minPolarAngle={Math.PI * 0.22}
          maxPolarAngle={Math.PI * 0.78}
          target={[0, 0, 0]}
        />
      )}
      <Heart
        depth={depth}
        bpm={bpm}
        showFlow={showFlow}
        showLabels={interactive}
        interactive={interactive}
        selected={interactive ? props.selected : null}
        hovered={interactive ? props.hovered : null}
        onSelect={props.onSelect}
        onHover={props.onHover}
      />
    </>
  )
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/**
 * Dolly-zoom from a near-orthographic, flat-on view (long lens, far away) to a
 * closer perspective three-quarter view, keeping the specimen the same size.
 */
function CameraRig({
  getProgress,
  active,
  still,
  frameHeight,
}: {
  getProgress: () => number
  active: boolean
  still: boolean
  frameHeight: number
}) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const first = useRef(true)

  useFrame((state, rawDt) => {
    if (!active) return
    const dt = Math.min(rawDt, 0.1)
    const t = smoothstep(timeline.depthStart, timeline.final, getProgress())
    const fov = lerp(12, 34, t)
    const dist = frameHeight / (2 * Math.tan(((fov / 2) * Math.PI) / 180))
    // slow orbit to reveal volume; a whisper of drift once alive
    const drift = still ? 0 : Math.sin(state.clock.elapsedTime * 0.25) * 0.05 * t
    const az = lerp(0, -0.62, t) + drift
    const el = lerp(0, 0.2, t)
    const tx = Math.sin(az) * Math.cos(el) * dist
    const ty = Math.sin(el) * dist
    const tz = Math.cos(az) * Math.cos(el) * dist

    const k = first.current || still ? 1 : 1 - Math.exp(-5 * dt)
    first.current = false
    camera.position.set(
      lerp(camera.position.x, tx, k),
      lerp(camera.position.y, ty, k),
      lerp(camera.position.z, tz, k),
    )
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = lerp(camera.fov, fov, k)
      camera.far = Math.max(100, dist * 3)
      camera.updateProjectionMatrix()
    }
    camera.lookAt(0, 0, 0)
  })
  return null
}
