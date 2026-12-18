import { Environment, Lightformer } from '@react-three/drei'

export type SceneLightingProps = { intensity?: number }

/**
 * Shared museum lighting for every specimen, tuned for a light paper page:
 * a soft warm-neutral key from the upper left, a gentle fill, a faint cool rim
 * from behind, raised ambient (so shadows stay clean, not muddy), and a tiny procedural environment
 * (Lightformers only — no HDR files are fetched) so physical materials get
 * believable reflections. Rendered once (frames=1) at low resolution.
 */
export function SceneLighting({ intensity = 1 }: SceneLightingProps) {
  const k = Math.max(0, intensity)
  return (
    <>
      <ambientLight intensity={0.42 * k} color="#f2efe8" />
      <hemisphereLight intensity={0.55 * k} color="#f7f5f0" groundColor="#b9b2a5" />
      {/* key: soft, warm-neutral, upper left front */}
      <directionalLight position={[-4, 5, 4]} intensity={2.0 * k} color="#f6f1e7" />
      {/* fill: very low from the right */}
      <directionalLight position={[5, 0.5, 2]} intensity={0.55 * k} color="#e6e8eb" />
      {/* rim: cool, from behind */}
      <directionalLight position={[1.5, 2.5, -6]} intensity={0.7 * k} color="#c3cedd" />
      <Environment resolution={64} frames={1} environmentIntensity={0.55 * k}>
        <Lightformer form="rect" intensity={2.2} color="#f6f2ea" position={[-4, 4, 3]} scale={[5, 3, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.8} color="#c3cedd" position={[2, 2, -5]} scale={[6, 2, 1]} target={[0, 0, 0]} />
        <Lightformer form="ring" intensity={0.6} color="#b8955a" position={[5, -1, 2]} scale={2} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.6} color="#f5f3ee" position={[0, -5, 0]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
      </Environment>
    </>
  )
}
