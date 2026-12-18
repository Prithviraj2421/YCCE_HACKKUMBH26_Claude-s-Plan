import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@/components/three/SafeHtml'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  LineBasicMaterial,
  LineSegments,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three'
import { PALETTE, damp } from './specimenMaterials'

export type SurfaceFn = 'ripple' | 'saddle' | 'gaussian'
export type MathSurfaceProps = { fn?: SurfaceFn; animate?: boolean }

const HALF = 1.4
const FLOOR = -0.78
const TOP = 0.95
const FN_INDEX: Record<SurfaceFn, number> = { ripple: 0, saddle: 1, gaussian: 2 }

const vertexShader = /* glsl */ `
uniform vec3 uW;
uniform float uTime;
varying float vH;
varying vec3 vPos;

float fRipple(vec2 p) {
  float r = length(p);
  return 0.3 * cos(6.2 * r - uTime * 1.4) * exp(-0.85 * r);
}
float fSaddle(vec2 p) { return 0.3 * (p.x * p.x - p.y * p.y); }
float fGauss(vec2 p) { return (0.92 + 0.04 * sin(uTime * 0.8)) * exp(-dot(p, p) / 0.36) - 0.18; }

void main() {
  vec3 p = position;
  float h = uW.x * fRipple(p.xz) + uW.y * fSaddle(p.xz) + uW.z * fGauss(p.xz);
  p.y = h;
  vH = h;
  vPos = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`

const fragmentShader = /* glsl */ `
uniform vec3 uFill;
uniform vec3 uLine;
uniform vec3 uAccent;
varying float vH;
varying vec3 vPos;

float gridLine(float v) {
  float w = fwidth(v);
  float l = abs(fract(v - 0.5) - 0.5) / max(w, 1e-4);
  return 1.0 - min(l, 1.0);
}

void main() {
  // topographic iso-contours of z = f(x, y)
  float contour = gridLine(vH * 14.0);
  float major = gridLine(vH * 14.0 / 5.0);
  // faint parameter grid (every 0.2 units)
  float gx = gridLine(vPos.x * 5.0);
  float gz = gridLine(vPos.z * 5.0);
  float grid = max(gx, gz);

  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
  float diff = 0.35 + 0.65 * abs(dot(n, normalize(vec3(-0.5, 0.85, 0.35))));
  // paper-stock fill with soft shading; ink grid/contours; bronze majors
  vec3 col = uFill * (0.74 + diff * 0.3);
  col = mix(col, uLine, grid * 0.1);
  col = mix(col, uLine, contour * 0.55);
  col = mix(col, uAccent, major * 0.9);

  // hairline border at the edge of the domain
  float edge = max(abs(vPos.x), abs(vPos.z));
  float border = 1.0 - min(abs(edge - ${HALF.toFixed(3)} + 0.006) / max(fwidth(edge), 1e-4), 1.0);
  col = mix(col, uLine, border * 0.7);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

function buildAxes() {
  const v: number[] = []
  const seg = (a: [number, number, number], b: [number, number, number]) => v.push(...a, ...b)
  // floor frame
  seg([-HALF, FLOOR, -HALF], [HALF, FLOOR, -HALF])
  seg([HALF, FLOOR, -HALF], [HALF, FLOOR, HALF])
  seg([HALF, FLOOR, HALF], [-HALF, FLOOR, HALF])
  seg([-HALF, FLOOR, HALF], [-HALF, FLOOR, -HALF])
  // vertical axis at the back-left corner
  seg([-HALF, FLOOR, -HALF], [-HALF, TOP, -HALF])
  const tick = 0.05
  for (let i = -HALF; i <= HALF + 1e-6; i += 0.35) {
    // x ticks along the front edge, z ticks along the left edge
    seg([i, FLOOR, HALF], [i, FLOOR, HALF + tick])
    seg([-HALF, FLOOR, i], [-HALF - tick, FLOOR, i])
  }
  for (let y = FLOOR; y <= TOP + 1e-6; y += (TOP - FLOOR) / 6) {
    seg([-HALF, y, -HALF], [-HALF - tick, y, -HALF])
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(new Float32Array(v), 3))
  return geo
}

const axisLabelStyle = {
  pointerEvents: 'none' as const,
  fontFamily: 'var(--font-mono)',
  fontSize: 10,
  letterSpacing: '0.08em',
  color: PALETTE.stone,
  transform: 'translate(-50%, -50%)',
  userSelect: 'none' as const,
}

/**
 * Mathematics specimen: z = f(x, y) as a topographic surface — iso-contour
 * lines in ink, bronze major contours, a faint parameter grid, framed by axes and
 * tick marks. Switching `fn` morphs smoothly between surfaces.
 */
export function MathSurface({ fn = 'ripple', animate = true }: MathSurfaceProps) {
  const weights = useRef(new Vector3().setComponent(FN_INDEX[fn], 1))
  const time = useRef(0)

  const res = useMemo(() => {
    const geo = new PlaneGeometry(HALF * 2, HALF * 2, 140, 140)
    geo.rotateX(-Math.PI / 2)
    const mat = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      side: DoubleSide,
      // exact paper/ink/bronze colours: no ACES on this illustrative shader
      toneMapped: false,
      uniforms: {
        uW: { value: new Vector3() },
        uTime: { value: 0 },
        uFill: { value: new Color(PALETTE.surface) },
        uLine: { value: new Color(PALETTE.porcelain) },
        uAccent: { value: new Color(PALETTE.accent) },
      },
    })
    const axesGeo = buildAxes()
    const axesMat = new LineBasicMaterial({ color: new Color(PALETTE.porcelain), transparent: true, opacity: 0.4 })
    const axes = new LineSegments(axesGeo, axesMat)
    return { geo, mat, axes, axesGeo, axesMat }
  }, [])

  useEffect(
    () => () => {
      res.geo.dispose()
      res.mat.dispose()
      res.axesGeo.dispose()
      res.axesMat.dispose()
    },
    [res],
  )

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const idx = FN_INDEX[fn]
    const w = weights.current
    w.set(damp(w.x, idx === 0 ? 1 : 0, 3, dt), damp(w.y, idx === 1 ? 1 : 0, 3, dt), damp(w.z, idx === 2 ? 1 : 0, 3, dt))
    if (animate) time.current += dt
    res.mat.uniforms.uW.value.copy(w)
    res.mat.uniforms.uTime.value = time.current
  })

  return (
    <group name="math-surface">
      <mesh geometry={res.geo} material={res.mat} raycast={() => null} />
      <primitive object={res.axes} />
      <Html position={[HALF + 0.22, FLOOR, HALF]} zIndexRange={[20, 0]} style={axisLabelStyle}>
        <span aria-hidden="true">x</span>
      </Html>
      <Html position={[-HALF - 0.26, FLOOR, 0]} zIndexRange={[20, 0]} style={axisLabelStyle}>
        <span aria-hidden="true">y</span>
      </Html>
      <Html position={[-HALF, TOP + 0.16, -HALF]} zIndexRange={[20, 0]} style={axisLabelStyle}>
        <span aria-hidden="true">z</span>
      </Html>
    </group>
  )
}
