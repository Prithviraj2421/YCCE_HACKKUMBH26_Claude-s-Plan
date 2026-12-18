import { useEffect, useRef, type ReactNode } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import type { Group } from 'three'
import { AnimatePresence, motion } from 'motion/react'
import { LazyCanvas } from '@/components/three/LazyCanvas'
import { Heart, Molecule, OrbitSystem, SceneLighting } from '@/components/three/specimens'
import { EASE } from '@/components/motion'
import type { HeartPart } from '@/data/heart'
import type { MoleculeId } from '@/data/molecules'
import type { DemoTopic } from '@/data/demoScripts'

export type StageState = {
  topic: DemoTopic
  heart: { bpm: number; selected: HeartPart | null; hovered: HeartPart | null; isolate: boolean }
  molecule: { id: MoleculeId; atom: number | null }
  orbit: { mass: number; distance: number }
}

const CAMERA: Record<DemoTopic, [number, number, number]> = {
  heart: [0, 0.1, 7.6],
  molecule: [0, 0.4, 6.2],
  orbit: [0, 2.7, 4.9],
}

/** Puts the camera at the topic's pose; re-runs on reset. */
function CameraPose({ topic, resetKey }: { topic: DemoTopic; resetKey: number }) {
  const camera = useThree((s) => s.camera)
  useEffect(() => {
    camera.position.set(...CAMERA[topic])
    camera.lookAt(0, 0, 0)
  }, [camera, topic, resetKey])
  return null
}

/** Eases the specimen in (scale + slight rise) — the "assemble" moment. */
function Assemble({ children, reduced }: { children: ReactNode; reduced: boolean }) {
  const ref = useRef<Group>(null)
  const t = useRef(reduced ? 1 : 0)
  useFrame((_, dt) => {
    const g = ref.current
    if (!g) return
    if (t.current < 1) t.current = Math.min(1, t.current + dt / 1.4)
    const k = 1 - Math.pow(1 - t.current, 4)
    g.scale.setScalar(0.82 + 0.18 * k)
    g.position.y = (1 - k) * -0.25
    g.rotation.y = (1 - k) * -0.6
  })
  return <group ref={ref}>{children}</group>
}

type Props = {
  state: StageState
  /** Pipeline has reached "Render experience". */
  rendered: boolean
  /** Pipeline has reached "Enable interaction". */
  interactive: boolean
  reduced: boolean
  runId: number
  resetKey: number
  onHeartSelect: (p: HeartPart) => void
  onHeartHover: (p: HeartPart | null) => void
  onAtomSelect: (i: number) => void
}

export function DemoStage({ state, rendered, interactive, reduced, runId, resetKey, onHeartSelect, onHeartHover, onAtomSelect }: Props) {
  const { topic } = state
  return (
    <div className="relative h-[55vh] min-h-[340px] w-full overflow-hidden rounded-[14px] border border-hairline bg-graphite/40 lg:h-[640px]">
      {/* instrument frame: crosshair + ticks, always visible */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="ticks absolute left-0 right-0 top-0 opacity-60" />
        <div className="ticks absolute bottom-0 left-0 right-0 opacity-60" />
        <div className="absolute left-1/2 top-1/2 h-10 w-px -translate-x-1/2 -translate-y-1/2 bg-hairline" />
        <div className="absolute left-1/2 top-1/2 h-px w-10 -translate-x-1/2 -translate-y-1/2 bg-hairline" />
        <span className="annot absolute left-4 top-4 text-[0.5625rem]">FIG. 05 · {topic}</span>
        <span className="annot absolute bottom-4 right-4 text-[0.5625rem]">{interactive ? 'drag to rotate' : 'standby'}</span>
      </div>

      <AnimatePresence mode="wait">
        {!rendered ? (
          <motion.div
            key="waiting"
            className="absolute inset-0 flex items-center justify-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
          >
            <span className="annot text-ash">{runId === 0 ? 'Awaiting a question' : 'Composing experience…'}</span>
          </motion.div>
        ) : (
          <motion.div
            key={`canvas-${runId}`}
            className="absolute inset-0"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.2 : 1.1, ease: EASE }}
          >
            <LazyCanvas
              className="absolute inset-0"
              camera={{ position: CAMERA[topic], fov: 35, near: 0.1, far: 60 }}
              fallback={
                <div className="flex h-full items-center justify-center">
                  <span className="annot">3D view unavailable on this device — use the controls</span>
                </div>
              }
            >
              <CameraPose topic={topic} resetKey={resetKey} />
              <SceneLighting />
              <Assemble key={`${runId}-${topic}`} reduced={reduced}>
                {topic === 'heart' && (
                  <Heart
                    bpm={state.heart.bpm}
                    selected={state.heart.selected}
                    hovered={state.heart.hovered}
                    onSelect={onHeartSelect}
                    onHover={onHeartHover}
                    isolate={state.heart.isolate}
                    showLabels={interactive}
                    showFlow={interactive && !reduced}
                    interactive={interactive}
                  />
                )}
                {topic === 'molecule' && (
                  <Molecule
                    molecule={state.molecule.id}
                    highlightAtom={state.molecule.atom}
                    onAtomSelect={interactive ? onAtomSelect : undefined}
                    spin={!reduced && state.molecule.atom === null}
                  />
                )}
                {topic === 'orbit' && (
                  <OrbitSystem starMass={state.orbit.mass} planetDistance={state.orbit.distance} showTrail />
                )}
              </Assemble>
              <OrbitControls
                key={resetKey}
                makeDefault
                enabled={interactive}
                enablePan={false}
                enableZoom={false}
                enableDamping
                dampingFactor={0.08}
                rotateSpeed={0.6}
                minPolarAngle={0.35}
                maxPolarAngle={Math.PI - 0.35}
              />
            </LazyCanvas>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
