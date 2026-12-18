import { OrbitControls } from '@react-three/drei'
import { LazyCanvas } from '@/components/three/LazyCanvas'
import { Heart, SceneLighting } from '@/components/three/specimens'
import type { StudioState } from './useStudioState'

/** Centre stage: the heart specimen with orbit controls. */
export function StudioCanvas({ s }: { s: StudioState }) {
  return (
    <LazyCanvas
      className="absolute inset-0"
      camera={{ position: [0, 0.1, 8.8], fov: 32, near: 0.1, far: 50 }}
      onPointerMissed={() => s.select(null)}
      fallback={<CanvasFallback />}
    >
      <SceneLighting />
      <Heart
        selected={s.selected}
        hovered={s.hovered}
        onSelect={s.select}
        onHover={s.setHovered}
        bpm={s.playing ? s.bpm : 0}
        showLabels={s.labels}
        showFlow={s.flow}
        isolate={s.isolate}
        interactive
      />
      <OrbitControls
        makeDefault
        enablePan={false}
        enableZoom={false}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.6}
        minPolarAngle={Math.PI * 0.22}
        maxPolarAngle={Math.PI * 0.78}
      />
    </LazyCanvas>
  )
}

function CanvasFallback() {
  return (
    <div className="grid h-full w-full place-items-center">
      <p className="annot text-ash">3D view unavailable · use the structure list</p>
    </div>
  )
}
