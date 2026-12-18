import { Environment, Lightformer } from '@react-three/drei'

export type SceneLightingProps = { intensity?: number }

/**
 * Shared museum lighting for every specimen: a soft key from the upper left,
 * a faint cool rim from behind, low ambient, and a tiny procedural environment
 * (Lightformers only — no HDR files are fetched) so physical materials get
 * believable reflections. Rendered once (frames=1) at low resolution.
 */
export function SceneLighting({ intensity = 1 }: SceneLightingProps) {
  const k = Math.max(0, intensity)
  return (
    <>
      <ambientLight intensity={0.18 * k} color="#e9e6de" />
      <hemisphereLight intensity={0.25 * k} color="#edece7" groundColor="#0b0c0d" />
      {/* key: soft, warm-neutral, upper left front */}
      <directionalLight position={[-4, 5, 4]} intensity={2.1 * k} color="#f3efe6" />
      {/* fill: very low from the right */}
      <directionalLight position={[5, 0.5, 2]} intensity={0.32 * k} color="#d8dbe0" />
      {/* rim: cool, from behind */}
      <directionalLight position={[1.5, 2.5, -6]} intensity={1.15 * k} color="#aebdd3" />
      <Environment resolution={64} frames={1} environmentIntensity={0.38 * k}>
        <Lightformer form="rect" intensity={2.2} color="#f2eee6" position={[-4, 4, 3]} scale={[5, 3, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.9} color="#b5c2d6" position={[2, 2, -5]} scale={[6, 2, 1]} target={[0, 0, 0]} />
        <Lightformer form="ring" intensity={0.6} color="#c9b88f" position={[5, -1, 2]} scale={2} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.35} color="#ffffff" position={[0, -5, 0]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
      </Environment>
    </>
  )
}
