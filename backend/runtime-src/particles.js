// GPU particle material adapted from Particle Specimen Atlas
// (https://github.com/vikramlingam/particle-specimen-atlas, src/shaders/particleShaders.ts,
//  MIT License, Copyright (c) 2026 Vikram Lingam). Simplex noise: Ashima Arts (MIT).
// Adaptation: morph + specimen kinematics removed; positions are driven per-frame by
// the generated simulation, curl noise kept as optional low-amplitude shimmer.
import * as THREE from "three";

const vertex = /* glsl */ `
precision highp float;
attribute vec3 aColor;
attribute float aScale;
uniform float uTime;
uniform float uNoiseScale;
uniform float uNoiseSpeed;
uniform float uNoiseAmplitude;
uniform float uSize;
uniform float uPixelRatio;
uniform float uAlpha;
uniform float uLight;
uniform vec3 uTint;
varying vec3 vColor;
varying float vAlpha;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
vec3 curlNoise(vec3 p) {
  const float e = 0.015;
  vec3 dx = vec3(e, 0.0, 0.0); vec3 dy = vec3(0.0, e, 0.0); vec3 dz = vec3(0.0, 0.0, e);
  float p_x_y1 = snoise(p + dy + vec3(0.0, 17.1, 31.4));
  float p_x_y0 = snoise(p - dy + vec3(0.0, 17.1, 31.4));
  float p_x_z1 = snoise(p + dz + vec3(0.0, 17.1, 31.4));
  float p_x_z0 = snoise(p - dz + vec3(0.0, 17.1, 31.4));
  float p_y_x1 = snoise(p + dx + vec3(53.2, 0.0, 71.9));
  float p_y_x0 = snoise(p - dx + vec3(53.2, 0.0, 71.9));
  float p_y_z1 = snoise(p + dz + vec3(53.2, 0.0, 71.9));
  float p_y_z0 = snoise(p - dz + vec3(53.2, 0.0, 71.9));
  float p_z_x1 = snoise(p + dx + vec3(89.3, 43.7, 0.0));
  float p_z_x0 = snoise(p - dx + vec3(89.3, 43.7, 0.0));
  float p_z_y1 = snoise(p + dy + vec3(89.3, 43.7, 0.0));
  float p_z_y0 = snoise(p - dy + vec3(89.3, 43.7, 0.0));
  float x = (p_z_y1 - p_z_y0) - (p_y_z1 - p_y_z0);
  float y = (p_x_z1 - p_x_z0) - (p_z_x1 - p_z_x0);
  float z = (p_y_x1 - p_y_x0) - (p_x_y1 - p_x_y0);
  return vec3(x, y, z) / (2.0 * e);
}
void main() {
  vec3 pos = position;
  if (uNoiseAmplitude > 0.0) {
    pos += curlNoise(pos * uNoiseScale + vec3(uTime * uNoiseSpeed * 0.25)) * uNoiseAmplitude;
  }
  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float pointSize = (uSize * aScale * uPixelRatio * 55.0) / -mvPosition.z;
  gl_PointSize = clamp(pointSize, 0.6, 24.0);
  // light backgrounds: deepen colours and raise opacity (additive glow is invisible on white)
  vColor = mix(aColor, aColor * 0.62, uLight) * uTint;
  vAlpha = mix(uAlpha, min(1.0, uAlpha * 1.35 + 0.15), uLight);
}`;

const fragment = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 coord = gl_PointCoord - vec2(0.5);
  float dist = length(coord);
  if (dist > 0.5) discard;
  float edge = smoothstep(0.5, 0.08, dist);
  gl_FragColor = vec4(vColor, pow(edge, 1.25) * vAlpha);
}`;

/**
 * particles({ count, color, size, alpha, noise, positions, colors, scales })
 * Returns { points, positions, colors, setPosition(i,x,y,z), setColor(i,r,g,b), commit() }.
 * The simulation owns the positions: write them every frame then call commit().
 */
const LIVE = new Set();
let currentTheme = "dark";
function applyTheme(m, theme) {
  m.uniforms.uLight.value = theme === "light" ? 1 : 0;
  m.blending = theme === "light" ? THREE.NormalBlending : THREE.AdditiveBlending;
  m.needsUpdate = true;
}
/** Switch every live particle material between additive (dark) and normal (light) blending. */
export function setParticleTheme(theme) {
  currentTheme = theme;
  for (const m of LIVE) applyTheme(m, theme);
}

export function createParticles(opts = {}) {
  const count = Math.max(1, Math.min(opts.count ?? 2000, 200000));
  const positions = opts.positions instanceof Float32Array ? opts.positions : new Float32Array(count * 3);
  const colors = opts.colors instanceof Float32Array ? opts.colors : new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const base = new THREE.Color(opts.color ?? "#58E5FF");
  for (let i = 0; i < count; i++) {
    if (!(opts.colors instanceof Float32Array)) { colors[i * 3] = base.r; colors[i * 3 + 1] = base.g; colors[i * 3 + 2] = base.b; }
    scales[i] = opts.scales ? opts.scales[i] : 0.6 + 0.8 * ((i * 9301 + 49297) % 233280) / 233280;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uNoiseScale: { value: opts.noiseScale ?? 0.6 },
      uNoiseSpeed: { value: opts.noiseSpeed ?? 0.6 },
      uNoiseAmplitude: { value: opts.noise ?? 0 },
      uSize: { value: opts.size ?? 0.35 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uAlpha: { value: opts.alpha ?? 0.85 },
      uLight: { value: currentTheme === "light" ? 1 : 0 },
      uTint: { value: new THREE.Color(1, 1, 1) },
    },
  });
  // Standard-material shims so generated code can recolour/fade particles like any mesh:
  // material.color.set(...) tints, material.opacity fades, material.emissive is accepted (no-op).
  material.color = material.uniforms.uTint.value;
  material.emissive = new THREE.Color(0, 0, 0);
  material.emissiveIntensity = 0;
  Object.defineProperty(material, "opacity", { get: () => material.uniforms.uAlpha.value, set: (v) => { if (material.uniforms) material.uniforms.uAlpha.value = Number(v); }, configurable: true });
  applyTheme(material, currentTheme);
  LIVE.add(material);
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return {
    points,
    positions,
    colors,
    count,
    material,
    setPosition(i, x, y, z) { positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = z; },
    setColor(i, r, g, b) { colors[i * 3] = r; colors[i * 3 + 1] = g; colors[i * 3 + 2] = b; },
    commit() {
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.aColor.needsUpdate = true;
    },
    tick(t) { material.uniforms.uTime.value = t; },
    release() { LIVE.delete(material); },
  };
}
