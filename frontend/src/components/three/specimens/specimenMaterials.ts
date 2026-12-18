import { BackSide, Color, DoubleSide, FrontSide, MeshBasicMaterial, MeshPhysicalMaterial } from 'three'

/** Design-system colours, mirrored from src/styles/index.css for WebGL use. */
export const PALETTE = {
  obsidian: '#090a0b',
  graphite: '#151719',
  surface: '#202224',
  hairline: '#2a2d30',
  porcelain: '#edece7',
  stone: '#92958f',
  ash: '#5e615d',
  accent: '#c9b88f',
  accentDim: '#8a7d5f',
  blood: '#b0473f',
  vein: '#5a6f8f',
  sage: '#8fa58c',
} as const

export type TissueUniforms = {
  /** 0 = lit tissue, 1 = flat textbook line-art fill */
  uFlat: { value: number }
  /** 0..1 champagne fresnel highlight (selection / hover) */
  uHighlight: { value: number }
  uFill: { value: Color }
  uLine: { value: Color }
  uAccent: { value: Color }
}

/**
 * Semi-matte wet-tissue material with two extra controls injected into the
 * physical shader: a champagne fresnel rim for selection, and a crossfade to a
 * flat, unlit illustration fill with a porcelain silhouette edge.
 */
export function createTissueMaterial(color: string, opts: { doubleSide?: boolean } = {}) {
  const base = new Color(color)
  const uniforms: TissueUniforms = {
    uFlat: { value: 0 },
    uHighlight: { value: 0 },
    uFill: { value: base.clone().lerp(new Color(PALETTE.graphite), 0.45) },
    uLine: { value: new Color(PALETTE.porcelain) },
    uAccent: { value: new Color(PALETTE.accent) },
  }
  const material = new MeshPhysicalMaterial({
    color: base,
    roughness: 0.52,
    metalness: 0,
    sheen: 0.55,
    sheenRoughness: 0.45,
    sheenColor: new Color('#d9c2b8'),
    clearcoat: 0.28,
    clearcoatRoughness: 0.42,
    side: opts.doubleSide ? DoubleSide : FrontSide,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uFlat;
uniform float uHighlight;
uniform vec3 uFill;
uniform vec3 uLine;
uniform vec3 uAccent;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
{
  vec3 vd = normalize(vViewPosition);
  float ndv = clamp(abs(dot(normalize(normal), vd)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.6);
  vec3 lit = gl_FragColor.rgb + uAccent * (fres * 1.15 + 0.05) * uHighlight;
  float edge = smoothstep(0.55, 0.92, 1.0 - ndv);
  vec3 flatCol = mix(uFill, uLine, edge * 0.85);
  flatCol = mix(flatCol, mix(uFill, uAccent, 0.55), uHighlight * 0.8);
  gl_FragColor.rgb = mix(lit, flatCol, uFlat);
}`,
      )
  }
  material.customProgramCacheKey = () => `axiom-tissue-${opts.doubleSide ? 'ds' : 'fs'}`
  return { material, uniforms }
}

export type OutlineUniforms = { uOutline: { value: number } }

/**
 * Inverted-hull contour: back faces pushed out along the normal, drawn in
 * porcelain. Reads as a clean ink outline when the specimen is flattened.
 */
export function createOutlineMaterial(width: number) {
  const uniforms: OutlineUniforms = { uOutline: { value: width } }
  const material = new MeshBasicMaterial({
    color: new Color(PALETTE.porcelain),
    side: BackSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uOutline;`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position) + normalize(normal) * uOutline;`)
  }
  material.customProgramCacheKey = () => 'axiom-outline'
  return { material, uniforms }
}

export const damp = (current: number, target: number, lambda: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-lambda * dt))

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Sets document cursor for interactive specimens. */
export function setCursor(kind: 'pointer' | 'auto') {
  if (typeof document !== 'undefined') document.body.style.cursor = kind
}
