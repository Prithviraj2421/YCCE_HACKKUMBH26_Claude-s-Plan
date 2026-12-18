/**
 * GLSL for the hero specimen. Kept as plain strings so they are tree-shaken
 * with the hero chunk and can be reused by other canvases (FinalCTA).
 */

/* 3D simplex noise — Ashima Arts / Stefan Gustavson (MIT). */
export const SIMPLEX_3D = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+10.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 105.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
`

/**
 * Core vertex shader. The geometry is a unit icosphere; each vertex is pushed
 * along its normal by a slowly domain-warped noise field. Normals come from
 * finite differences on the sphere so lighting follows the displaced surface.
 */
export const SPECIMEN_VERT = /* glsl */ `
uniform float uTime;
uniform float uAmp;
uniform float uFreq;
uniform float uRadius;
varying float vH;
varying vec3 vN;
varying vec3 vViewPos;
varying vec3 vObj;
${SIMPLEX_3D}
float field(vec3 p){
  vec3 q = p * uFreq;
  float warp = snoise(q * 0.55 + vec3(0.0, uTime * 0.35, 1.7));
  float n = snoise(q + warp * 0.65 + vec3(0.0, 0.0, uTime));
  n += 0.42 * snoise(q * 2.07 + vec3(uTime * 0.6, 3.1, -uTime * 0.25));
  return n;
}
vec3 displaced(vec3 n){ return n * uRadius * (1.0 + uAmp * field(n)); }
void main(){
  vec3 nrm = normalize(position);
  vec3 helper = abs(nrm.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 tang = normalize(cross(nrm, helper));
  vec3 bit = normalize(cross(nrm, tang));
  float e = 0.012;
  float h = field(nrm);
  vec3 p0 = nrm * uRadius * (1.0 + uAmp * h);
  vec3 p1 = displaced(normalize(nrm + tang * e));
  vec3 p2 = displaced(normalize(nrm + bit * e));
  vec3 N = normalize(cross(p1 - p0, p2 - p0));
  if (dot(N, nrm) < 0.0) N = -N;
  vH = h;
  vObj = p0;
  vN = normalize(normalMatrix * N);
  vec4 mv = modelViewMatrix * vec4(p0, 1.0);
  vViewPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`

/**
 * Core fragment shader (light "printed on paper" theme): pale paper-stock
 * body with soft wrapped diffuse shading so it still reads as a sphere,
 * topographic iso-contours of the displacement height drawn in ink
 * (anti-aliased with fwidth, a major contour every 5th level, slightly
 * lighter towards the limb and the shadow side as a depth cue), a faint
 * bronze hint on the highest ridges and a soft darker edge instead of a
 * bright fresnel rim.
 */
export const SPECIMEN_FRAG = /* glsl */ `
uniform vec3 uBody;
uniform vec3 uLine;
uniform vec3 uRim;
uniform vec3 uAccent;
uniform vec3 uLight;
uniform float uDensity;
uniform float uLineAlpha;
uniform float uRimStrength;
uniform float uFade;
varying float vH;
varying vec3 vN;
varying vec3 vViewPos;
varying vec3 vObj;

float contour(float v, float width){
  float fw = max(fwidth(v), 1e-4);
  float d = abs(fract(v + 0.5) - 0.5);
  float l = 1.0 - smoothstep(fw * (width - 0.5), fw * (width + 0.75), d);
  // suppress moire where lines become denser than pixels (silhouettes)
  return l * (1.0 - smoothstep(0.22, 0.48, fw));
}

void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(-vViewPos);
  vec3 L = normalize(uLight);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float wrap = clamp((dot(N, L) + 0.35) / 1.35, 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.4);
  float spec = pow(max(dot(reflect(-L, N), V), 0.0), 28.0);

  float v = vH * uDensity;
  float minor = contour(v, 0.55);
  float major = contour(v / 5.0, 0.9);
  // faint orthogonal meridian family, read as a measurement lattice
  float lat = contour(vObj.y * 7.0, 0.4) * 0.1;

  // paper body: lit side close to the page, shadow side a soft warm grey
  vec3 col = uBody * (0.74 + 0.3 * wrap);
  // ink lines, a touch lighter towards the limb and on the shadow side
  float lines = clamp(minor * 0.38 + major * 0.62 + lat, 0.0, 1.0) * uLineAlpha;
  lines *= (0.5 + 0.5 * ndv) * (0.72 + 0.28 * wrap);
  col = mix(col, uLine, lines);
  // bronze hint on the highest ridges only
  col = mix(col, uAccent, smoothstep(0.9, 1.35, vH) * 0.14 * wrap);
  col += vec3(1.0) * spec * 0.04;
  // soft darker edge so the pale sphere separates from the paper
  col = mix(col, uRim, clamp(fres * uRimStrength, 0.0, 1.0));
  gl_FragColor = vec4(col * uFade, 1.0);
  #include <colorspace_fragment>
}
`

/**
 * Soft radial halo behind the specimen. Normal-blended and slightly darker
 * than the paper (a light shadow) — additive glow washes out on light pages.
 */
export const GLOW_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
export const GLOW_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
void main(){
  float d = length(vUv - 0.5) * 2.0;
  float a = pow(clamp(1.0 - d, 0.0, 1.0), 2.4);
  gl_FragColor = vec4(uColor, a * uOpacity);
  #include <colorspace_fragment>
}
`

/** Plotted dot-grid far below the specimen, fading radially and into fog. */
export const GRID_VERT = /* glsl */ `
attribute float aMajor;
uniform float uSize;
uniform float uPixelRatio;
uniform vec3 uCenter;
uniform float uFog;
varying float vAlpha;
varying float vMajor;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = uSize * (1.0 + aMajor * 0.8) * uPixelRatio * (7.0 / max(-mv.z, 0.5));
  gl_Position = projectionMatrix * mv;
  float r = length(position.xz - uCenter.xz);
  float radial = 1.0 - smoothstep(2.5, 9.0, r);
  float depth = -mv.z;
  float fog = exp(-pow(uFog * depth, 2.0));
  vAlpha = radial * fog;
  vMajor = aMajor;
}
`
export const GRID_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
varying float vMajor;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = 1.0 - smoothstep(0.3, 0.5, d);
  gl_FragColor = vec4(uColor, a * vAlpha * uOpacity * (0.6 + vMajor * 0.6));
  #include <colorspace_fragment>
}
`
