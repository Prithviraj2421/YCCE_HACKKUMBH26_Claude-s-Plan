// NeuroLab OS — sandbox runtime kernel (runs ONLY inside the sandboxed iframe).
// Owns: renderer/scene/camera, parameters, persistent sim state, plots, selection,
// ProofEngine checks and the NeuralBridge. Generated modules are hot-swapped on top
// of it, so mutations never reload the iframe or lose Canvas/WebGL state.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { ParametricGeometry } from "three/addons/geometries/ParametricGeometry.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { PDBLoader } from "three/addons/loaders/PDBLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createParticles, setParticleTheme } from "./particles.js";
import { SPECIMENS, matchSpecimen } from "./specimens.js";

// ------------------------------------------------------------------ theme
const PALETTES = {
  dark: { bg: "#07090F", fg: "#E8EDF5", muted: "#8B98AD", grid: "#1c2534", accent: "#58E5FF", accent2: "#9275FF", warn: "#FFB454", gridMajor: "#263244", gridMinor: "#151c28", hemiSky: "#9fb6ff", hemiGround: "#141824" },
  light: { bg: "#F3F6FA", fg: "#0E1525", muted: "#55627A", grid: "#D5DCE6", accent: "#0891B2", accent2: "#6D4AFF", warn: "#C77700", gridMajor: "#C3CCD8", gridMinor: "#E1E6EE", hemiSky: "#ffffff", hemiGround: "#b8c2d0" },
};

const BOOT = window.__NL_BOOT__;
const bridge = window.__LAB_BRIDGE__;
const math = window.math;
const stage = document.getElementById("stage");
const hud = document.getElementById("hud");
const dock = document.getElementById("dock");
const toolbar = document.getElementById("toolbar");

// ------------------------------------------------------------------ state
const K = {
  theme: BOOT?.theme === "light" ? "light" : "dark",
  _themeInit: setParticleTheme(BOOT?.theme === "light" ? "light" : "dark"),
  themeFns: [],
  emph: null,
  simId: "",
  revision: 0,
  specs: {}, // param id -> spec
  params: {}, // param id -> value
  mspecs: {}, // measurement id -> spec
  measurements: {},
  history: {}, // measurement id -> [[t, v]]
  state: {}, // persistent simulation variables (lab.state)
  time: 0,
  playing: true,
  speed: 1,
  modules: [], // {id, code, kind, loops, disposers, root, uiEls, paramListeners, faulted, api}
  baseModule: null,
  lastGood: null, // {code, meta}
  objects: new Map(), // id -> {obj, meta, owner}
  selected: null,
  plots: new Map(),
  invariants: new Map(),
  checks: new Map(),
  three: null,
  canvases: [],
  resizeFns: [],
  interactiveSent: false,
  mountStart: 0,
  lastMeasureEmit: 0,
  lastHistory: {},
  pendingCause: null,
  frameMs: 0,
  fps: 0,
};

// ------------------------------------------------------------------ bridge
function emit(type, data = {}) {
  bridge.post(type, { simId: K.simId, revision: K.revision, ...data });
}
function errInfo(e, stage, moduleId) {
  const err = e instanceof Error ? e : new Error(String(e?.message ?? e));
  let line, col;
  const m = /neurolab-module[^:]*\.js:(\d+):(\d+)/.exec(err.stack || "");
  if (m) { line = Number(m[1]) - 2; col = Number(m[2]); }
  return { message: String(err.message).slice(0, 600), stack: String(err.stack || "").slice(0, 1500), line, col, stage, moduleId };
}
function reportError(e, stage, mod) {
  if (mod) mod.faulted = true;
  emit("runtime-error", { payload: errInfo(e, stage, mod?.id) });
}
function guard(fn, stage, mod) {
  return (...a) => {
    if (mod?.faulted) return;
    try { return fn(...a); } catch (e) { reportError(e, stage, mod); }
  };
}
const fin = (v) => typeof v === "number" && Number.isFinite(v);
const round = (v) => (fin(v) ? Number(v.toPrecision(10)) : v);
function measurementsSnapshot() {
  const o = {};
  for (const [k, v] of Object.entries(K.measurements)) o[k] = round(v);
  return o;
}

// ------------------------------------------------------------------ parameters
function registerParam(spec, owner) {
  const s = { kind: "number", unit: "", ...spec };
  if (!(s.max > s.min)) s.max = s.min + 1;
  if (!fin(s.default)) s.default = s.min;
  s.step = s.step || (s.kind === "integer" || s.kind === "toggle" ? 1 : Number(((s.max - s.min) / 200).toPrecision(2)));
  s.owner = owner;
  K.specs[s.id] = s;
  K.params[s.id] = clampParam(s, s.id in K.params ? K.params[s.id] : s.default);
  return s;
}
function clampParam(s, v) {
  let x = Number(v);
  if (!Number.isFinite(x)) x = s.default;
  if (s.kind === "integer" || s.kind === "toggle") x = Math.round(x);
  return Math.min(s.max, Math.max(s.min, x));
}
function setParam(id, value, origin = "host", cmdId) {
  const s = K.specs[id];
  if (!s) throw new Error(`Unknown parameter "${id}"`);
  const prev = K.params[id];
  const requested = Number(value);
  const v = clampParam(s, requested);
  K.params[id] = v;
  const boundary = v <= s.min ? "min" : v >= s.max ? "max" : null;
  const clamped = requested !== v;
  for (const mod of K.modules) for (const fn of mod.paramListeners) fn(id, v, prev);
  const ev = bridge.post("state-changed", {
    simId: K.simId, revision: K.revision, origin, key: id, prev, value: v, unit: s.unit,
    range: [s.min, s.max], boundary, measurements: measurementsSnapshot(),
    payload: { requested, clamped, label: s.label, cmdId },
  });
  if (boundary) emit("boundary-reached", { origin, key: id, value: v, unit: s.unit, range: [s.min, s.max], boundary, measurements: measurementsSnapshot(), payload: { cause: ev } });
  K.pendingCause = ev; // next measurement frame is attributed to this change
  syncToolbarParam(id);
  return v;
}

// ------------------------------------------------------------------ measurements + ProofEngine
function measure(id, value, spec) {
  if (spec && !K.mspecs[id]) K.mspecs[id] = { id, label: spec.label || id, unit: spec.unit || "" };
  if (!K.mspecs[id]) K.mspecs[id] = { id, label: id, unit: "" };
  if (value === null || value === undefined) { K.measurements[id] = NaN; return NaN; } // explicit "not yet measured"
  const v = typeof value === "boolean" ? Number(value) : Number(value);
  const prevOk = K.invariants.get("__finite_" + id)?.ok ?? true;
  K.everFinite ||= {};
  if (Number.isFinite(v)) K.everFinite[id] = true;
  // NaN before the first valid value = "not yet defined" (e.g. a period before one full swing).
  // ±Infinity at any time, or NaN after a valid value, is a numeric violation.
  const ok = Number.isFinite(v) || (Number.isNaN(v) && !K.everFinite[id]);
  if (ok !== prevOk) {
    K.invariants.set("__finite_" + id, { id: "__finite_" + id, label: `${id} is finite`, ok });
    emit("invariant", { key: "__finite_" + id, value: ok, payload: { label: `${K.mspecs[id].label} is a finite number`, detail: ok ? "recovered" : `value became ${v}`, kind: "numeric" } });
  }
  K.measurements[id] = v;
  const last = K.lastHistory[id] ?? -1;
  if (ok && K.time - last >= 0.03) {
    K.lastHistory[id] = K.time;
    const h = (K.history[id] ||= []);
    h.push([K.time, v]);
    if (h.length > 900) h.splice(0, h.length - 900);
  }
  return v;
}
function invariant(id, label, fn, mod) {
  if (typeof label === "function") { fn = label; label = id; }
  if (typeof fn !== "function") throw new TypeError("lab.invariant expects (id, label, () => boolean | {ok, detail})");
  const prev = K.invariants.get(id);
  // re-registration (e.g. inside a loop) keeps the last verdict so events fire only on transitions
  K.invariants.set(id, { id, label, fn: guard(fn, "frame", mod), ok: prev ? prev.ok : null, owner: mod?.id });
}
function check(id, label, simulated, reference, tol = 0.02) {
  const err = Math.abs(simulated - reference) / Math.max(Math.abs(reference), 1e-12);
  const ok = Number.isFinite(simulated) && Number.isFinite(reference) && err <= tol;
  const prev = K.checks.get(id);
  K.checks.set(id, { id, label, simulated, reference, err, ok, tol });
  if (!prev || prev.ok !== ok) emit("check", { key: id, value: ok, payload: { label, simulated: round(simulated), reference: round(reference), relError: round(err), tolerance: tol } });
  return ok;
}
function evalInvariants() {
  for (const inv of K.invariants.values()) {
    if (!inv.fn) continue;
    const r = inv.fn();
    if (r === undefined) continue;
    const ok = typeof r === "object" ? !!r.ok : !!r;
    const detail = typeof r === "object" ? r.detail : undefined;
    if (ok !== inv.ok) {
      inv.ok = ok;
      emit("invariant", { key: inv.id, value: ok, measurements: measurementsSnapshot(), payload: { label: inv.label, detail, kind: "model" } });
    }
  }
}

// ------------------------------------------------------------------ 2D / SVG layers
function canvas2d(opts = {}) {
  const c = document.createElement("canvas");
  c.className = "layer" + (opts.overlay ? " overlay" : "");
  stage.appendChild(c);
  const ctx = c.getContext("2d");
  const api = { canvas: c, ctx, width: 0, height: 0, clear() { ctx.clearRect(0, 0, api.width, api.height); } };
  const fit = () => {
    const r = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.max(1, r.width * dpr); c.height = Math.max(1, r.height * dpr);
    api.width = r.width; api.height = r.height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  fit();
  K.resizeFns.push(fit);
  current?.disposers.push(() => { c.remove(); K.resizeFns = K.resizeFns.filter((f) => f !== fit); });
  return api;
}
function svgLayer() {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("class", "layer");
  s.setAttribute("width", "100%"); s.setAttribute("height", "100%");
  stage.appendChild(s);
  current?.disposers.push(() => s.remove());
  return s;
}

// ------------------------------------------------------------------ Three.js world
function scene3d(opts = {}) {
  if (!K.three) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = "layer gl";
    stage.prepend(renderer.domElement);
    const P = PALETTES[K.theme];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(P.bg);
    scene.fog = new THREE.FogExp2(new THREE.Color(P.bg), 0.018);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 2000);
    camera.position.set(...(opts.camera ?? [6, 4, 8]));
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(...(opts.target ?? [0, 0, 0]));
    controls.addEventListener("start", () => { K.userMovedCamera = true; });
    const hemi = new THREE.HemisphereLight(P.hemiSky, P.hemiGround, 0.7);
    scene.add(hemi);
    const key = new THREE.DirectionalLight("#ffffff", 2.0); key.position.set(6, 10, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 40 });
    key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
    scene.add(key);
    const rim = new THREE.DirectionalLight("#58E5FF", 0.8); rim.position.set(-8, 3, -6); scene.add(rim);
    const floorY = opts.floor ?? -2.5;
    const grid = new THREE.GridHelper(40, 40, P.gridMajor, P.gridMinor);
    grid.material.transparent = true; grid.material.opacity = 0.45; grid.position.y = floorY;
    grid.visible = opts.grid !== false;
    scene.add(grid);
    // soft contact shadows on an invisible floor
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: K.theme === "light" ? 0.18 : 0.35 }));
    catcher.rotation.x = -Math.PI / 2; catcher.position.y = floorY - 0.001; catcher.receiveShadow = true;
    catcher.userData.kernel = true;
    scene.add(catcher);
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), Math.min(opts.bloom ?? 0.4, 0.9), 0.55, 0.92);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    const labels = new CSS2DRenderer();
    labels.domElement.className = "layer labels";
    stage.appendChild(labels.domElement);
    const ray = new THREE.Raycaster();
    ray.params.Points.threshold = 0.06;
    ray.params.Line.threshold = 0.05;
    // 2D overlays drawn over a 3D scene must not swallow orbit/selection clicks
    stage.classList.add("has3d");
    renderer.domElement.addEventListener("pointerdown", (e) => { K._down = [e.clientX, e.clientY]; });
    renderer.domElement.addEventListener("pointerup", (e) => {
      if (!K._down || Math.hypot(e.clientX - K._down[0], e.clientY - K._down[1]) > 5) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const roots = K.modules.map((m) => m.root).filter(Boolean);
      const hits = ray.intersectObjects(roots, true).filter((h) => h.object.visible && !h.object.isCSS2DObject && !h.object.userData.kernel);
      if (!hits.length) return select(null, "scene");
      const regs = [...K.objects.values()].filter((o) => o.obj?.isObject3D);
      let o = hits[0].object;
      while (o) { const f = regs.find((rg) => rg.obj === o); if (f) return select(f.id, "scene"); o = o.parent; }
      // not registered by the generated code: auto-register the top-level part that was clicked
      let top = hits[0].object;
      while (top.parent && !roots.includes(top.parent)) top = top.parent;
      const id = "auto:" + top.uuid.slice(0, 6);
      if (!K.objects.has(id)) {
        const nm = top.name || top.userData.assetId || top.userData.specimen || hits[0].object.name || (top.isPoints ? "Particle system" : top.geometry?.type?.replace("Geometry", "") || "Object");
        register(id, top, { name: humanize(nm), role: top.userData.description || (top.isPoints ? "particle visualisation" : "scene object"), description: top.userData.license ? `3D model "${humanize(top.userData.assetId)}" from the visual library (${top.userData.license})` : "", props: () => { const b = new THREE.Box3().setFromObject(top); const s = b.getSize(new THREE.Vector3()); return { x: top.position.x, y: top.position.y, z: top.position.z, width: s.x, height: s.y, depth: s.z }; } });
        K.objects.get(id).owner = K.modules.find((m) => m.root && (m.root === top.parent))?.id;
      }
      select(id, "scene");
    });
    const fit = () => {
      const r = stage.getBoundingClientRect();
      renderer.setSize(r.width, r.height, false);
      composer.setSize(r.width, r.height);
      labels.setSize(r.width, r.height);
      camera.aspect = r.width / Math.max(1, r.height);
      camera.updateProjectionMatrix();
    };
    K.resizeFns.push(fit);
    fit();
    K.three = { renderer, scene, camera, controls, composer, bloom, labels, grid, catcher, hemi, highlight: null };
  } else {
    if (opts.bloom !== undefined) K.three.bloom.strength = Math.min(opts.bloom, 0.9);
    if (opts.grid !== undefined) K.three.grid.visible = opts.grid !== false;
  }
  const root = new THREE.Group();
  root.name = "module:" + current.id;
  K.three.scene.add(root);
  current.root = root;
  current.disposers.push(() => { K.three.scene.remove(root); disposeTree(root); });
  return { scene: root, world: K.three.scene, camera: K.three.camera, renderer: K.three.renderer, controls: K.three.controls };
}
function disposeTree(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose?.();
    const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach((x) => { for (const k in x) x[k]?.isTexture && x[k].dispose(); x.dispose?.(); });
    if (o.isCSS2DObject) o.element?.remove();
  });
}

const MATS = {
  copper: { color: "#c46a3a", metalness: 1, roughness: 0.28 },
  steel: { color: "#9aa3ad", metalness: 0.95, roughness: 0.35 },
  aluminum: { color: "#c8ced6", metalness: 0.9, roughness: 0.4 },
  gold: { color: "#e2b553", metalness: 1, roughness: 0.25 },
  iron: { color: "#5d636b", metalness: 0.85, roughness: 0.55 },
  plastic: { color: "#2c3646", metalness: 0, roughness: 0.55 },
  rubber: { color: "#1b1f26", metalness: 0, roughness: 0.9 },
  wood: { color: "#8a5a33", metalness: 0, roughness: 0.8 },
  // no `transmission`: it re-renders the scene each frame (too costly for mid-range GPUs)
  glass: { color: "#cfeeff", metalness: 0, roughness: 0.04, transparent: true, opacity: 0.28, clearcoat: 1, clearcoatRoughness: 0.05, ior: 1.5, specularIntensity: 1, depthWrite: false, side: THREE.DoubleSide },
  water: { color: "#2f8fd8", metalness: 0, roughness: 0.1, transparent: true, opacity: 0.55 },
  magnetN: { color: "#d8404a", metalness: 0.3, roughness: 0.4 },
  magnetS: { color: "#3a6fd8", metalness: 0.3, roughness: 0.4 },
  planet: { color: "#4f7dc9", metalness: 0, roughness: 0.75 },
  star: { color: "#FFB454", emissive: "#FFB454", emissiveIntensity: 2.5 },
  chrome: { color: "#e8ecf0", metalness: 1, roughness: 0.08 },
  brass: { color: "#c9a14a", metalness: 1, roughness: 0.3 },
  concrete: { color: "#8d9096", metalness: 0, roughness: 0.95 },
  carbon: { color: "#1d2128", metalness: 0.3, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 },
  ceramic: { color: "#eef0f2", metalness: 0, roughness: 0.25, clearcoat: 0.6 },
  skin: { color: "#d9a189", metalness: 0, roughness: 0.6, sheen: 0.4, sheenColor: "#ffd2c0" },
  muscle: { color: "#a8323a", metalness: 0, roughness: 0.55, clearcoat: 0.25 },
  bone: { color: "#e8dfc9", metalness: 0, roughness: 0.7 },
  blood: { color: "#8b0a17", metalness: 0, roughness: 0.25, clearcoat: 0.6 },
  tissue: { color: "#d9837f", metalness: 0, roughness: 0.5, sheen: 0.5, sheenColor: "#ffc4bd" },
  membrane: { color: "#7fd1c8", metalness: 0, roughness: 0.3, transparent: true, opacity: 0.45 },
  leaf: { color: "#3f8f3a", metalness: 0, roughness: 0.6, sheen: 0.3 },
};
const asMat = (m, fallback) => (m?.isMaterial ? m : mat(m ?? fallback));
function shadowed(obj) { obj.traverse?.((o) => { if (o.isMesh && !o.userData.kernel) { o.castShadow = true; o.receiveShadow = true; } }); return obj; }
function lathe(profile, { segments = 64, material = "glass" } = {}) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
  return shadowed(new THREE.Mesh(new THREE.LatheGeometry(pts, segments), asMat(material).clone()));
}
function extrude(points, { depth = 0.2, bevel = 0.02, holes = [], material = "plastic", curveSegments = 24 } = {}) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return shadowed(new THREE.Mesh(g, asMat(material)));
}
const roundedBox = (w = 1, h = 1, d = 1, { radius = 0.06, material = "plastic" } = {}) => shadowed(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(radius, Math.min(w, h, d) / 2 - 1e-3)), asMat(material)));
const capsule = (r = 0.2, len = 1, { material = "plastic" } = {}) => shadowed(new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 8, 24), asMat(material)));
const cylinder = (rt = 0.5, rb = 0.5, h = 1, { material = "steel", segments = 48 } = {}) => shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segments), asMat(material)));
const sphere = (r = 0.5, { material = "plastic", segments = 48 } = {}) => shadowed(new THREE.Mesh(new THREE.SphereGeometry(r, segments, Math.round(segments * 0.75)), asMat(material)));
const torus = (R = 1, r = 0.1, { material = "rubber" } = {}) => shadowed(new THREE.Mesh(new THREE.TorusGeometry(R, r, 24, 96), asMat(material)));

/** Instanced arrow glyphs on a grid; .update(fn) recomputes from the vector field. */
function vectorField(fn, { bounds = [[-3, 3], [-2, 2], [-3, 3]], n = [9, 5, 9], scale = 0.5, color = "#58E5FF", maxLen = 0.9 } = {}) {
  const pts = [];
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
    const f = (a, m) => (m > 1 ? a[0] + (a[1] - a[0]) * (arguments, 0) : 0);
    void f;
    const lerp = (a, t, m) => (m > 1 ? a[0] + (a[1] - a[0]) * (t / (m - 1)) : (a[0] + a[1]) / 2);
    pts.push(new THREE.Vector3(lerp(bounds[0], i, n[0]), lerp(bounds[1], j, n[1]), lerp(bounds[2], k, n[2])));
  }
  const geo = new THREE.ConeGeometry(0.035, 1, 8); geo.translate(0, 0.5, 0);
  const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5 });
  const inst = new THREE.InstancedMesh(geo, m, pts.length);
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), s = new THREE.Vector3(), M = new THREE.Matrix4(), V = new THREE.Vector3();
  inst.update = (f2 = fn) => {
    pts.forEach((p, idx) => {
      const r = f2(p.x, p.y, p.z) || [0, 0, 0];
      V.set(r[0] || 0, r[1] || 0, r[2] || 0);
      const L = Number.isFinite(V.length()) ? Math.min(V.length() * scale, maxLen) : 0;
      if (L > 1e-6) q.setFromUnitVectors(up, V.normalize()); else q.identity();
      s.set(1, Math.max(L, 1e-4), 1);
      M.compose(p, q, s); inst.setMatrixAt(idx, M);
    });
    inst.instanceMatrix.needsUpdate = true;
    return inst;
  };
  return inst.update(fn);
}
/** RK4 streamlines (field lines) traced from seeds, rendered as tubes. */
function streamlines(fn, seeds = [], { steps = 160, h = 0.05, radius = 0.015, color = "#58E5FF", both = true, bound = 12 } = {}) {
  const group = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7, transparent: true, opacity: 0.85 });
  const trace = (seed, dir) => {
    const out = [new THREE.Vector3(...seed)];
    let p = out[0].clone();
    const f = (q) => { const r = fn(q.x, q.y, q.z) || [0, 0, 0]; const v = new THREE.Vector3(r[0] || 0, r[1] || 0, r[2] || 0); const L = v.length(); return L > 1e-12 && Number.isFinite(L) ? v.multiplyScalar(dir / L) : null; };
    for (let i = 0; i < steps; i++) {
      const k1 = f(p); if (!k1) break;
      const k2 = f(p.clone().addScaledVector(k1, h / 2)); if (!k2) break;
      const k3 = f(p.clone().addScaledVector(k2, h / 2)); if (!k3) break;
      const k4 = f(p.clone().addScaledVector(k3, h)); if (!k4) break;
      p = p.clone().add(k1.add(k2.multiplyScalar(2)).add(k3.multiplyScalar(2)).add(k4).multiplyScalar(h / 6));
      if (p.length() > bound || !Number.isFinite(p.x)) break;
      out.push(p);
    }
    return out;
  };
  group.update = (f2 = fn, s2 = seeds) => {
    fn = f2; seeds = s2;
    group.children.slice().forEach((c) => { c.geometry.dispose(); group.remove(c); });
    for (const sd of seeds) {
      const pts = both ? [...trace(sd, -1).reverse(), ...trace(sd, 1).slice(1)] : trace(sd, 1);
      if (pts.length < 2) continue;
      const curve = new THREE.CatmullRomCurve3(pts);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(400, pts.length * 2), radius, 6, false), m));
    }
    return group;
  };
  return group.update(fn, seeds);
}

// ------------------------------------------------------------------ assets (served by the host from its catalog only)
const assetWaiters = new Map();
let assetSeq = 0;
function requestAsset(id) {
  return new Promise((resolve, reject) => {
    const reqId = "a" + ++assetSeq;
    const timer = setTimeout(() => { assetWaiters.delete(reqId); reject(new Error(`asset "${id}" timed out`)); }, 20000);
    assetWaiters.set(reqId, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
    bridge.post("asset-request", { simId: K.simId, revision: K.revision, key: String(id), payload: { reqId } });
  });
}
function onAssetData(a) {
  const w = assetWaiters.get(a.reqId);
  if (!w) return;
  assetWaiters.delete(a.reqId);
  a.error ? w.reject(new Error(a.error)) : w.resolve(a);
}
const ELEMENT_COLORS = { H: "#f2f2f2", C: "#3c3c3c", N: "#3050f8", O: "#ff2a1a", S: "#ffd23a", P: "#ff8000", Fe: "#e06633", Mg: "#8aff00", Ca: "#3dff00", Na: "#ab5cf2", Cl: "#1ff01f", Zn: "#7d80b0" };
function molecule(pdbText, { atomScale = 0.35, bondRadius = 0.06, maxAtoms = 20000 } = {}) {
  const pdb = new PDBLoader().parse(pdbText);
  const ga = pdb.geometryAtoms, gb = pdb.geometryBonds;
  const pos = ga.getAttribute("position"), col = ga.getAttribute("color");
  const n = Math.min(pos.count, maxAtoms);
  const group = new THREE.Group();
  const atoms = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 0.4 }), n);
  const M = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    M.makeScale(atomScale, atomScale, atomScale).setPosition(pos.getX(i), pos.getY(i), pos.getZ(i));
    atoms.setMatrixAt(i, M);
    const el = pdb.json?.atoms?.[i]?.[4];
    c.set(ELEMENT_COLORS[el] ?? new THREE.Color(col.getX(i), col.getY(i), col.getZ(i)));
    atoms.setColorAt(i, c);
  }
  group.add(atoms);
  let bp = gb.getAttribute("position");
  // PDB files list explicit bonds (CONECT) only for ligands; infer covalent bonds by distance
  // (< 1.9 Å, H < 1.2 Å) with a spatial hash so proteins/DNA render as ball-and-stick.
  if (Math.floor(bp.count / 2) < n * 0.5) {
    const cell = 2.0, hash = new Map(), seg = [];
    const key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
    for (let i = 0; i < n; i++) { const k = key(pos.getX(i), pos.getY(i), pos.getZ(i)); (hash.get(k) ?? hash.set(k, []).get(k)).push(i); }
    const isH = (i) => pdb.json?.atoms?.[i]?.[4] === "H";
    for (let i = 0; i < n && seg.length < 360000; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        for (const j of hash.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
          if (j <= i) continue;
          const d = Math.hypot(x - pos.getX(j), y - pos.getY(j), z - pos.getZ(j));
          if (d > 0.4 && d < (isH(i) || isH(j) ? 1.2 : 1.9)) seg.push(x, y, z, pos.getX(j), pos.getY(j), pos.getZ(j));
        }
      }
    }
    bp = new THREE.Float32BufferAttribute(seg, 3);
  }
  const nb = Math.floor(bp.count / 2);
  if (nb > 0 && nb < 60000) {
    const bonds = new THREE.InstancedMesh(new THREE.CylinderGeometry(bondRadius, bondRadius, 1, 8), new THREE.MeshStandardMaterial({ color: "#b8c0cc", roughness: 0.5 }), nb);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), mid = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3();
    for (let i = 0; i < nb; i++) {
      a.fromBufferAttribute(bp, 2 * i); b.fromBufferAttribute(bp, 2 * i + 1);
      mid.addVectors(a, b).multiplyScalar(0.5);
      const d = b.clone().sub(a); const L = d.length();
      q.setFromUnitVectors(up, d.normalize()); S.set(1, L, 1);
      M.compose(mid, q, S); bonds.setMatrixAt(i, M);
    }
    group.add(bonds);
  }
  group.userData.atoms = n;
  group.userData.formula = pdb.json?.atoms ? [...new Set(pdb.json.atoms.map((x) => x[4]))].join(" ") : "";
  return group;
}
function normalizeObject(obj, size) {
  const box = new THREE.Box3().setFromObject(obj);
  const dim = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const wrapper = new THREE.Group();
  obj.position.sub(center);
  wrapper.add(obj);
  const m = Math.max(dim.x, dim.y, dim.z);
  if (size && m > 0 && Number.isFinite(m)) wrapper.scale.setScalar(size / m);
  return wrapper;
}
async function asset(id, opts = {}) {
  const res = await requestAsset(id);
  let obj;
  if (res.format === "glb" || res.format === "gltf") {
    // GLTFLoader's default ImageBitmapLoader uses fetch(blob:…), which the sandbox CSP (connect-src 'none')
    // blocks → untextured white models. Load embedded textures through <img> instead (img-src blob: is allowed).
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.register((parser) => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: "nl_img_textures" }; });
    const gltf = await new Promise((ok, bad) => loader.parse(res.data, "", ok, bad));
    obj = gltf.scene;
    obj.userData.animations = gltf.animations;
  } else if (res.format === "obj") {
    obj = new OBJLoader().parse(typeof res.data === "string" ? res.data : new TextDecoder().decode(res.data));
  } else if (res.format === "stl") {
    const g = new STLLoader().parse(res.data); g.computeVertexNormals();
    const tags = res.tags ?? [];
    obj = new THREE.Mesh(g, asMat(opts.material ?? (tags.includes("bone") ? "bone" : "tissue")));
  } else if (res.format === "texture") {
    const bmp = await createImageBitmap(new Blob([res.data]), { imageOrientation: "flipY" });
    const tex = new THREE.Texture(bmp); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
    obj = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0 }));
    obj.name = String(id);
  } else if (res.format === "image") {
    // 2D illustration (e.g. Servier Medical Art): a picture panel in 3D scenes; 2D apps can draw
    // obj.userData.image with ctx.drawImage(img, x, y, w, h).
    const bmp = await createImageBitmap(new Blob([res.data]), { imageOrientation: "flipY" });
    const tex = new THREE.Texture(bmp); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
    const aspect = bmp.width / Math.max(1, bmp.height);
    obj = new THREE.Mesh(new THREE.PlaneGeometry(aspect >= 1 ? 1 : aspect, aspect >= 1 ? 1 / aspect : 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false }));
    obj.name = String(id);
    obj.userData.image = await createImageBitmap(new Blob([res.data]));
    obj.userData.aspect = aspect;
    if (opts.billboard !== false) obj.onBeforeRender = (_r, _s, cam) => obj.quaternion.copy(cam.quaternion); // always faces the viewer
  } else if (res.format === "pdb") {
    obj = molecule(typeof res.data === "string" ? res.data : new TextDecoder().decode(res.data), opts);
  } else if (res.format === "points") {
    const f = new Float32Array(res.data);
    const count = Math.floor(f.length / 6);
    const p = createParticles({ count, positions: f.slice(0, count * 3), colors: f.slice(count * 3, count * 6), size: opts.pointSize ?? 0.22, alpha: opts.alpha ?? 0.8, noise: opts.noise ?? 0 });
    current?.particles.push(p);
    obj = p.points;
    obj.userData.particles = p;
  } else throw new Error(`unsupported asset format ${res.format}`);
  if ((opts.material || opts.color) && res.format !== "points" && res.format !== "pdb" && res.format !== "image") {
    const override = opts.material ? asMat(opts.material) : null;
    obj.traverse((o) => { if (o.isMesh) { o.material = override ?? o.material.clone(); if (opts.color) o.material.color?.set(opts.color); } });
  }
  const wrapped = normalizeObject(shadowed(obj), opts.size ?? 2);
  const parts = [];
  obj.traverse((o) => { if (o.isMesh && o.name) parts.push(o.name); });
  wrapped.userData.parts = parts;
  wrapped.userData.assetId = id;
  wrapped.userData.license = res.license;
  return wrapped;
}
/** Never let a missing/hallucinated asset id kill the lab: closest specimen, else a labelled placeholder. */
async function resolveAsset(id, opts = {}) {
  const key = String(id);
  if (key.startsWith("specimen:")) {
    try { return specimen(key, opts); } catch (e) { emit("log", { payload: `${e.message}; placeholder used` }); return placeholder(key, opts); }
  }
  try { return await asset(key, opts); }
  catch (e) {
    // Library model missing / failed → the generated procedural build ("the normal one").
    if (typeof opts.fallback === "function") {
      emit("log", { payload: `asset "${key}" unavailable (${e.message}) → procedural fallback` });
      try { const o = await opts.fallback(); if (o?.isObject3D) { o.userData.fallbackFor = key; return o; } } catch (fe) { emit("log", { payload: `fallback for "${key}" failed: ${fe.message}` }); }
    }
    const alt = matchSpecimen(key);
    emit("log", { payload: `asset "${key}" unavailable (${e.message})${alt ? ` → specimen:${alt}` : " → placeholder"}` });
    return alt ? specimen(alt, opts) : placeholder(key, opts);
  }
}
function placeholder(name, opts = {}) {
  const g = new THREE.Group();
  const s = opts.size ?? 2;
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s / 2, 1), new THREE.MeshStandardMaterial({ color: PALETTES[K.theme].accent, wireframe: true, transparent: true, opacity: 0.6 }));
  g.add(m);
  label(g, String(name).replace(/^specimen:/, ""), { offset: [0, s * 0.65, 0] });
  g.userData.placeholder = true;
  return g;
}
const part = (obj, name) => { let hit = null; obj.traverse((o) => { if (!hit && o.name && o.name.toLowerCase().includes(String(name).toLowerCase())) hit = o; }); return hit; };
function mat(name = "plastic", over = {}) {
  if (typeof name === "object") { over = name; name = "plastic"; }
  const base = MATS[name] ?? { color: name };
  const p = { ...base, ...over };
  if (p.transmission) { p.transparent = true; p.opacity = Math.min(p.opacity ?? 1, 1 - 0.7 * p.transmission); delete p.transmission; delete p.thickness; } // perf guard
  if (p.opacity !== undefined && p.opacity < 1) p.transparent = true;
  if (p.glow) { p.emissive = p.emissive ?? p.color; p.emissiveIntensity = p.glow; delete p.glow; }
  return new THREE.MeshPhysicalMaterial(p);
}
const v3 = (x = 0, y = 0, z = 0) => (Array.isArray(x) ? new THREE.Vector3(...x) : x?.isVector3 ? x.clone() : new THREE.Vector3(x, y, z));

function helix({ radius = 1, turns = 10, length = 3, tube = 0.06, segmentsPerTurn = 48, material = "copper", axis = "y" } = {}) {
  const pts = [];
  const n = Math.max(8, Math.round(turns * segmentsPerTurn));
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * turns * Math.PI * 2, h = (i / n - 0.5) * length;
    const p = axis === "x" ? [h, Math.cos(a) * radius, Math.sin(a) * radius] : axis === "z" ? [Math.cos(a) * radius, Math.sin(a) * radius, h] : [Math.cos(a) * radius, h, Math.sin(a) * radius];
    pts.push(new THREE.Vector3(...p));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, n, tube, 10, false), typeof material === "string" ? mat(material) : material);
  mesh.userData.curve = curve;
  return mesh;
}
/**
 * A real wound COIL / solenoid / inductor / electromagnet winding: visible copper wire turns on an
 * optional bobbin (former with end flanges) plus two lead wires. Centred at the origin along `axis`.
 * Physics may use hundreds of turns; at most `maxVisualTurns` are drawn (packed densely) so it reads
 * as a coil, not a cylinder. coil.rebuild({turns, radius, length}) when a parameter changes;
 * coil.setCurrent(I, Imax) makes the wire glow with current.
 */
function coil({ radius = 0.6, length = 2, turns = 20, wire, material = "copper", former = true, leads = true, axis = "x", maxVisualTurns = 60, layers = 1 } = {}) {
  const g = new THREE.Group();
  const wireMat = typeof material === "string" ? mat(material) : material;
  const build = (o) => {
    for (const c of [...g.children]) { g.remove(c); c.traverse((o) => o.geometry?.dispose?.()); }
    const R = o.radius, L = o.length;
    const n = Math.max(3, Math.min(o.maxVisualTurns, Math.round(o.turns)));
    const w = o.wire ?? Math.min(R * 0.09, (L / n) * 0.42); // wire thick enough to see, turns don't overlap
    const inner = new THREE.Group();
    for (let k = 0; k < o.layers; k++) {
      const r = R + w * (1 + 2 * k);
      const pts = [], seg = n * 32;
      for (let i = 0; i <= seg; i++) { const f = i / seg, a = f * n * Math.PI * 2; pts.push(new THREE.Vector3((f - 0.5) * L, Math.cos(a) * r, Math.sin(a) * r)); }
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, w, 8, false), wireMat);
      m.name = k ? `winding layer ${k + 1}` : "winding"; m.castShadow = true; m.userData.curve = m.geometry.parameters.path;
      inner.add(m);
    }
    if (o.former) {
      const tubeR = R - w * 0.2, flangeR = R + w * (2 * o.layers + 1.5);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(tubeR, tubeR, L * 1.04, 40, 1, true), mat("plastic", { color: "#2b3442", side: THREE.DoubleSide }));
      core.rotation.z = Math.PI / 2; core.name = "former";
      inner.add(core);
      for (const s of [-1, 1]) {
        const fl = new THREE.Mesh(new THREE.CylinderGeometry(flangeR, flangeR, w * 1.6, 40), mat("plastic", { color: "#2b3442" }));
        fl.rotation.z = Math.PI / 2; fl.position.x = s * (L / 2 + w * 1.6); fl.name = "flange";
        inner.add(fl);
      }
    }
    if (o.leads) {
      const rOut = R + w * (2 * o.layers - 1);
      for (const s of [-1, 1]) {
        const a = s < 0 ? 0 : n * Math.PI * 2;
        const start = new THREE.Vector3(s * L / 2, Math.cos(a) * rOut, Math.sin(a) * rOut);
        const pts = [start, start.clone().add(new THREE.Vector3(s * 0.15, R * 0.6, 0)), start.clone().add(new THREE.Vector3(s * 0.35, R * 1.4, 0))];
        const lead = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, w, 8, false), wireMat);
        lead.name = s < 0 ? "lead A" : "lead B";
        inner.add(lead);
      }
    }
    if (o.axis === "y") inner.rotation.z = Math.PI / 2; else if (o.axis === "z") inner.rotation.y = -Math.PI / 2;
    g.add(inner);
    g.userData.visualTurns = n;
  };
  let opts = { radius, length, turns, wire, former, leads, axis, maxVisualTurns, layers };
  build(opts);
  g.rebuild = (o = {}) => { opts = { ...opts, ...o }; build(opts); return g; };
  g.setCurrent = (I = 0, Imax = 1) => { const f = Math.min(1, Math.abs(I) / (Imax || 1)); wireMat.emissive?.set("#ff7a1a"); wireMat.emissiveIntensity = 0.9 * f; return g; };
  g.userData.kind = "coil";
  return g;
}
/**
 * A coil spring stretched exactly between two world points, in ANY direction (vertical, horizontal,
 * slanted). The coil is built once along +Y from 0→1 and then aligned/stretched by .set(from, to), so
 * the coil radius and wire thickness stay constant while only the length changes — call .set every
 * frame with (anchor, attachment point). Turns compress/expand like a real spring. Optional end hooks.
 */
function spring(from = [0, 2, 0], to = [0, 0, 0], { radius = 0.25, turns = 12, tube = 0.035, material = "steel", hooks = true } = {}) {
  const g = new THREE.Group();
  const m = typeof material === "string" ? mat(material) : material;
  const n = Math.max(48, Math.round(turns * 40)), lead = 0.06; // straight lead-in/out (fraction of length)
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n, a = f * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, lead + f * (1 - 2 * lead), Math.sin(a) * radius));
  }
  if (hooks) { pts.unshift(new THREE.Vector3(0, 0, 0), new THREE.Vector3(radius, lead * 0.5, 0)); pts.push(new THREE.Vector3(radius * Math.cos(turns * Math.PI * 2), 1 - lead * 0.5, radius * Math.sin(turns * Math.PI * 2)), new THREE.Vector3(0, 1, 0)); }
  const coil = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n + 8, tube, 8, false), m);
  coil.castShadow = true;
  g.add(coil);
  const up = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
  g.set = (f, t) => {
    A.copy(v3(f)); B.copy(v3(t)); D.subVectors(B, A);
    const L = D.length();
    g.visible = L > 1e-6 && Number.isFinite(L);
    if (!g.visible) return g;
    g.position.copy(A);
    g.quaternion.setFromUnitVectors(up, D.divideScalar(L));
    coil.scale.set(1, L, 1); // stretch along the spring axis only
    return g;
  };
  g.userData.kind = "spring";
  return g.set(from, to);
}
function tube(points, radius = 0.05, material = "copper", closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => v3(p)), closed);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(16, points.length * 8), radius, 8, closed), typeof material === "string" ? mat(material) : material);
  mesh.userData.curve = curve;
  return mesh;
}
function arrow(from = [0, 0, 0], dir = [1, 0, 0], length = 1, color = "#58E5FF", thickness = 0.04) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(thickness, thickness, 1, 10), m);
  const head = new THREE.Mesh(new THREE.ConeGeometry(thickness * 2.6, thickness * 7, 14), m);
  g.add(shaft, head);
  g.set = (f, d, len) => {
    const D = v3(d); const L = len ?? D.length();
    g.visible = L > 1e-6 && Number.isFinite(L);
    if (!g.visible) return g;
    D.normalize();
    g.position.copy(v3(f));
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), D);
    const hl = Math.min(thickness * 7, L * 0.5);
    shaft.scale.set(1, Math.max(L - hl, 1e-4), 1); shaft.position.y = (L - hl) / 2;
    head.scale.setScalar(hl / (thickness * 7)); head.position.y = L - hl / 2;
    return g;
  };
  g.setColor = (c) => { m.color.set(c); m.emissive.set(c); };
  return g.set(from, dir, length);
}
function line(points = [], color = "#58E5FF", opts = {}) {
  const g = new THREE.BufferGeometry().setFromPoints(points.map((p) => v3(p)));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: opts.opacity ?? 1 }));
  l.setPoints = (pts) => { l.geometry.dispose(); l.geometry = new THREE.BufferGeometry().setFromPoints(pts.map((p) => v3(p))); };
  return l;
}
function trail(max = 400, color = "#FFB454") {
  const pos = new Float32Array(max * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setDrawRange(0, 0);
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 }));
  l.frustumCulled = false;
  let n = 0;
  l.push = (p) => {
    const P = v3(p);
    if (n < max) n++; else pos.copyWithin(0, 3);
    pos[(n - 1) * 3] = P.x; pos[(n - 1) * 3 + 1] = P.y; pos[(n - 1) * 3 + 2] = P.z;
    g.attributes.position.needsUpdate = true; g.setDrawRange(0, n);
  };
  l.clear = () => { n = 0; g.setDrawRange(0, 0); };
  return l;
}
function gear({ teeth = 16, radius = 1, toothDepth = 0.18, thickness = 0.3, hole = 0.2, material = "steel" } = {}) {
  const s = new THREE.Shape();
  const n = Math.max(4, Math.round(teeth));
  for (let i = 0; i < n * 4; i++) {
    const a = (i / (n * 4)) * Math.PI * 2;
    const r = i % 4 === 1 || i % 4 === 2 ? radius + toothDepth : radius;
    i === 0 ? s.moveTo(Math.cos(a) * r, Math.sin(a) * r) : s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  if (hole > 0) { const h = new THREE.Path(); h.absarc(0, 0, hole, 0, Math.PI * 2, true); s.holes.push(h); }
  const geo = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
  geo.translate(0, 0, -thickness / 2);
  return new THREE.Mesh(geo, typeof material === "string" ? mat(material) : material);
}
function surface(fn, { u = [-1, 1], v = [-1, 1], res = 80, color = "#58E5FF", wireframe = false, colorBy = "height" } = {}) {
  const make = (f) => {
    const geo = new ParametricGeometry((a, b, target) => {
      const r = f(u[0] + a * (u[1] - u[0]), v[0] + b * (v[1] - v[0]));
      const ok = r && r.every(Number.isFinite);
      target.set(ok ? r[0] : 0, ok ? r[1] : 0, ok ? r[2] : 0);
    }, res, res);
    if (colorBy === "height") {
      geo.computeBoundingBox();
      const { min, max } = geo.boundingBox; const p = geo.attributes.position; const c = new Float32Array(p.count * 3);
      const lo = new THREE.Color("#9275FF"), mid = new THREE.Color("#58E5FF"), hi = new THREE.Color("#FFB454"), t = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const k = (p.getY(i) - min.y) / Math.max(1e-9, max.y - min.y);
        k < 0.5 ? t.copy(lo).lerp(mid, k * 2) : t.copy(mid).lerp(hi, (k - 0.5) * 2);
        c[i * 3] = t.r; c[i * 3 + 1] = t.g; c[i * 3 + 2] = t.b;
      }
      geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
    }
    return geo;
  };
  const mesh = new THREE.Mesh(make(fn), new THREE.MeshPhysicalMaterial({ color: colorBy === "height" ? "#ffffff" : color, vertexColors: colorBy === "height", side: THREE.DoubleSide, roughness: 0.6, metalness: 0.0, wireframe, clearcoat: 0.05, envMapIntensity: 0.35 }));
  mesh.update = (f) => { mesh.geometry.dispose(); mesh.geometry = make(f); };
  return mesh;
}
function label(target, text, opts = {}) {
  const el = document.createElement("div");
  el.className = "lbl" + (opts.accent ? " accent" : "");
  el.textContent = text;
  const o = new CSS2DObject(el);
  if (target?.isObject3D) { target.add(o); o.position.set(...(opts.offset ?? [0, 0.6, 0])); }
  else { o.position.copy(v3(target)); current?.root?.add(o); }
  o.setText = (t) => { el.textContent = t; };
  return o;
}

// ------------------------------------------------------------------ selection / highlight / focus
function register(id, obj, meta = {}) {
  K.objects.set(id, { id, obj, meta: { name: meta.name ?? id, role: meta.role ?? "", description: meta.description ?? "", props: meta.props }, owner: current?.id });
  if (obj?.isObject3D) obj.userData.labId = id;
  return obj;
}
function objectInfo(id) {
  const o = K.objects.get(id);
  if (!o) return null;
  let props = {};
  try { props = typeof o.meta.props === "function" ? o.meta.props() : o.meta.props ?? {}; } catch (e) { props = { error: String(e.message) }; }
  for (const k in props) if (typeof props[k] === "number") props[k] = round(props[k]);
  return { id, name: o.meta.name, role: o.meta.role, description: o.meta.description, props };
}
function select(id, origin = "scene") {
  K.selected = id && K.objects.has(id) ? id : null;
  highlight(K.selected);
  emit("object-selected", { origin, key: K.selected, payload: K.selected ? objectInfo(K.selected) : null, measurements: measurementsSnapshot() });
}
function highlight(id) {
  const T = K.three;
  if (!T) return;
  if (T.highlight) { T.scene.remove(T.highlight); T.highlight.geometry.dispose(); T.highlight = null; }
  const o = id && K.objects.get(id)?.obj;
  if (!o?.isObject3D) return;
  T.highlight = new THREE.BoxHelper(o, "#58E5FF");
  T.highlight.material.transparent = true;
  T.scene.add(T.highlight);
}
function focus(id) {
  const T = K.three; const o = K.objects.get(id)?.obj;
  if (!T || !o?.isObject3D) return false;
  const box = new THREE.Box3().setFromObject(o); const c = box.getCenter(new THREE.Vector3());
  const r = Math.max(0.5, box.getSize(new THREE.Vector3()).length());
  const dir = T.camera.position.clone().sub(T.controls.target).normalize();
  K.camTween = { from: T.camera.position.clone(), to: c.clone().add(dir.multiplyScalar(r * 1.8)), tf: T.controls.target.clone(), tt: c, t: 0 };
  return true;
}

// ------------------------------------------------------------------ plots (kernel-owned, survive mutations)
const SERIES = { dark: ["#58E5FF", "#FFB454", "#9275FF", "#7CF29A", "#FF6B8B", "#E8EDF5"], light: ["#0891B2", "#C77700", "#6D4AFF", "#15803D", "#DB2777", "#0E1525"] };
function plot(id, cfg = {}) {
  let p = K.plots.get(id);
  if (!p) {
    const el = document.createElement("div");
    el.className = "plot";
    el.innerHTML = `<div class="ph"><span class="pt"></span><span class="pv"></span></div><canvas></canvas>`;
    dock.appendChild(el);
    p = { id, el, canvas: el.querySelector("canvas"), series: new Map(), cfg: {}, owner: null };
    K.plots.set(id, p);
  }
  p.cfg = { title: id, xLabel: "t (s)", yLabel: "", window: 12, ...p.cfg, ...cfg };
  p.owner = cfg.owner ?? current?.id ?? "host";
  p.el.querySelector(".pt").textContent = p.cfg.title;
  const handle = {
    push(series, x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return handle;
      const s = p.series.get(series) ?? [];
      s.push([x, y]); if (s.length > 1200) s.splice(0, s.length - 1200);
      p.series.set(series, s); return handle;
    },
    set(series, pts) { p.series.set(series, pts.filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]))); return handle; },
    clear() { p.series.clear(); return handle; },
    id,
  };
  return handle;
}
function drawPlots() {
  for (const p of K.plots.values()) {
    const c = p.canvas; const r = c.getBoundingClientRect(); const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (c.width !== Math.round(r.width * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
    const ctx = c.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = r.width, H = r.height; ctx.clearRect(0, 0, W, H);
    const series = [];
    if (p.cfg.measurements) for (const m of p.cfg.measurements) {
      const h = K.history[m] ?? [];
      const w = p.cfg.window; series.push([K.mspecs[m]?.label ?? m, w ? h.filter((q) => q[0] >= K.time - w) : h]);
    }
    for (const [k, s] of p.series) series.push([k, s]);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [, s] of series) for (const [x, y] of s) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const pad = { l: 40, r: 8, t: 6, b: 16 };
    const TP = PALETTES[K.theme];
    ctx.strokeStyle = TP.grid; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = pad.t + ((H - pad.t - pad.b) * i) / 4; ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(W - pad.r, y); ctx.stroke(); }
    if (!(x1 > x0)) { x1 = x0 + 1; if (!Number.isFinite(x0)) { x0 = 0; x1 = 1; } }
    if (!(y1 > y0)) { const m = Number.isFinite(y0) ? y0 : 0; y0 = m - 1; y1 = m + 1; }
    const yr = y1 - y0; y0 -= yr * 0.08; y1 += yr * 0.08;
    const X = (x) => pad.l + ((x - x0) / (x1 - x0)) * (W - pad.l - pad.r);
    const Y = (y) => H - pad.b - ((y - y0) / (y1 - y0)) * (H - pad.t - pad.b);
    ctx.fillStyle = TP.muted; ctx.font = "9px ui-monospace, monospace"; ctx.textAlign = "right";
    ctx.fillText(fmt(y1), pad.l - 4, pad.t + 8); ctx.fillText(fmt(y0), pad.l - 4, H - pad.b);
    ctx.textAlign = "left"; ctx.fillText(p.cfg.xLabel ?? "", pad.l, H - 3);
    if (y0 < 0 && y1 > 0) { ctx.strokeStyle = TP.gridMajor; ctx.beginPath(); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(W - pad.r, Y(0)); ctx.stroke(); }
    let legend = [];
    series.forEach(([name, s], i) => {
      const pal = SERIES[K.theme]; const col = pal[i % pal.length];
      ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.beginPath();
      s.forEach(([x, y], j) => (j ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))));
      ctx.stroke();
      if (s.length && s.length < 12) { ctx.fillStyle = col; for (const [x, y] of s) { ctx.beginPath(); ctx.arc(X(x), Y(y), 2.5, 0, 7); ctx.fill(); } }
      const last = s[s.length - 1]; legend.push(`<i style="color:${col}">●</i>${esc(name)}${last ? " " + fmt(last[1]) : ""}`);
    });
    p.el.querySelector(".pv").innerHTML = legend.join(" ");
  }
}
const fmt = (v) => (!Number.isFinite(v) ? String(v) : Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(2) : Number(v.toPrecision(4)).toString());
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ------------------------------------------------------------------ in-sandbox UI (instrumented DOM)
function ui() {
  return {
    button(text, fn) {
      const b = document.createElement("button"); b.textContent = text; b.dataset.labKey = "button:" + text;
      b.onclick = guard(() => fn?.(), "event", current); toolbar.appendChild(b); current.uiEls.push(b); return b;
    },
    toggle(id, text, init = false, fn) {
      registerParam({ id, label: text, min: 0, max: 1, default: init ? 1 : 0, kind: "toggle" }, current.id);
      const b = document.createElement("button"); b.className = "tog"; b.dataset.labKey = id; b.dataset.param = id;
      const paint = () => { b.classList.toggle("on", !!K.params[id]); b.textContent = `${text}: ${K.params[id] ? "ON" : "OFF"}`; };
      b.onclick = () => setParam(id, K.params[id] ? 0 : 1, "sandbox-ui");
      paint(); b._paint = paint; toolbar.appendChild(b); current.uiEls.push(b);
      if (fn) current.paramListeners.push(guard((k, v) => k === id && fn(!!v), "event", current));
      return { get value() { return !!K.params[id]; } };
    },
    readout(id, labelText, unit = "") {
      const d = document.createElement("div"); d.className = "ro"; hud.appendChild(d); current.uiEls.push(d);
      return { set(v) { d.innerHTML = `<span>${esc(labelText)}</span><b>${esc(typeof v === "number" ? fmt(v) : v)}</b><em>${esc(unit)}</em>`; } };
    },
  };
}
function syncToolbarParam(id) { toolbar.querySelectorAll(`[data-param="${id}"]`).forEach((b) => b._paint?.()); }
// Generic DOM instrumentation: every interaction inside the sandbox becomes telemetry.
for (const evt of ["click", "change", "input"]) {
  document.addEventListener(evt, (e) => {
    const t = e.target;
    if (!(t instanceof HTMLElement) || t.tagName === "CANVAS") return;
    if (evt === "click" && !t.closest("button,a,[data-lab-key]")) return;
    bridge.post("dom-event", { simId: K.simId, revision: K.revision, origin: "sandbox-ui", key: t.dataset.labKey || t.id || t.tagName.toLowerCase(), value: "value" in t ? t.value : t.textContent?.slice(0, 60), payload: { event: evt, tag: t.tagName } });
  }, true);
}

// ------------------------------------------------------------------ module lifecycle
let current = null;
let modCounter = 0;
function specimen(name, opts = {}) {
  const key = SPECIMENS[String(name).replace(/^specimen:/, "")] ? String(name).replace(/^specimen:/, "") : matchSpecimen(name);
  const entry = key && SPECIMENS[key];
  if (!entry) throw new Error(`unknown specimen "${key}" (available: ${Object.keys(SPECIMENS).join(", ")})`);
  const count = Math.max(2000, Math.min(opts.count ?? 40000, 80000));
  const d = entry[0](count);
  const p = createParticles({ count, positions: d.positions, colors: opts.color ? undefined : d.colors, color: opts.color, scales: d.scales, size: opts.pointSize ?? 0.2, alpha: opts.alpha ?? 0.8, noise: opts.noise ?? 0 });
  current?.particles.push(p);
  const w = normalizeObject(p.points, opts.size ?? 4);
  w.userData.particles = p; w.userData.specimen = key; w.userData.description = d.description;
  return w;
}
const humanize = (s) => {
  const t = String(s).replace(/^specimen:/, "").replace(/Schematic$/, " (schematic)").replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1).toLowerCase().replace(/\(schematic\)/, "(schematic)") : "Object";
};
/** Fit camera, clipping planes and fog to what the modules actually built. */
function fitView({ force = false, margin = 1.25 } = {}) {
  const T = K.three;
  if (!T) return false;
  const box = new THREE.Box3();
  for (const m of K.modules) if (m.root) m.root.traverse((o) => {
    if ((o.isMesh || o.isPoints || o.isInstancedMesh) && o.visible && !o.userData.kernel && o.geometry) {
      o.geometry.computeBoundingBox?.();
      const b = o.geometry.boundingBox;
      if (b && Number.isFinite(b.min.x)) box.union(b.clone().applyMatrix4(o.matrixWorld));
    }
  });
  if (box.isEmpty()) return false;
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) return false;
  const cam = T.camera;
  const dist = cam.position.distanceTo(sphere.center);
  const vFov = (cam.fov * Math.PI) / 180;
  const fitDist = (sphere.radius / Math.sin(Math.min(vFov, vFov * cam.aspect) / 2)) * margin;
  // is it already reasonably framed? (in view, not tiny, camera outside the object)
  const ndc = sphere.center.clone().project(cam);
  const angular = sphere.radius / Math.max(dist, 1e-6);
  const framed = Math.abs(ndc.x) < 0.85 && Math.abs(ndc.y) < 0.85 && ndc.z < 1 && angular > 0.12 && dist > fitDist * 0.72 && dist < fitDist * 2.2;
  if (framed && !force) { tuneDepth(dist, sphere.radius); return false; }
  const dir = cam.position.clone().sub(T.controls.target);
  if (dir.lengthSq() < 1e-9) dir.set(0.6, 0.45, 0.8);
  dir.normalize();
  K.camTween = { from: cam.position.clone(), to: sphere.center.clone().add(dir.multiplyScalar(fitDist)), tf: T.controls.target.clone(), tt: sphere.center.clone(), t: 0 };
  tuneDepth(fitDist, sphere.radius);
  return true;
}
function tuneDepth(dist, radius) {
  const T = K.three; const cam = T.camera;
  cam.near = Math.max(0.005, Math.min(0.1, dist / 500));
  cam.far = Math.max(200, (dist + radius) * 20);
  cam.updateProjectionMatrix();
  T.scene.fog.density = 0.018 * Math.min(1, 9 / Math.max(9, dist + radius));
  T.controls.maxDistance = Math.max(50, (dist + radius) * 6);
}

function setTheme(t) {
  K.theme = t === "light" ? "light" : "dark";
  setParticleTheme(K.theme);
  document.body.classList.toggle("light", K.theme === "light");
  const P = PALETTES[K.theme];
  if (K.three) {
    K.three.scene.background = new THREE.Color(P.bg);
    K.three.scene.fog.color.set(P.bg);
    K.three.hemi.color.set(P.hemiSky); K.three.hemi.groundColor.set(P.hemiGround);
    const gm = K.three.grid.material; (Array.isArray(gm) ? gm : [gm]).forEach((m) => m.color?.set(P.gridMinor));
    K.three.catcher.material.opacity = K.theme === "light" ? 0.18 : 0.35;
  }
  for (const fn of K.themeFns) fn(K.theme);
}
function emphasize(id, on = true) {
  const o = on && K.objects.get(id)?.obj;
  K.emph = o?.isObject3D ? { obj: o, t0: performance.now() } : null;
  highlight(o ? id : null);
}
function makeLab(mod) {
  return {
    THREE, math, v3, mat, helix, coil, spring, tube, arrow, line, trail, gear, surface, label,
    lathe, extrude, roundedBox, capsule, cylinder, sphere, torus, vectorField, streamlines, part,
    asset: (id, o) => resolveAsset(id, o),
    specimen: (name, o) => specimen(name, o),
    get colors() { return { ...PALETTES[K.theme] }; },
    get theme() { return K.theme; },
    onTheme: (fn) => { const g = guard(fn, "event", mod); K.themeFns.push(g); mod.disposers.push(() => (K.themeFns = K.themeFns.filter((f) => f !== g))); },
    particles: (o) => { const p = createParticles(o); mod.particles.push(p); return p; },
    scene3d: (o) => scene3d(o),
    canvas2d: (o) => canvas2d(o),
    svg: () => svgLayer(),
    p: (id) => K.params[id],
    /** Spoken live commentary of what is happening NOW (host voices it; rate-limited there). */
    say: (text) => { if (text != null && String(text).trim()) emit("narrate", { payload: { text: String(text).slice(0, 300) } }); },
    /** true while the narrator is speaking: step-by-step processes hold so the screen matches the words. */
    get narrating() { return !!K.narrating; },
    get params() { return { ...K.params }; },
    param: (spec) => { registerParam(spec, mod.id); return K.params[spec.id]; },
    setParam: (id, v) => setParam(id, v, "runtime"),
    // accepts onParam(fn) | onParam("id", fn) | onParam(["a","b"], fn); fn(id, value, prev)
    onParam: (a, b) => {
      const fn = typeof a === "function" ? a : b;
      if (typeof fn !== "function") throw new TypeError("lab.onParam expects a callback: lab.onParam((id, value, prev) => …) or lab.onParam('paramId', (id, value, prev) => …)");
      const only = typeof a === "function" ? null : new Set([].concat(a));
      mod.paramListeners.push(guard((id, v, p) => { if (!only || only.has(id)) fn(id, v, p); }, "event", mod));
    },
    state: (defaults = {}) => { for (const k in defaults) if (!(k in K.state)) K.state[k] = defaults[k]; return K.state; },
    measure: (id, v, spec) => measure(id, v, spec),
    plot: (id, cfg) => plot(id, { ...cfg, owner: mod.id }),
    loop: (fn) => { if (typeof fn !== "function") throw new TypeError("lab.loop expects a function (dt, t) => …"); mod.loops.push(guard(fn, "frame", mod)); },
    onResize: (fn) => { const g = guard(fn, "event", mod); K.resizeFns.push(g); mod.disposers.push(() => (K.resizeFns = K.resizeFns.filter((f) => f !== g))); },
    onDispose: (fn) => mod.disposers.push(fn),
    register: (id, obj, meta) => register(id, obj, meta),
    select: (id) => select(id, "runtime"),
    highlight, focus,
    invariant: (id, labelText, fn) => invariant(id, labelText, fn, mod),
    check: (id, labelText, sim, ref, tol) => check(id, labelText, sim, ref, tol),
    emit: (key, value) => bridge.emitState(key, value),
    ui: ui(),
    get time() { return K.time; },
    get size() { const r = stage.getBoundingClientRect(); return { width: r.width, height: r.height }; },
    get stage() { return stage; },
    log: (...a) => emit("log", { payload: a.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join(" ").slice(0, 500) }),
  };
}
function compile(code, id) {
  // The generated source is the body of an async function (lab, THREE, math, app).
  return new Function("lab", "THREE", "math", "app", `"use strict";\nreturn (async () => {\n${code}\n})();\n//# sourceURL=neurolab-module-${id}.js`);
}
function disposeModule(mod) {
  for (const d of mod.disposers.splice(0)) { try { d(); } catch {} }
  for (const p of mod.particles) { p.points.geometry.dispose(); p.material.dispose(); p.release?.(); }
  mod.uiEls.forEach((e) => e.remove());
  for (const [k, o] of K.objects) if (o.owner === mod.id) K.objects.delete(k);
  for (const [k, i] of K.invariants) if (i.owner === mod.id) K.invariants.delete(k);
  for (const [k, s] of Object.entries(K.specs)) if (s.owner === mod.id) s.owner = "stale:" + mod.id;
  hud.querySelectorAll(".ro").forEach((e) => mod.uiEls.includes(e) && e.remove());
  K.modules = K.modules.filter((m) => m !== mod);
}
function applyMetaSpecs(meta, owner) {
  for (const s of meta?.parameters ?? []) registerParam(s, owner);
  for (const m of meta?.measurements ?? []) K.mspecs[m.id] = { ...m };
}
async function runModule(code, meta, kind) {
  const id = `${kind}-${++modCounter}`;
  const fn = compile(code, id); // throws SyntaxError before anything is disposed
  const mod = { id, kind, code, loops: [], disposers: [], uiEls: [], paramListeners: [], particles: [], faulted: false, api: null };
  const prevCurrent = current;
  current = mod;
  K.modules.push(mod);
  applyMetaSpecs(meta, id);
  try {
    mod.api = (await fn(makeLab(mod), THREE, math, K.baseModule?.api ?? {})) ?? {};
  } catch (e) {
    current = prevCurrent;
    disposeModule(mod);
    throw Object.assign(e instanceof Error ? e : new Error(String(e)), { __stage: "init" });
  }
  current = prevCurrent ?? mod;
  return mod;
}
function prunePlots(keepOwners) {
  for (const [k, p] of K.plots) if (!keepOwners.has(p.owner) && p.owner !== "host") { p.el.remove(); K.plots.delete(k); }
}
async function mount({ code, meta, revision, simId, mode = "replace", restore, reset }) {
  K.mountStart = performance.now();
  K.interactiveSent = false;
  if (simId) K.simId = simId;
  K.revision = revision ?? K.revision + 1;
  if (mode === "extend") {
    try { compile(code, "probe"); } catch (e) { return emit("runtime-error", { payload: { ...errInfo(e, "compile"), mode } }); }
    try {
      const mod = await runModule(code, meta, "ext");
      current = K.baseModule ?? mod;
      emit("module-mounted", { payload: { mode, moduleId: mod.id, params: K.specs, measurements: K.mspecs, ms: performance.now() - K.mountStart } });
    } catch (e) { emit("runtime-error", { payload: { ...errInfo(e, e.__stage ?? "init"), mode, rolledBack: true } }); }
    return;
  }
  try { compile(code, "probe"); } catch (e) {
    return emit("runtime-error", { payload: { ...errInfo(e, "compile"), mode, rolledBack: !!K.baseModule } });
  }
  const old = [...K.modules];
  const oldMeta = K.lastGood;
  for (const m of old) disposeModule(m);
  if (reset) { K.state = {}; K.time = 0; K.history = {}; for (const s of Object.values(K.specs)) K.params[s.id] = s.default; }
  if (restore) applySnapshot(restore);
  try {
    const mod = await runModule(code, meta, "app");
    K.baseModule = mod;
    current = mod;
    K.lastGood = { code, meta };
    prunePlots(new Set([mod.id]));
    for (const id of Object.keys(K.specs)) if (String(K.specs[id].owner).startsWith("stale:")) { delete K.specs[id]; delete K.params[id]; }
    emit("module-mounted", { payload: { mode, moduleId: mod.id, params: K.specs, values: K.params, measurements: K.mspecs, ms: performance.now() - K.mountStart } });
    if (!restore && K.framedSim !== K.simId) {
      // first mount of a new experiment: make sure what was built is actually in view
      K.framedSim = K.simId; K.userMovedCamera = false;
      for (const ms of [900, 3200]) setTimeout(() => { if (!K.userMovedCamera) fitView(); }, ms);
    }
  } catch (e) {
    const info = errInfo(e, e.__stage ?? "init");
    let rolledBack = false;
    if (oldMeta && oldMeta.code !== code) {
      try { const mod = await runModule(oldMeta.code, oldMeta.meta, "app"); K.baseModule = mod; current = mod; rolledBack = true; } catch {}
    }
    emit("runtime-error", { payload: { ...info, mode, rolledBack } });
  }
}

// ------------------------------------------------------------------ snapshots
function takeSnapshot() {
  let store = {};
  try { store = structuredClone(K.state); } catch { store = JSON.parse(JSON.stringify(K.state, (k, v) => (typeof v === "function" || v?.isObject3D ? undefined : v))); }
  const T = K.three;
  return {
    params: { ...K.params }, store, time: K.time, playing: K.playing, speed: K.speed,
    camera: T ? { position: T.camera.position.toArray(), target: T.controls.target.toArray() } : null,
    selected: K.selected,
    history: Object.fromEntries(Object.entries(K.history).map(([k, h]) => [k, h.slice(-300)])),
  };
}
function applySnapshot(s) {
  if (!s) return;
  for (const [k, v] of Object.entries(s.params ?? {})) K.params[k] = v;
  if (s.store) K.state = { ...s.store };
  if (fin(s.time)) K.time = s.time;
  if (typeof s.playing === "boolean") K.playing = s.playing;
  if (fin(s.speed)) K.speed = s.speed;
  if (s.history) for (const [k, h] of Object.entries(s.history)) K.history[k] = h;
  if (s.camera && K.three) { K.three.camera.position.fromArray(s.camera.position); K.three.controls.target.fromArray(s.camera.target); }
  K.pendingCamera = s.camera ?? null;
}

// ------------------------------------------------------------------ commands (host → sandbox)
// ------------------------------------------------------------------ HoloLab: hand-gesture / mouse manipulation of ANY 3D scene
// The host does hand tracking and gesture recognition; only high-level intents arrive here ("holo" command).
// Inspection only: moving/hiding/clipping parts never changes the simulation's parameters or physics.
const HR = new THREE.Raycaster();
const HV = new THREE.Vector2();
const H = {
  mode: "explore", grab: null, hoverObj: null, hoverBox: null, orig: new Map(), hist: [],
  clip: null, clipAxis: "x", clipPos: 0.5, clipFlip: false, preview: null,
  xray: false, xrayOpacity: 0.22, mats: new Map(), isolated: null, hidden: [], explode: 0, zoom: null, mouseFor: null,
};
const holoRoots = () => K.modules.map((m) => m.root).filter(Boolean);
const holoEmit = (event, data = {}) => emit("holo", { payload: { event, mode: H.mode, ...data } });
const liveObj = (o) => { let p = o; while (p) { if (p === K.three?.scene) return true; p = p.parent; } return false; };

function holoBounds() {
  const b = new THREE.Box3();
  for (const r of holoRoots()) r.traverse((o) => { if ((o.isMesh) && o.visible && !o.userData.kernel && !o.userData.holo) b.expandByObject(o); });
  return b;
}
function passesClip(p) { return !H.clip || H.clip.distanceToPoint(p) >= -1e-4; }
function holoHit(nx, ny) {
  const T = K.three; if (!T) return null;
  HV.set(nx, ny); HR.setFromCamera(HV, T.camera);
  const hits = HR.intersectObjects(holoRoots(), true);
  return hits.find((h) => h.object.isMesh && h.object.visible && !h.object.userData.kernel && !h.object.userData.holo && passesClip(h.point) && visibleChain(h.object)) ?? null;
}
function visibleChain(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }
/** The most specific meaningful component: a named mesh (asset part), a registered object, or the top-level part. */
function holoPart(obj) {
  const roots = holoRoots();
  let o = obj;
  while (o.parent && !roots.includes(o.parent) && !o.name && o.userData.labId === undefined) o = o.parent;
  return o;
}
const partName = (o) => humanize(String(o.name || o.userData.assetId || o.geometry?.type?.replace("Geometry", "") || "part").replace(/^VH_[MF]_/, "").replace(/^(mesh|node|object)[_-]?\d*$/i, "part"));
function partId(o) {
  if (o.userData.labId !== undefined && K.objects.has(o.userData.labId)) return o.userData.labId;
  const id = "part:" + o.uuid.slice(0, 8);
  if (!K.objects.has(id)) {
    // readable context: the whole object this part belongs to (its registered parent, else the library model)
    let a = o.parent; while (a && !(a.userData.labId !== undefined && K.objects.has(a.userData.labId)) && !a.userData.assetId) a = a.parent;
    const whole = a ? (a.userData.labId !== undefined && K.objects.get(a.userData.labId)?.meta.name) || humanize(a.userData.assetId || "model") : null;
    register(id, o, { name: partName(o), role: whole ? `part of the ${String(whole).toLowerCase()}` : "component", description: whole ? `This is one part of the ${whole}. Select "Ask tutor" to learn what it does and how it connects to the parts around it.` : "", props: () => { const b = new THREE.Box3().setFromObject(o); const s = b.getSize(new THREE.Vector3()); return { width: s.x, height: s.y, depth: s.z }; } });
  }
  return id;
}
function remember(o) { if (!H.orig.has(o)) H.orig.set(o, { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible }); }
function pushHist(e) { H.hist.push(e); if (H.hist.length > 60) H.hist.shift(); }

/** All separable components (named meshes / registered parts), excluding particles and lines. */
function holoParts() {
  const set = new Set();
  for (const r of holoRoots()) r.traverse((o) => { if (o.isMesh && !o.userData.kernel && !o.userData.holo && !o.isPoints && !o.isLine) set.add(holoPart(o)); });
  let parts = [...set].filter((o) => !holoRoots().includes(o));
  // a part that contains another part is an assembly — keep the inner, more specific parts
  parts = parts.filter((p) => !parts.some((q) => q !== p && isAncestor(p, q)));
  return parts.slice(0, 80);
}
function isAncestor(a, b) { let p = b.parent; while (p) { if (p === a) return true; p = p.parent; } return false; }

function setHover(o) {
  const T = K.three; if (!T || H.hoverObj === o) return;
  H.hoverObj = o;
  if (H.hoverBox) { T.scene.remove(H.hoverBox); H.hoverBox.geometry.dispose(); H.hoverBox.material.dispose(); H.hoverBox = null; }
  if (o) { H.hoverBox = new THREE.BoxHelper(o, "#FFB454"); H.hoverBox.userData.kernel = true; H.hoverBox.userData.holo = true; T.scene.add(H.hoverBox); }
  holoEmit("hover", o ? { id: partId(o), name: partName(o) } : { id: null });
}

// ---- clipping (cross-section) ----
function applyClip() {
  const T = K.three; if (!T) return;
  if (!H.clip) {
    T.renderer.clippingPlanes = [];
    if (H.preview) { T.scene.remove(H.preview); H.preview.geometry.dispose(); H.preview.material.dispose(); H.preview = null; }
    return;
  }
  const b = holoBounds(); if (b.isEmpty()) return;
  const ax = { x: 0, y: 1, z: 2 }[H.clipAxis] ?? 0;
  const n = new THREE.Vector3().setComponent(ax, H.clipFlip ? 1 : -1);
  const min = b.min.getComponent(ax), max = b.max.getComponent(ax);
  const at = min + (max - min) * Math.min(1, Math.max(0, H.clipPos));
  // keep the side where n·p + c >= 0
  H.clip.set(n, -n.getComponent(ax) * at);
  T.renderer.clippingPlanes = [H.clip];
  const size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
  const w = ax === 0 ? size.z : size.x, h = ax === 1 ? size.z : size.y;
  if (!H.preview) {
    H.preview = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: "#58E5FF", transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)), new THREE.LineBasicMaterial({ color: "#58E5FF", transparent: true, opacity: 0.8 }));
    edge.userData.kernel = true; edge.userData.holo = true; H.preview.add(edge);
    H.preview.userData.kernel = true; H.preview.userData.holo = true;
    T.scene.add(H.preview);
  }
  H.preview.scale.set(w * 1.25 + 0.2, h * 1.25 + 0.2, 1);
  H.preview.position.copy(c).setComponent(ax, at + n.getComponent(ax) * 0.003);
  H.preview.rotation.set(ax === 1 ? -Math.PI / 2 : 0, ax === 0 ? Math.PI / 2 : 0, 0);
}

// ---- x-ray / isolate ----
function setXray(on, opacity = H.xrayOpacity) {
  H.xray = on; H.xrayOpacity = opacity;
  const sel = K.selected && K.objects.get(K.selected)?.obj;
  for (const r of holoRoots()) r.traverse((o) => {
    if (!o.isMesh || o.userData.kernel || o.userData.holo) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const keep = sel && (o === sel || isAncestor(sel, o));
    if (on && !keep && !o.userData.holoXray) {
      // per-mesh clone so shared materials of the selected part stay solid
      o.userData.holoXray = o.material;
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) { m.transparent = true; m.opacity = Math.min(m.opacity ?? 1, opacity); m.depthWrite = false; }
    } else if (o.userData.holoXray && (!on || keep)) {
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
      o.material = o.userData.holoXray; delete o.userData.holoXray;
    } else if (on && o.userData.holoXray) {
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.opacity = opacity;
    }
    void mats;
  });
}
function setIsolate(on) {
  for (const o of H.hidden) o.visible = true;
  H.hidden = []; H.isolated = null;
  const sel = on && K.selected && K.objects.get(K.selected)?.obj;
  if (!sel) return false;
  for (const p of holoParts()) if (p !== sel && !isAncestor(sel, p) && !isAncestor(p, sel) && p.visible) { p.visible = false; H.hidden.push(p); }
  H.isolated = K.selected;
  syncLabelVis();
  return true;
}

// ---- exploded view ----
function setExplode(amount) {
  const parts = holoParts();
  if (parts.length < 2) return false;
  H.explode = Math.min(1, Math.max(0, amount));
  for (const p of parts) remember(p);
  // centre and radius from the ORIGINAL layout
  const center = new THREE.Vector3(), tmp = new THREE.Vector3(), wp = new Map();
  for (const p of parts) { const o = H.orig.get(p); const w = p.parent ? p.parent.localToWorld(o.p.clone()) : o.p.clone(); const b = new THREE.Box3().setFromObject(p); const bc = b.isEmpty() ? w : b.getCenter(tmp.clone()).sub(p.getWorldPosition(new THREE.Vector3())).add(w); wp.set(p, { w, bc }); center.add(bc); }
  center.multiplyScalar(1 / parts.length);
  const radius = Math.max(0.5, holoBounds().getSize(tmp).length() * 0.5);
  for (const p of parts) {
    const { w, bc } = wp.get(p);
    const dir = bc.clone().sub(center); if (dir.lengthSq() < 1e-8) dir.set(0, 1, 0);
    dir.normalize().multiplyScalar(radius * 0.9 * H.explode);
    const target = w.clone().add(dir);
    tweenTo(p, p.parent ? p.parent.worldToLocal(target) : target);
  }
  return true;
}

function restoreAll() {
  reassemble();
  H.hist = []; H.explode = 0; H.clip = null; applyClip(); setXray(false); setIsolate(false); setHover(null);
  fitView({ force: true });
}
function undo() {
  const e = H.hist.pop(); if (!e) return false;
  if (e.type === "move" && liveObj(e.obj)) tweenTo(e.obj, e.p, e.q);
  if (e.type === "explode") setExplode(e.prev);
  if (e.type === "clip") { H.clip = e.prev ? new THREE.Plane() : null; Object.assign(H, { clipAxis: e.axis, clipPos: e.pos, clipFlip: e.flip }); applyClip(); }
  if (e.type === "xray") setXray(e.prev);
  if (e.type === "isolate") { if (e.prevSel) select(e.prevSel, "holo"); setIsolate(e.prev); }
  if (e.type === "camera" && K.three) { K.three.camera.position.copy(e.pos); K.three.controls.target.copy(e.target); }
  return true;
}

// ---- grab / drag (hands or mouse) ----
const DRAG_PLANE = new THREE.Plane();
function grabStart(nx, ny) {
  const T = K.three; if (!T) return null;
  const hit = holoHit(nx, ny);
  const part = hit ? holoPart(hit.object) : null;
  if (H.mode === "separate" && part) {
    remember(part);
    pushHist({ type: "move", obj: part, p: part.position.clone(), q: part.quaternion.clone() });
    const wp = part.getWorldPosition(new THREE.Vector3());
    DRAG_PLANE.setFromNormalAndCoplanarPoint(T.camera.getWorldDirection(new THREE.Vector3()).negate(), hit.point);
    H.grab = { kind: "part", obj: part, offset: wp.sub(hit.point) };
    select(partId(part), "holo");
    holoEmit("grab", { id: partId(part), name: partName(part) });
    return H.grab;
  }
  if (H.mode === "dissect") {
    if (!H.clip) { pushHist({ type: "clip", prev: false, axis: H.clipAxis, pos: H.clipPos, flip: H.clipFlip }); H.clip = new THREE.Plane(); applyClip(); }
    else pushHist({ type: "clip", prev: true, axis: H.clipAxis, pos: H.clipPos, flip: H.clipFlip });
    H.grab = { kind: "clip", pos0: H.clipPos, x0: nx, y0: ny };
    return H.grab;
  }
  // explore / x-ray / separate-on-empty: orbit the camera around the model (the model itself is untouched)
  pushHist({ type: "camera", pos: T.camera.position.clone(), target: T.controls.target.clone() });
  const off = T.camera.position.clone().sub(T.controls.target);
  H.grab = { kind: "orbit", sph: new THREE.Spherical().setFromVector3(off), x0: nx, y0: ny };
  if (part && H.mode !== "separate") select(partId(part), "holo");
  K.userMovedCamera = true;
  return H.grab;
}
function grabMove(nx, ny, sens = 1) {
  const T = K.three, g = H.grab; if (!T || !g) return;
  if (g.kind === "part") {
    if (!liveObj(g.obj)) { H.grab = null; return; }
    HV.set(nx, ny); HR.setFromCamera(HV, T.camera);
    const p = new THREE.Vector3();
    if (!HR.ray.intersectPlane(DRAG_PLANE, p)) return;
    p.add(g.offset);
    g.obj.position.copy(g.obj.parent ? g.obj.parent.worldToLocal(p) : p);
  } else if (g.kind === "clip") {
    const d = H.clipAxis === "y" ? ny - g.y0 : nx - g.x0;
    H.clipPos = Math.min(1, Math.max(0, g.pos0 + d * 0.6 * sens));
    applyClip();
  } else if (g.kind === "orbit") {
    const s = g.sph.clone();
    s.theta -= (nx - g.x0) * Math.PI * 1.1 * sens;
    s.phi = Math.min(Math.PI - 0.05, Math.max(0.05, s.phi + (ny - g.y0) * Math.PI * 0.8 * sens));
    T.camera.position.copy(T.controls.target).add(new THREE.Vector3().setFromSpherical(s));
    T.camera.lookAt(T.controls.target);
  }
}
function grabEnd() {
  const g = H.grab; H.grab = null;
  if (!g) return;
  if (g.kind === "part" && liveObj(g.obj)) holoEmit("moved", { id: partId(g.obj), name: partName(g.obj) });
  if (g.kind === "clip") holoEmit("clip", { axis: H.clipAxis, pos: round(H.clipPos) });
}

function holoAttachMouse() {
  const T = K.three; if (!T || H.mouseFor === T.renderer) return;
  H.mouseFor = T.renderer;
  const el = T.renderer.domElement;
  const ndc = (e) => { const r = el.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1]; };
  // mouse fallback for Separate / Dissect: left-drag moves a part or the cutting plane (orbit stays on empty space)
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || (H.mode !== "separate" && H.mode !== "dissect")) return;
    const [x, y] = ndc(e);
    if (H.mode === "separate" && !holoHit(x, y)) return;
    T.controls.enabled = false;
    grabStart(x, y);
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", (e) => {
    const [x, y] = ndc(e);
    if (H.grab && !T.controls.enabled) grabMove(x, y);
    else if (H.mode !== "explore" && !e.buttons) { const h = holoHit(x, y); setHover(h ? holoPart(h.object) : null); }
  });
  const up = () => { if (!T.controls.enabled) { grabEnd(); T.controls.enabled = true; } };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}

// ---- part name labels (generic: one label per separable part, attached so it follows the part) ----
function setPartLabels(on, mode) {
  for (const l of H.labels ?? []) { l.parent?.remove(l); l.element?.remove(); }
  H.labels = []; H.labelsOn = !!on;
  if (mode) H.labelMode = mode;
  if (!on || !K.three) return 0;
  for (const p of holoParts().slice(0, 40)) {
    if (p.children.some((c) => c.isCSS2DObject && !c.userData.holo)) continue; // the generated code already labelled it
    const b = new THREE.Box3().setFromObject(p);
    if (b.isEmpty()) continue;
    const top = b.getCenter(new THREE.Vector3()); top.y = b.max.y;
    const el = document.createElement("div");
    el.className = "lbl holo-lbl"; el.textContent = partName(p);
    const o = new CSS2DObject(el);
    o.userData.kernel = true; o.userData.holo = true;
    p.updateWorldMatrix(true, false);
    o.position.copy(p.worldToLocal(top));
    p.add(o); H.labels.push(o);
  }
  syncLabelVis();
  return H.labels.length;
}
const LBL = new THREE.Vector3();
/** focus mode: only the hovered + selected part are named. all mode: every part, but overlapping labels are hidden (nearest wins). */
function syncLabelVis() {
  const T = K.three; if (!T || !H.labels?.length) return;
  const sel = K.selected && K.objects.get(K.selected)?.obj;
  const r = T.renderer.domElement.getBoundingClientRect();
  const cand = [];
  for (const l of H.labels) {
    const p = l.parent; l.visible = false;
    if (!p || !visibleChain(p)) continue;
    const pri = p === sel ? 0 : p === H.hoverObj ? 1 : 2;
    if (H.labelMode !== "all" && pri === 2) continue;
    l.getWorldPosition(LBL); const d = LBL.distanceTo(T.camera.position); LBL.project(T.camera);
    if (LBL.z > 1) continue;
    const w = l.element.textContent.length * 6.7 + 16;
    cand.push({ l, pri, d, x: (LBL.x * 0.5 + 0.5) * r.width - w / 2, y: (-LBL.y * 0.5 + 0.5) * r.height - 11, w, h: 22 });
  }
  cand.sort((a, b) => a.pri - b.pri || a.d - b.d);
  const placed = [];
  for (const c of cand) {
    if (placed.some((q) => c.x < q.x + q.w && c.x + c.w > q.x && c.y < q.y + q.h && c.y + c.h > q.y)) continue;
    placed.push(c); c.l.visible = true;
    c.l.element.classList.toggle("accent", c.pri === 0);
  }
}

// ---- smooth motion (reassemble / explode / restore animate instead of snapping) ----
const TW = [];
function tweenTo(obj, p, q, s) {
  for (let i = TW.length - 1; i >= 0; i--) if (TW[i].obj === obj) TW.splice(i, 1);
  TW.push({ obj, t: 0, p0: obj.position.clone(), q0: obj.quaternion.clone(), s0: obj.scale.clone(), p1: p.clone(), q1: (q ?? obj.quaternion).clone(), s1: (s ?? obj.scale).clone() });
}
let labelClock = 0;
function holoTick(realDt) {
  for (let i = TW.length - 1; i >= 0; i--) {
    const w = TW[i];
    if (!liveObj(w.obj) || (H.grab?.obj === w.obj)) { TW.splice(i, 1); continue; }
    w.t = Math.min(1, w.t + realDt * 1.4);
    const e = w.t < 0.5 ? 4 * w.t ** 3 : 1 - (-2 * w.t + 2) ** 3 / 2; // ease in-out cubic
    w.obj.position.lerpVectors(w.p0, w.p1, e); w.obj.quaternion.slerpQuaternions(w.q0, w.q1, e); w.obj.scale.lerpVectors(w.s0, w.s1, e);
    if (w.t >= 1) TW.splice(i, 1);
  }
  labelClock += realDt;
  if (H.labels?.length && labelClock > 0.12) { labelClock = 0; syncLabelVis(); }
}
/** Animate every moved part back to where it started (camera, cut and x-ray untouched). */
function reassemble() {
  let n = 0;
  for (const [o, s] of H.orig) if (liveObj(o)) { tweenTo(o, s.p, s.q, s.s); o.visible = s.v; n++; }
  H.explode = 0;
  return n;
}

function holoState() {
  const parts = K.three ? holoParts() : [];
  return {
    scene3d: !!K.three, mode: H.mode, parts: parts.length, named: parts.filter((p) => p.name && !/^(mesh|node|object)?[_-]?\d*$/i.test(p.name)).length,
    clip: !!H.clip, clipAxis: H.clipAxis, clipPos: round(H.clipPos), clipFlip: H.clipFlip, labels: !!H.labelsOn, labelMode: H.labelMode ?? "focus", labelCount: (H.labels ?? []).length, xray: H.xray, explode: H.explode, isolated: H.isolated, undo: H.hist.length,
    partNames: parts.slice(0, 40).map(partName),
  };
}

function holoCommand(a) {
  const T = K.three;
  if (!T) return { ok: false, reason: "This experiment is 2D — HoloLab needs a 3D scene." };
  holoAttachMouse();
  switch (a.op) {
    case "state": return { ok: true, ...holoState() };
    case "mode": H.mode = ["explore", "dissect", "separate", "xray"].includes(a.mode) ? a.mode : "explore"; if (H.mode === "xray" && !H.xray) { pushHist({ type: "xray", prev: false }); setXray(true); } if (H.mode === "explore") setHover(null); return { ok: true, ...holoState() };
    case "hover": { const h = holoHit(a.x, a.y); setHover(h ? holoPart(h.object) : null); return { ok: true }; }
    case "select": { const h = holoHit(a.x, a.y); if (!h) return { ok: false }; const p = holoPart(h.object); select(partId(p), "holo"); if (H.xray) setXray(true); return { ok: true, id: partId(p), name: partName(p) }; }
    case "grab": { const g = grabStart(a.x, a.y); return { ok: !!g, kind: g?.kind }; }
    case "drag": grabMove(a.x, a.y, a.sens ?? 1); return { ok: true };
    case "release": grabEnd(); return { ok: true };
    case "zoom-start": H.zoom = { d: T.camera.position.distanceTo(T.controls.target), cam: T.camera.position.clone() }; pushHist({ type: "camera", pos: T.camera.position.clone(), target: T.controls.target.clone() }); return { ok: true };
    case "zoom": {
      if (!H.zoom) return { ok: false };
      const d = Math.min(T.controls.maxDistance || 50, Math.max(0.3, H.zoom.d / Math.min(4, Math.max(0.25, a.ratio || 1))));
      const dir = T.camera.position.clone().sub(T.controls.target).normalize();
      T.camera.position.copy(T.controls.target).add(dir.multiplyScalar(d));
      return { ok: true };
    }
    case "zoom-end": H.zoom = null; return { ok: true };
    case "clip": {
      pushHist({ type: "clip", prev: !!H.clip, axis: H.clipAxis, pos: H.clipPos, flip: H.clipFlip });
      if (a.on === false) H.clip = null; else if (!H.clip) H.clip = new THREE.Plane();
      if (a.axis) H.clipAxis = a.axis; if (typeof a.pos === "number") H.clipPos = a.pos; if (typeof a.flip === "boolean") H.clipFlip = a.flip;
      applyClip(); holoEmit("clip", { on: !!H.clip, axis: H.clipAxis, pos: round(H.clipPos) });
      return { ok: true, ...holoState() };
    }
    case "explode": { const prev = H.explode; const ok = setExplode(a.amount ?? 0.6); if (ok) pushHist({ type: "explode", prev }); return { ok, reason: ok ? undefined : "This model has no separate components to explode.", ...holoState() }; }
    case "xray": pushHist({ type: "xray", prev: H.xray }); setXray(a.on !== false, a.opacity ?? H.xrayOpacity); return { ok: true, ...holoState() };
    case "isolate": { pushHist({ type: "isolate", prev: !!H.isolated, prevSel: H.isolated }); const ok = setIsolate(a.on !== false); return { ok: a.on === false || ok, reason: ok || a.on === false ? undefined : "Select a part first.", ...holoState() }; }
    case "undo": return { ok: undo(), ...holoState() };
    case "labels": { const n = setPartLabels(a.on !== false, a.mode); return { ok: true, count: n, ...holoState() }; }
    case "reassemble": { const n = reassemble(); holoEmit("reassembled", { count: n }); return { ok: true, moved: n, ...holoState() }; }
    case "restore": restoreAll(); holoEmit("restored"); return { ok: true, ...holoState() };
    case "exit": grabEnd(); setHover(null); setPartLabels(false); H.mode = "explore"; return { ok: true };
    default: return { ok: false, reason: "unknown holo op" };
  }
}

async function onCommand(c) {
  const a = c.args ?? {};
  const ack = (ok, result) => emit("ack", { key: c.cmd, payload: { cmdId: c.cmdId, ok, result } });
  try {
    switch (c.cmd) {
      case "mount": await mount(a); return ack(true);
      case "set-param": return ack(true, { value: setParam(a.id, a.value, a.origin ?? "host", c.cmdId) });
      case "narrating": K.narrating = !!a.on; return ack(true);
      case "play": K.playing = true; return ack(true);
      case "pause": K.playing = false; return ack(true);
      case "speed": K.speed = Math.min(8, Math.max(0.05, Number(a.speed) || 1)); return ack(true, { speed: K.speed });
      case "reset": if (K.lastGood) await mount({ ...K.lastGood, revision: K.revision, reset: true }); return ack(true);
      case "snapshot": return ack(true, takeSnapshot());
      case "restore": {
        // restore non-parameter state, then route parameters through setParam so every restored
        // value is emitted as exact state-changed telemetry and listeners rebuild dependent state
        const snap = a.snapshot ?? {};
        applySnapshot({ ...snap, params: {} });
        for (const [id, v] of Object.entries(snap.params ?? {})) if (K.specs[id] && K.params[id] !== v) setParam(id, v, a.origin ?? "runtime");
        return ack(true);
      }
      case "highlight": highlight(a.id); if (a.id) select(a.id, a.origin ?? "host"); return ack(true);
      case "focus": return ack(focus(a.id));
      case "add-plot": {
        const h = plot(a.id, { title: a.title, measurements: a.measurements, xLabel: a.xLabel ?? (a.measurements ? "t (s)" : ""), window: a.window ?? 12, owner: "host" });
        if (a.series) for (const [k, pts] of Object.entries(a.series)) h.set(k, pts);
        return ack(true);
      }
      case "sample": return ack(true, { time: K.time, params: { ...K.params }, measurements: measurementsSnapshot(), checks: [...K.checks.values()], invariants: [...K.invariants.values()].map(({ fn, ...r }) => r) });
      case "theme": setTheme(a.theme); return ack(true);
      case "fit": return ack(true, { moved: fitView({ force: true }) });
      case "holo": return ack(true, holoCommand(a ?? {}));
      case "emphasize": emphasize(a.id, a.on !== false); return ack(true);
      case "asset-data": onAssetData(a); return ack(true);
      case "camera": if (K.three && a.position) { K.three.camera.position.fromArray(a.position); if (a.target) K.three.controls.target.fromArray(a.target); } return ack(true);
      default: return ack(false, "unknown command");
    }
  } catch (e) { ack(false, String(e.message)); reportError(e, "event"); }
}

// ------------------------------------------------------------------ main loop
let lastT = performance.now(), lastInv = 0, lastPlot = 0, frames = 0, fpsT = performance.now();
let lastTickAt = performance.now();
function rafLoop(now) { requestAnimationFrame(rafLoop); frame(now); }
// Fallback ticker: when rAF is suspended (hidden pane, off-screen window, headless eval) the
// simulation, measurements and invariants keep advancing at timer rate instead of freezing.
setInterval(() => { const now = performance.now(); if (now - lastTickAt > 400) frame(now); }, 250);
function frame(now) {
  lastTickAt = now;
  const realDt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  const t0 = performance.now();
  const dt = K.playing ? realDt * K.speed : 0;
  if (K.playing) K.time += dt;
  for (const mod of K.modules) if (!mod.faulted) for (const fn of mod.loops) fn(dt, K.time, realDt);
  for (const mod of K.modules) for (const p of mod.particles) p.tick(K.time);
  const T = K.three;
  if (T) {
    holoTick(realDt);
    if (K.camTween) {
      const tw = K.camTween; tw.t = Math.min(1, tw.t + realDt * 1.6); const e = tw.t * tw.t * (3 - 2 * tw.t);
      T.camera.position.lerpVectors(tw.from, tw.to, e); T.controls.target.lerpVectors(tw.tf, tw.tt, e);
      if (tw.t >= 1) K.camTween = null;
    }
    if (K.pendingCamera) { T.camera.position.fromArray(K.pendingCamera.position); T.controls.target.fromArray(K.pendingCamera.target); K.pendingCamera = null; }
    if (now - (K.lastShadowScan || 0) > 1000) { K.lastShadowScan = now; for (const m of K.modules) if (m.root) shadowed(m.root); }
    // emphasis pulse for the part being explained: applied around the render only, so it never
    // fights transforms the simulation writes every frame
    let ef = 1;
    if (K.emph?.obj) { const ph = (now - K.emph.t0) / 1000; ef = 1 + 0.14 * Math.pow(Math.sin(ph * Math.PI * 1.2), 2); K.emph.obj.scale.multiplyScalar(ef); }
    T.highlight?.update();
    T.controls.update();
    T.composer.render();
    if (ef !== 1) K.emph.obj.scale.divideScalar(ef);
    T.labels.render(T.scene, T.camera);
  }
  if (now - lastInv > 200) { lastInv = now; evalInvariants(); }
  if (now - lastPlot > 66) { lastPlot = now; drawPlots(); }
  if (K.pendingCause || now - K.lastMeasureEmit > 500) {
    if (Object.keys(K.measurements).length) {
      emit("measurement-updated", { measurements: measurementsSnapshot(), payload: { time: round(K.time), cause: K.pendingCause, params: { ...K.params }, selected: K.selected ? objectInfo(K.selected) : undefined } });
    }
    K.pendingCause = null; K.lastMeasureEmit = now;
  }
  if (!K.interactiveSent && K.baseModule && !K.baseModule.faulted && performance.now() - K.mountStart > 0) {
    K.interactiveSent = true;
    const glOk = !!T || stage.querySelector("canvas,svg");
    emit("interactive", { payload: { msSinceMount: Math.round(performance.now() - K.mountStart), renderer: T ? "three" : glOk ? "2d/svg" : "dom", params: Object.keys(K.specs).length } });
  }
  K.frameMs = K.frameMs * 0.9 + (performance.now() - t0) * 0.1;
  frames++;
  if (now - fpsT > 1000) { K.fps = frames; frames = 0; fpsT = now; }
}
window.addEventListener("resize", () => K.resizeFns.forEach((f) => f()));
new ResizeObserver(() => K.resizeFns.forEach((f) => f())).observe(stage);
setInterval(() => emit("heartbeat", { payload: { fps: K.fps, frameMs: round(K.frameMs), time: round(K.time), modules: K.modules.length, objects: K.objects.size } }), 1000);
requestAnimationFrame(rafLoop);

bridge.setHandler(onCommand);
bridge.setErrorHandler((e, stage) => reportError(e, stage, current));
emit("runtime-ready", { payload: { three: THREE.REVISION, math: !!math } });
