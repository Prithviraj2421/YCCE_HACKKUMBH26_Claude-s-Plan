import {
  BufferGeometry,
  CatmullRomCurve3,
  Euler,
  Matrix4,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { HeartPart } from '@/data/heart'

/**
 * Procedural anatomy for the heart specimen.
 * Anterior view: the patient's right is the viewer's LEFT (−x), apex points down
 * and to the viewer's right, ventricles low, atria high, great vessels above.
 * Every coordinate here is in "heart space"; the group is re-centred by HEART_OFFSET.
 */

type V3 = [number, number, number]

type Lobe = { offset: V3; radii: V3 }

type ChamberSpec = {
  kind: 'chamber'
  radii: V3
  /** how strongly the lower half narrows toward a point (apex) */
  taper: number
  /** flattening of the upper cap (atrio-ventricular base) */
  capFlat: number
  rotation: V3
  seed: number
  lobes?: Lobe[]
}

type VesselSpec = {
  kind: 'vessel'
  /** each entry is a separate tube merged into the same part */
  tubes: { points: V3[]; radius: number; taperTo?: number }[]
}

export type PartSpec = {
  part: HeartPart
  /** pivot used for the beat pulse (also mesh position) */
  center: V3
  /** contraction group used by the beat */
  beat: 'atrium' | 'ventricle' | 'artery' | 'vein'
  /** tissue colour (desaturated) */
  color: string
  /** where the annotation leader line starts, heart space */
  anchor: V3
  side: 'left' | 'right'
  shape: ChamberSpec | VesselSpec
}

// tuned for a light paper page: slightly richer so the tissue doesn't wash out
const OXY = '#9c4a40'
const OXY_VESSEL = '#a5564a'
const DEOXY = '#4f6385'
const DEOXY_VESSEL = '#5a6e92'
const VEIN = '#4b5c78'

export const HEART_PARTS: PartSpec[] = [
  {
    part: 'leftVentricle',
    center: [0.42, -0.45, -0.12],
    beat: 'ventricle',
    color: OXY,
    anchor: [1.0, -0.55, 0.15],
    side: 'right',
    shape: {
      kind: 'chamber',
      radii: [0.64, 1.0, 0.6],
      taper: 0.56,
      capFlat: 0.25,
      rotation: [-0.3, 0.1, 0.5],
      seed: 1.3,
    },
  },
  {
    part: 'rightVentricle',
    center: [-0.24, -0.4, 0.3],
    beat: 'ventricle',
    color: DEOXY,
    anchor: [-0.62, -0.78, 0.55],
    side: 'left',
    shape: {
      kind: 'chamber',
      radii: [0.6, 0.82, 0.47],
      taper: 0.46,
      capFlat: 0.3,
      rotation: [-0.15, 0.25, 0.4],
      seed: 2.7,
      // infundibulum: the outflow tract rising toward the pulmonary trunk
      lobes: [{ offset: [0.02, 0.5, 0.18], radii: [0.26, 0.34, 0.24] }],
    },
  },
  {
    part: 'rightAtrium',
    center: [-0.82, 0.22, 0.02],
    beat: 'atrium',
    color: DEOXY,
    anchor: [-1.28, 0.18, 0.15],
    side: 'left',
    shape: {
      kind: 'chamber',
      radii: [0.47, 0.54, 0.45],
      taper: 0.12,
      capFlat: 0.05,
      rotation: [0, 0, -0.2],
      seed: 4.1,
      // right auricle reaching toward the aortic root
      lobes: [{ offset: [0.24, 0.36, 0.3], radii: [0.25, 0.16, 0.19] }],
    },
  },
  {
    part: 'leftAtrium',
    center: [0.38, 0.4, -0.5],
    beat: 'atrium',
    color: OXY,
    anchor: [1.05, 0.5, -0.2],
    side: 'right',
    shape: {
      kind: 'chamber',
      radii: [0.56, 0.37, 0.36],
      taper: 0.12,
      capFlat: 0.05,
      rotation: [0.1, 0, 0.08],
      seed: 5.9,
      // left auricle peeking forward above the left ventricle
      lobes: [{ offset: [0.44, 0.02, 0.36], radii: [0.21, 0.13, 0.22] }],
    },
  },
  {
    part: 'aorta',
    center: [0.25, 0.9, -0.5],
    beat: 'artery',
    color: OXY_VESSEL,
    anchor: [0.5, 1.5, -0.55],
    side: 'right',
    shape: {
      kind: 'vessel',
      tubes: [
        {
          points: [
            [0.02, 0.2, -0.08],
            [-0.08, 0.72, -0.02],
            [-0.06, 1.14, -0.06],
            [0.12, 1.42, -0.3],
            [0.44, 1.44, -0.62],
            [0.62, 1.12, -0.94],
            [0.62, 0.58, -1.06],
            [0.6, -0.05, -1.06],
          ],
          radius: 0.19,
          taperTo: 0.165,
        },
        // brachiocephalic, left common carotid, left subclavian
        { points: [[-0.01, 1.3, -0.16], [-0.06, 1.52, -0.14], [-0.12, 1.74, -0.1]], radius: 0.07, taperTo: 0.06 },
        { points: [[0.2, 1.4, -0.36], [0.21, 1.58, -0.34], [0.22, 1.78, -0.33]], radius: 0.055, taperTo: 0.05 },
        { points: [[0.36, 1.4, -0.52], [0.4, 1.57, -0.53], [0.46, 1.74, -0.55]], radius: 0.058, taperTo: 0.05 },
      ],
    },
  },
  {
    part: 'pulmonaryArtery',
    center: [0.1, 0.8, 0.25],
    beat: 'artery',
    color: DEOXY_VESSEL,
    anchor: [0.12, 0.62, 0.72],
    side: 'right',
    shape: {
      kind: 'vessel',
      tubes: [
        {
          points: [
            [-0.24, 0.12, 0.5],
            [-0.12, 0.5, 0.6],
            [0.08, 0.84, 0.46],
            [0.2, 1.0, 0.2],
          ],
          radius: 0.165,
          taperTo: 0.15,
        },
        // left pulmonary artery (viewer's right), sweeping back
        { points: [[0.18, 0.99, 0.22], [0.55, 1.04, 0.04], [0.96, 0.98, -0.18]], radius: 0.115, taperTo: 0.09 },
        // right pulmonary artery, passing beneath the arch behind the ascending aorta
        {
          points: [[0.2, 0.99, 0.18], [0.16, 0.97, -0.28], [-0.2, 0.96, -0.44], [-0.68, 0.94, -0.42]],
          radius: 0.11,
          taperTo: 0.085,
        },
      ],
    },
  },
  {
    part: 'venaCava',
    center: [-0.79, 0.25, -0.08],
    beat: 'vein',
    color: VEIN,
    anchor: [-0.95, 1.3, 0.0],
    side: 'left',
    shape: {
      kind: 'vessel',
      tubes: [
        // superior vena cava
        { points: [[-0.77, 1.48, -0.1], [-0.79, 1.0, -0.06], [-0.81, 0.58, -0.02]], radius: 0.15, taperTo: 0.16 },
        // inferior vena cava
        { points: [[-0.78, -0.16, -0.1], [-0.76, -0.55, -0.14], [-0.72, -0.98, -0.2]], radius: 0.16, taperTo: 0.155 },
      ],
    },
  },
]

/** Shift so the specimen is centred on the origin (fits in a ~1.6 radius sphere). */
export const HEART_OFFSET: V3 = [-0.06, -0.2, 0.22]

/** Deterministic low-frequency displacement so chambers read as tissue, not primitives. */
function organicNoise(x: number, y: number, z: number, seed: number) {
  return (
    Math.sin(2.9 * x + seed) * Math.sin(2.3 * y + seed * 1.7) * Math.sin(3.1 * z + seed * 0.6) * 0.55 +
    Math.sin(6.1 * x + 5.3 * y + seed * 2.1) * 0.18 +
    Math.sin(5.7 * z - 4.4 * y + seed) * 0.14
  )
}

function deformedSphere(
  radii: V3,
  taper: number,
  capFlat: number,
  seed: number,
  amp: number,
  wSeg: number,
  hSeg: number,
) {
  const geo = new SphereGeometry(1, wSeg, hSeg)
  const pos = geo.attributes.position
  const v = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const y = v.y
    // lower half narrows toward an apex; upper cap slightly flattened
    const k = y < 0 ? Math.max(0.06, 1 + y * taper * (0.6 + 0.4 * -y)) : 1 - y * y * capFlat * 0.35
    v.x *= k
    v.z *= k
    if (y > 0) v.y *= 1 - capFlat * 0.25
    const n = organicNoise(v.x, v.y, v.z, seed) * amp
    const len = v.length() || 1
    v.multiplyScalar((len + n) / len)
    v.set(v.x * radii[0], v.y * radii[1], v.z * radii[2])
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  geo.computeVertexNormals()
  return geo
}

function buildChamber(spec: ChamberSpec, detail: 'high' | 'low') {
  const [w, h] = detail === 'high' ? [56, 40] : [16, 12]
  const amp = detail === 'high' ? 0.035 : 0
  const parts: BufferGeometry[] = [deformedSphere(spec.radii, spec.taper, spec.capFlat, spec.seed, amp, w, h)]
  for (const lobe of spec.lobes ?? []) {
    const g = deformedSphere(lobe.radii, 0.2, 0, spec.seed + 3.3, amp * 0.6, Math.round(w * 0.6), Math.round(h * 0.6))
    g.translate(lobe.offset[0], lobe.offset[1], lobe.offset[2])
    parts.push(g)
  }
  const merged = parts.length > 1 ? mergeGeometries(parts, false) : parts[0]
  if (merged !== parts[0]) parts.forEach((p) => p.dispose())
  merged.applyMatrix4(new Matrix4().makeRotationFromEuler(new Euler(...spec.rotation)))
  return merged
}

/** Tube with linearly tapering radius (TubeGeometry is constant radius, so we rescale rings). */
function taperedTube(points: V3[], radius: number, taperTo: number | undefined, tubular: number, radial: number) {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)), false, 'centripetal')
  const geo = new TubeGeometry(curve, tubular, radius, radial, false)
  if (taperTo !== undefined && taperTo !== radius) {
    const pos = geo.attributes.position
    const v = new Vector3()
    const c = new Vector3()
    for (let i = 0; i <= tubular; i++) {
      const t = i / tubular
      curve.getPointAt(t, c)
      const s = (radius + (taperTo - radius) * t) / radius
      for (let j = 0; j <= radial; j++) {
        const idx = i * (radial + 1) + j
        v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(s).add(c)
        pos.setXYZ(idx, v.x, v.y, v.z)
      }
    }
    geo.computeVertexNormals()
  }
  return geo
}

function buildVessel(spec: VesselSpec, detail: 'high' | 'low', hitPad: number) {
  const tubes = spec.tubes.map((t) =>
    detail === 'high'
      ? taperedTube(t.points, t.radius, t.taperTo, 72, 28)
      : taperedTube(t.points, t.radius + hitPad, (t.taperTo ?? t.radius) + hitPad, 16, 8),
  )
  const merged = tubes.length > 1 ? mergeGeometries(tubes, false) : tubes[0]
  if (merged !== tubes[0]) tubes.forEach((g) => g.dispose())
  return merged
}

/**
 * Builds the visual (high detail) and hit (low detail, slightly padded) geometry
 * for a part, both expressed relative to the part's pivot `center`.
 */
export function buildPartGeometry(spec: PartSpec) {
  const s = spec.shape
  let visual: BufferGeometry
  let hit: BufferGeometry
  if (s.kind === 'chamber') {
    visual = buildChamber(s, 'high')
    hit = buildChamber(s, 'low')
  } else {
    visual = buildVessel(s, 'high', 0)
    hit = buildVessel(s, 'low', 0.06)
    // vessels are authored in heart space: move them into pivot space
    visual.translate(-spec.center[0], -spec.center[1], -spec.center[2])
    hit.translate(-spec.center[0], -spec.center[1], -spec.center[2])
  }
  visual.computeBoundingSphere()
  hit.computeBoundingSphere()
  return { visual, hit }
}

/** Illustrative blood paths (heart space) for the flow markers. */
export const FLOW_PATHS: { kind: 'deoxygenated' | 'oxygenated'; points: V3[] }[] = [
  {
    kind: 'deoxygenated',
    points: [
      [-0.77, 1.5, -0.1],
      [-0.8, 0.62, -0.02],
      [-0.82, 0.2, 0.05],
      [-0.55, -0.25, 0.28],
      [-0.28, -0.55, 0.36],
      [-0.26, -0.05, 0.5],
      [-0.12, 0.5, 0.6],
      [0.08, 0.84, 0.46],
      [0.2, 1.0, 0.2],
      [0.55, 1.04, 0.04],
      [0.96, 0.98, -0.18],
    ],
  },
  {
    kind: 'oxygenated',
    points: [
      [1.05, 0.42, -0.6],
      [0.4, 0.4, -0.5],
      [0.3, 0.0, -0.3],
      [0.55, -0.65, -0.1],
      [0.78, -1.1, 0.02],
      [0.3, -0.45, -0.05],
      [0.02, 0.2, -0.08],
      [-0.08, 0.72, -0.02],
      [-0.06, 1.14, -0.06],
      [0.12, 1.42, -0.3],
      [0.44, 1.44, -0.62],
      [0.62, 1.12, -0.94],
      [0.62, 0.58, -1.06],
      [0.6, -0.05, -1.06],
    ],
  },
]

/**
 * Cached per part: the heart appears in four canvases and its geometry is
 * deterministic, so it is built once per page (~150–250 ms of main thread
 * saved per additional heart). Shared geometries are never disposed.
 */
const partGeometryCache = new Map<string, ReturnType<typeof buildPartGeometry>>()
export function getPartGeometry(spec: PartSpec) {
  let g = partGeometryCache.get(spec.part)
  if (!g) {
    g = buildPartGeometry(spec)
    partGeometryCache.set(spec.part, g)
  }
  return g
}
