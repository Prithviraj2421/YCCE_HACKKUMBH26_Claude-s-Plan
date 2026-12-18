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
  // ---- universal interaction (hands / mouse / cards) ----
  mode: "interact", // "interact" | "dissect"
  mouseGrab: false, // mouse drags move any registered object (camera orbit on empty space)
  partPick: true, // segmented assets select individual named parts
  interactions: [], // validated META.interactions
  handlers: new Map(), // lab.interact id -> {mod, cb, target, axis, gesture}
  caps: new Map(), // pointer id -> capture
  ptrSeq: new Map(), // pointer id -> last seq (stale frame guard)
  hover: new Map(), // pointer id -> {id, helper}
  hidden: new Set(), // objects hidden by isolate (restored by show-all)
  orig: new Map(), // part id -> original local transform (exact reassembly)
  undo: [],
  explode: new Map(), // assembly id -> factor
  ar: null, // {on, W, Winv, prev, binds}
  flows: new Set(),
  assembled: new Map(), // part id -> assembled local position (as loaded)
  assembledLook: new Map(), // part id -> {material, color, opacity, transparent} as loaded (colour key)
  lockAssembly: true, // organs stay together until the learner chooses to separate them
  flowOverlay: new Map(), // asset id -> [handles]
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
const SPLIT_RE = /dissect|explod|disassembl/i; // generated "take apart" controls start assembled (not physics separations)
const UNLOCK_RE = /dissect|explod|disassembl|reveal|cutaway|cross.?section|transparen|x.?ray|internal|inside/i; // learner changing these may alter the organ's look
const isSplitParam = (s) => s && SPLIT_RE.test(`${s.id} ${s.label ?? ""}`);
const isUnlockParam = (s) => s && UNLOCK_RE.test(`${s.id} ${s.label ?? ""}`);
function setParam(id, value, origin = "host", cmdId, extra) {
  const s = K.specs[id];
  if (!s) throw new Error(`Unknown parameter "${id}"`);
  if (origin !== "runtime" && isUnlockParam(s)) K.lockAssembly = false; // the learner asked for it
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
    payload: { requested, clamped, label: s.label, cmdId, ...(extra || {}) },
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
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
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
    // mouse/touch: click = select (shared pickObject path, same as hands); drag on a grabbable object = capture
    renderer.domElement.addEventListener("pointerdown", (e) => {
      K._down = [e.clientX, e.clientY];
      if (e.button !== 0) return;
      const ndc = toNdc(e.clientX, e.clientY);
      const pk = pickObject(ndc);
      if (pk && mouseCanGrab(pk)) { e.preventDefault(); pointerDown("mouse", ndc, { pick: pk, source: "mouse" }); renderer.domElement.setPointerCapture?.(e.pointerId); }
    });
    renderer.domElement.addEventListener("pointermove", (e) => { if (K.caps.has("mouse")) pointerMove("mouse", toNdc(e.clientX, e.clientY)); });
    renderer.domElement.addEventListener("pointerup", (e) => {
      const moved = !K._down || Math.hypot(e.clientX - K._down[0], e.clientY - K._down[1]) > 5;
      if (K.caps.has("mouse")) { pointerUp("mouse", "up", moved ? undefined : toNdc(e.clientX, e.clientY)); return; }
      if (moved) return;
      const pk = pickObject(toNdc(e.clientX, e.clientY), { autoRegister: true });
      select(pk ? pk.id : null, "scene");
    });
    renderer.domElement.addEventListener("pointercancel", () => { if (K.caps.has("mouse")) pointerUp("mouse", "cancel"); });
    renderer.domElement.addEventListener("wheel", (e) => {
      if (!(e.shiftKey || e.altKey) || !K.selected) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const sel = K.objects.get(K.selected); if (!sel) return;
      const id = sel.meta.isPart && K.mode !== "dissect" ? sel.meta.parent : K.selected;
      const d = e.deltaY || e.deltaX;
      try { partOp(e.shiftKey ? { op: "transform", id, scale: d < 0 ? 1.1 : 1 / 1.1 } : { op: "transform", id, rotate: d < 0 ? 0.15 : -0.15 }); } catch {}
    }, { capture: true, passive: false });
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
    K.three = { renderer, scene, camera, controls, composer, bloom, labels, grid, catcher, hemi, highlight: null, ray };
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
    // GLTFLoader sanitizes node names ("mitral valve" -> "mitral_valve"); keep the source labels
    const nodes = gltf.parser?.json?.nodes ?? [];
    obj.traverse((o) => {
      const a = gltf.parser?.associations?.get(o);
      const nd = a && Number.isInteger(a.nodes) ? nodes[a.nodes] : null;
      if (nd && nd.mesh !== undefined && nd.name) o.userData.sourceName = String(nd.name);
    });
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
  if ((res.tags ?? []).some((t) => t === "anatomy" || t === "organ") && !opts.material && !opts.color && opts.colorize !== false) colorizeAnatomy(obj);
  const isAnatomy = (res.tags ?? []).some((t) => t === "anatomy" || t === "organ");
  // organs are the main subject: never smaller than 3 units, whatever size the generated code asks for
  const wrapped = normalizeObject(shadowed(obj), isAnatomy ? Math.max(3, Number(opts.size) || 3.5) : opts.size ?? 2);
  if (isAnatomy) wrapped.userData.anatomy = true;
  if (Array.isArray(res.flows)) wrapped.userData.flows = res.flows.slice(0, 6);
  // named sub-meshes = selectable parts (only real loaded nodes; single meshes stay whole objects)
  const partNodes = [];
  obj.traverse((o) => {
    if (o.userData.sourceName) partNodes.push({ node: o, label: o.userData.sourceName });
    else if (o.isMesh && o.name && o !== obj && res.format !== "points") partNodes.push({ node: o, label: o.name.replace(/_/g, " ") });
  });
  const seenNodes = new Set();
  wrapped.userData.partNodes = partNodes.filter((p) => !seenNodes.has(p.node) && seenNodes.add(p.node));
  wrapped.userData.parts = wrapped.userData.partNodes.map((p) => p.label);
  wrapped.userData.assetId = id;
  wrapped.userData.license = res.license;
  return wrapped;
}
// Educational colour key (textbook convention: oxygen-rich red, oxygen-poor blue, valves gold, lobes distinct).
const ANATOMY_COLORS = [
  [/pulmonary vein/, "#e8434f"], [/pulmonary (trunk|artery)/, "#3d6be0"], [/vena cava|cardiac vein|\bvein/, "#3557c9"],
  [/aorta|coronary|arter/, "#e0303a"], [/valve/, "#f2c14e"], [/papillary/, "#ff9f43"],
  [/wall of left atrium/, "#f26d6d"], [/wall of right atrium/, "#5f86f0"], [/left atrium/, "#ff6b6b"], [/right atrium/, "#557cf0"],
  [/left ventricle/, "#d63c3c"], [/right ventricle/, "#4a6fe0"],
  [/upper lobe/, "#ff8fab"], [/middle lobe/, "#ffb38a"], [/lower lobe/, "#f48fb1"], [/lung surface/, "#ffc4d0", 0.28],
  [/frontal lobe/, "#5dade2"], [/parietal lobe/, "#58d68d"], [/temporal lobe/, "#f5b041"], [/occipital lobe/, "#af7ac5"], [/cerebellum/, "#ec7063"],
  [/limbic/, "#f7dc6f"], [/insula/, "#48c9b0"], [/subcortex/, "#a3e4d7"], [/pons|midbrain|medulla/, "#f0b27a"], [/thalamus/, "#f1948a"], [/ventricular/, "#85c1e9", 0.7],
  [/mandible/, "#f5cba7"], [/frontal bone/, "#fdebd0"], [/parietal bone/, "#fad7a0"], [/temporal bone/, "#f8c471"], [/occipital bone/, "#f0b27a"], [/sphenoid/, "#d2b4de"],
  [/maxilla/, "#aed6f1"], [/zygomatic/, "#a9dfbf"], [/nasal/, "#f9e79f"], [/palatine|lacrimal|vomer|ethmoid|concha/, "#e8daef"],
  [/sclera/, "#f4f6f7"], [/cornea/, "#aee6ff", 0.3], [/iris/, "#2e86c1"], [/lens/, "#fdfefe", 0.55], [/choroid/, "#a93226"], [/vitreous/, "#d6eaf8", 0.22], [/ligament/, "#f5b7b1"],
];
function colorizeAnatomy(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const n = normName(o.userData.sourceName ?? o.name);
    const hit = ANATOMY_COLORS.find(([re]) => re.test(n)); if (!hit) return;
    const [, color, opacity] = hit;
    o.material = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.18, roughness: 0.55, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.5, envMapIntensity: 0.6, ...(opacity ? { transparent: true, opacity, depthWrite: false } : {}) });
    o.userData.anatomyColor = color;
  });
}
// ---- live flow along a path through named parts (schematic): particles pulse with a heart rate
let dotTex = null;
function dotTexture() {
  if (dotTex) return dotTex;
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.45, "rgba(255,255,255,0.9)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  dotTex = new THREE.CanvasTexture(c); return dotTex;
}
function flowThrough(root, partNames, { color = "#ff3b3b", colorEnd, count = 260, speed = 0.35, bpm = 72, size = 0.16, name = "flow" } = {}) {
  root.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const pts = [], nodes = [], names = [];
  for (const nm of partNames) { const n = part(root, nm); if (n) { pts.push(new THREE.Box3().setFromObject(n).getCenter(new THREE.Vector3()).applyMatrix4(inv)); nodes.push(n); names.push(humanize(n.userData.sourceName ?? nm)); } }
  if (pts.length < 2) throw new Error(`flow "${name}": need at least two existing parts (found ${pts.length})`);
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const radius = new THREE.Box3().setFromPoints(pts).getSize(new THREE.Vector3()).length() * 0.02;
  const jitter = Array.from({ length: count }, () => [(Math.random() - 0.5) * radius, (Math.random() - 0.5) * radius, (Math.random() - 0.5) * radius]);
  const u = Float32Array.from({ length: count }, (_, i) => i / count);
  const c0 = new THREE.Color(color), c1 = new THREE.Color(colorEnd ?? color), c = new THREE.Color();
  // keep a constant on-screen size inside scaled asset wrappers
  const ws = new THREE.Vector3(); root.getWorldScale(ws);
  const mat = new THREE.PointsMaterial({ size, map: dotTexture(), vertexColors: true, transparent: true, opacity: 1, depthWrite: false, depthTest: false, sizeAttenuation: true, toneMapped: false });
  const points = new THREE.Points(geo, mat); points.renderOrder = 10; points.userData.kernel = true; points.name = "flow:" + name; points.frustumCulled = false;
  // translucent "vessel" tube along the path so the route is readable
  const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, radius * 0.9, 8, false), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false, depthTest: false, toneMapped: false }));
  line.userData.kernel = true; line.renderOrder = 9;
  const group = new THREE.Group(); group.add(line, points); group.userData.kernel = true; group.name = "flow:" + name;
  // direction arrows along the vessel path
  const up = new THREE.Vector3(0, 1, 0);
  for (const t of [0.18, 0.42, 0.66, 0.9]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(radius * 2.2, radius * 5, 16), new THREE.MeshBasicMaterial({ color, depthTest: false, toneMapped: false }));
    cone.position.copy(curve.getPointAt(t)); cone.quaternion.setFromUnitVectors(up, curve.getTangentAt(t).normalize());
    cone.renderOrder = 11; cone.userData.kernel = true; group.add(cone);
  }
  // pulse front (bolus) + "where is the blood now" label, active part glows
  const bolus = new THREE.Mesh(new THREE.SphereGeometry(radius * 2.4, 16, 12), new THREE.MeshBasicMaterial({ color: c1, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false }));
  bolus.renderOrder = 12; bolus.userData.kernel = true; group.add(bolus);
  const el = document.createElement("div"); el.className = "lbl accent"; el.style.borderColor = color; el.style.color = "#fff"; el.style.background = "rgba(10,14,22,.85)";
  const tag = new CSS2DObject(el); tag.userData.kernel = true; group.add(tag);
  const baseGlow = nodes.map((n) => n.material?.emissiveIntensity ?? 0);
  root.add(group);
  const st = { speed, bpm, t: 0, head: 0, active: -1 };
  const p = new THREE.Vector3();
  const wrap = (x) => { const y = x % 1; return Number.isFinite(y) ? (y < 0 ? y + 1 : y) : 0; };
  group.userData.tick = (dt) => {
    if (!(dt >= 0)) dt = 0;
    st.t += dt;
    const beat = Math.pow(Math.max(0, Math.sin(2 * Math.PI * st.t * st.bpm / 60)), 2); // pulsatile ejection
    const v = st.speed * (0.25 + 1.6 * beat) * (st.bpm / 72);
    for (let i = 0; i < count; i++) {
      u[i] = wrap(u[i] + v * dt);
      curve.getPointAt(u[i], p);
      pos[i * 3] = p.x + jitter[i][0]; pos[i * 3 + 1] = p.y + jitter[i][1]; pos[i * 3 + 2] = p.z + jitter[i][2];
      c.copy(c0).lerp(c1, u[i]); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    // the bolus travels one full path every few beats; the nearest real part lights up and is named
    st.head = wrap(st.head + v * dt * 0.8);
    curve.getPointAt(st.head, p); bolus.position.copy(p); bolus.material.color.copy(c0).lerp(c1, st.head);
    let k = 0, bd = Infinity; for (let j = 0; j < pts.length; j++) { const d = pts[j].distanceToSquared(p); if (d < bd) { bd = d; k = j; } }
    if (k !== st.active) {
      if (st.active >= 0) { const m = nodes[st.active].material; if (m?.emissiveIntensity !== undefined) m.emissiveIntensity = baseGlow[st.active]; }
      const m = nodes[k].material; if (m?.emissiveIntensity !== undefined) m.emissiveIntensity = Math.max(0.85, baseGlow[k] * 4);
      st.active = k;
      el.textContent = `${k + 1}/${pts.length} ${names[k]}${k < pts.length - 1 ? " → " + names[k + 1] : ""}`;
      tag.position.copy(pts[k]).add(new THREE.Vector3(0, radius * 10, 0));
    }
  };
  group.userData.dispose = () => { if (st.active >= 0) { const m = nodes[st.active].material; if (m?.emissiveIntensity !== undefined) m.emissiveIntensity = baseGlow[st.active]; } el.remove(); };
  K.flows.add(group);
  current?.disposers.push(() => { K.flows.delete(group); });
  return { group, curve, set bpm(x) { st.bpm = Math.max(0, Number(x) || 0); }, get bpm() { return st.bpm; }, set speed(x) { st.speed = Number(x) || 0; }, remove() { K.flows.delete(group); group.userData.dispose?.(); group.removeFromParent(); disposeTree(group); } };
}
/** Catalog-defined flows for an asset (e.g. heart3d circulation, lungs3d oxygenation). */
function assetFlows(root, opts = {}) {
  const out = [];
  if (root?.userData) root.userData.flowsActive = true;
  for (const f of root?.userData?.flows ?? []) { try { out.push(flowThrough(root, f.parts, { ...f, ...opts, color: f.color, colorEnd: f.colorEnd, name: f.name })); } catch (e) { emit("log", { payload: e.message }); } }
  return out;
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
const normName = (x) => String(x ?? "").toLowerCase().replace(/[_\s]+/g, " ").trim();
/** Find a named sub-part: exact source name first, then whole-word match (shortest wins: "left atrium" never returns "wall of left atrium"). */
const part = (obj, name) => {
  const q = normName(name); if (!q || !obj?.traverse) return null;
  const cands = [];
  obj.traverse((o) => { const n = normName(o.userData?.sourceName ?? o.name); if (n) cands.push([n, o]); });
  const exact = cands.find(([n]) => n === q); if (exact) return exact[1];
  const re = new RegExp(`(^| )${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`);
  const word = cands.filter(([n]) => re.test(n)).sort((a, b) => a[0].length - b[0].length)[0]; if (word) return word[1];
  return cands.filter(([n]) => n.includes(q)).sort((a, b) => a[0].length - b[0].length)[0]?.[1] ?? null;
};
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
  id = String(id).slice(0, 80);
  K.objects.set(id, { id, obj, meta: { name: meta.name ?? id, role: meta.role ?? "", description: meta.description ?? "", props: meta.props, parent: meta.parent, isPart: !!meta.isPart }, owner: meta.owner ?? current?.id });
  if (obj?.isObject3D) obj.userData.labId = id;
  if (obj?.isObject3D && !meta.isPart && obj.userData.partNodes?.length) registerParts(id, obj);
  if (obj?.isObject3D && !meta.isPart && obj.userData.flows?.length && meta.flows !== false) {
    const owner = current;
    setTimeout(() => { if (!obj.userData.flowsActive && K.objects.get(id)?.obj === obj && !K.flowOverlay.has(id)) { const prev = current; current = owner; try { K.flowOverlay.set(id, assetFlows(obj)); } finally { current = prev; } objectsChanged(); } }, 1200);
  }
  objectsChanged();
  return obj;
}
const slug = (x) => normName(x).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "part";
/** Per-instance part registry from the actually loaded nodes: <instanceId>/<part-slug>. */
function registerParts(parentId, root) {
  const parent = K.objects.get(parentId);
  const used = new Set();
  for (const { node, label } of root.userData.partNodes) {
    let pid = `${parentId}/${slug(label)}`; let k = 2;
    while (used.has(pid)) pid = `${parentId}/${slug(label)}-${k++}`;
    used.add(pid);
    const nice = humanize(label);
    K.objects.set(pid, {
      id: pid, obj: node, owner: parent?.owner,
      meta: { name: nice, role: "part", parent: parentId, isPart: true, sourceName: label, description: `Part of ${parent?.meta.name ?? parentId}${root.userData.license ? ` · ${root.userData.assetId} (${root.userData.license})` : ""}`,
        props: () => { const b = new THREE.Box3().setFromObject(node); const c = b.getCenter(new THREE.Vector3()); const z = b.getSize(new THREE.Vector3()); const o = K.orig.get(pid); return { x: c.x, y: c.y, z: c.z, width: z.x, height: z.y, depth: z.z, displaced: layers.get(pid)?.dp.length() ?? 0, visible: node.visible ? 1 : 0 }; } },
    });
    node.userData.labId = pid;
    if (!K.assembled.has(pid)) {
      K.assembled.set(pid, node.position.clone());
      const m = node.material;
      K.assembledLook.set(pid, { material: m, color: m?.color?.getHex?.(), opacity: m?.opacity, transparent: m?.transparent });
    }
  }
}
let objTimer = null;
function objectsChanged() { clearTimeout(objTimer); objTimer = setTimeout(emitObjects, 120); }
function objectList() {
  const out = [];
  for (const o of K.objects.values()) {
    if (out.length >= 300) break;
    const node = o.obj;
    out.push({ id: o.id, name: String(o.meta.name).slice(0, 80), role: String(o.meta.role || "").slice(0, 60), parent: o.meta.parent, isPart: o.meta.isPart || undefined,
      visible: node?.isObject3D ? node.visible : undefined, detached: o.meta.isPart && isMoved(o.id) ? true : undefined, moved: !o.meta.isPart && isMoved(o.id) ? true : undefined,
      parts: o.meta.isPart ? undefined : node?.userData?.partNodes?.length || undefined,
      flows: o.meta.isPart ? undefined : node?.userData?.flows?.length || undefined, flowOn: K.flowOverlay.has(o.id) || undefined });
  }
  return out;
}
function emitObjects() { emit("objects", { payload: { objects: objectList(), mode: K.mode, explode: Object.fromEntries(K.explode), undo: K.undo.length } }); }
function objectInfo(id) {
  const o = K.objects.get(id);
  if (!o) return null;
  let props = {};
  try { props = typeof o.meta.props === "function" ? o.meta.props() : o.meta.props ?? {}; } catch (e) { props = { error: String(e.message) }; }
  for (const k in props) if (typeof props[k] === "number") props[k] = round(props[k]);
  return { id, name: o.meta.name, role: o.meta.role, description: o.meta.description, props, parent: o.meta.parent, isPart: o.meta.isPart || undefined };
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
  if (!T || K.ar?.on) return false;
  const box = new THREE.Box3();
  let regs = [...K.objects.values()].filter((e) => !e.meta.isPart && e.obj?.isObject3D && visibleChain(e.obj));
  const organs = regs.filter((e) => e.obj.userData?.anatomy);
  if (organs.length) regs = organs; // the organ is the subject: frame it, not the supporting shapes
  for (const e of regs) { const b = new THREE.Box3().setFromObject(e.obj); if (!b.isEmpty() && Number.isFinite(b.min.x)) box.union(b); }
  if (box.isEmpty()) for (const m of K.modules) if (m.root) m.root.traverse((o) => {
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
  if (T.scene.fog) T.scene.fog.density = 0.018 * Math.min(1, 9 / Math.max(9, dist + radius));
  T.controls.maxDistance = Math.max(50, (dist + radius) * 6);
}

function setTheme(t) {
  K.theme = t === "light" ? "light" : "dark";
  setParticleTheme(K.theme);
  document.body.classList.toggle("light", K.theme === "light");
  const P = PALETTES[K.theme];
  if (K.three) {
    if (!K.passthrough && !K.ar?.on) K.three.scene.background = new THREE.Color(P.bg);
    K.three.scene.fog?.color.set(P.bg);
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
/** World-space box of an object: {size:[x,y,z], center:[x,y,z], min, max, radius}. */
function bbox(obj) {
  const b = new THREE.Box3().setFromObject(obj); const sz = b.getSize(new THREE.Vector3()); const c = b.getCenter(new THREE.Vector3());
  return { size: arr3(sz), center: arr3(c), min: arr3(b.min), max: arr3(b.max), radius: round(sz.length() / 2) };
}
function boxGap(a, b) {
  const dx = Math.max(0, b.min.x - a.max.x, a.min.x - b.max.x), dy = Math.max(0, b.min.y - a.max.y, a.min.y - b.max.y), dz = Math.max(0, b.min.z - a.max.z, a.min.z - b.max.z);
  return Math.hypot(dx, dy, dz);
}
/** Uniformly scale an object so its largest dimension equals `size` (keeps position). */
function fitSize(obj, size) { const sz = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3()); const m = Math.max(sz.x, sz.y, sz.z); if (m > 0 && Number.isFinite(m)) obj.scale.multiplyScalar(size / m); return obj; }
/** Geometry facts the generator can act on: sizes, positions, long axis, on-screen coverage, off-screen, overlaps. */
function layoutReport() {
  const T = K.three; if (!T) return null;
  T.scene.updateMatrixWorld(true);
  const objs = [...K.objects.values()].filter((e) => !e.meta.isPart && e.obj?.isObject3D && visibleChain(e.obj)).slice(0, 24);
  const items = objs.map((e) => {
    const b = new THREE.Box3().setFromObject(e.obj); if (b.isEmpty() || !Number.isFinite(b.min.x)) return null;
    const sz = b.getSize(new THREE.Vector3()); const c = b.getCenter(new THREE.Vector3());
    const dims = [sz.x, sz.y, sz.z]; const long = ["x", "y", "z"][dims.indexOf(Math.max(...dims))];
    // projected screen box (fraction of the viewport)
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1, behind = 0;
    for (const cx of [b.min.x, b.max.x]) for (const cy of [b.min.y, b.max.y]) for (const cz of [b.min.z, b.max.z]) {
      const v = new THREE.Vector3(cx, cy, cz).project(T.camera); if (v.z > 1) behind++;
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    const cl = (v) => Math.max(-1, Math.min(1, v));
    const visW = Math.max(0, cl(x1) - cl(x0)), visH = Math.max(0, cl(y1) - cl(y0)), fullW = Math.max(1e-9, x1 - x0), fullH = Math.max(1e-9, y1 - y0);
    return { id: e.id, name: e.meta.name, organ: e.obj.userData?.anatomy || undefined, size: arr3(sz), center: arr3(c), longAxis: long, aspect: round(Math.max(...dims) / Math.max(1e-9, Math.min(...dims))),
      screen: round(Math.max(visW, visH) / 2), onScreen: round((visW * visH) / (fullW * fullH)), behindCamera: behind === 8 || undefined, box: b };
  }).filter(Boolean);
  const overlaps = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const A = items[i].box, B = items[j].box; if (!A.intersectsBox(B)) continue;
    const I = A.clone().intersect(B); const vol = (bx) => { const z = bx.getSize(new THREE.Vector3()); return z.x * z.y * z.z; };
    const r = vol(I) / Math.max(1e-12, Math.min(vol(A), vol(B)));
    overlaps.push({ a: items[i].id, b: items[j].id, overlap: round(r), contains: A.containsBox(B) ? items[i].id : B.containsBox(A) ? items[j].id : undefined });
  }
  // connectivity: gap to the nearest other registered object, relative to own size
  for (const it of items) {
    let gap = Infinity;
    for (const o of items) if (o !== it) gap = Math.min(gap, it.box.distanceToPoint(o.box.getCenter(new THREE.Vector3())) <= 0 ? 0 : boxGap(it.box, o.box));
    const own = Math.max(...it.size);
    if (Number.isFinite(gap)) { it.gap = round(gap); if (items.length > 1 && gap > 0.35 * own && gap > 0.15) it.isolated = true; }
  }
  // motion since shortly after mount: did anything move, did any measurement change?
  let anyObjectMoved = false;
  for (const e of objs) { const p0 = K.poseT0?.get(e.id); if (!p0) continue; e.obj.updateWorldMatrix(true, false); const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); e.obj.matrixWorld.decompose(pos, q, sc); if (pos.distanceTo(p0.pos) > 1e-3 || q.angleTo(p0.q) > 1e-3) anyObjectMoved = true; }
  if (K.flows.size) anyObjectMoved = true;
  const constant = [], changing = [];
  for (const [id, h] of Object.entries(K.history)) { const vals = h.slice(-60).map((p) => p[1]); if (vals.length < 3) continue; (Math.max(...vals) - Math.min(...vals) > 1e-9 * Math.max(1, Math.abs(vals[0])) ? changing : constant).push(id); }
  let meshes = 0; for (const m of K.modules) m.root?.traverse((o) => { if ((o.isMesh || o.isPoints || o.isInstancedMesh) && !o.userData.kernel && visibleChain(o)) meshes++; });
  const motion = { anyObjectMoved, anyMeasurementChanged: changing.length > 0, constant, changing };
  const subject = items.slice().sort((a, b) => b.size[0] * b.size[1] * b.size[2] - a.size[0] * a.size[1] * a.size[2])[0];
  return { camera: { position: arr3(T.camera.position), target: arr3(T.controls.target), fov: T.camera.fov }, subject: subject?.id, objects: items.map(({ box, ...r }) => r), overlaps: overlaps.slice(0, 20), motion, meshes,
    geometryChecks: [...K.invariants.values()].filter((i) => /geom|fit|clear|inside|align|orient/i.test(i.id + " " + i.label)).map((i) => ({ id: i.id, label: i.label, ok: i.ok })) };
}
function makeLab(mod) {
  return {
    THREE, math, v3, mat, helix, coil, spring, tube, arrow, line, trail, gear, surface, label,
    lathe, extrude, roundedBox, capsule, cylinder, sphere, torus, vectorField, streamlines, part,
    /** particles streaming through named parts of an asset: lab.flowThrough(heart, ['left atrium','mitral valve','left ventricle','aortic valve','arch of aorta'], {color, colorEnd, bpm, speed}) */
    flowThrough: (root, names, o) => flowThrough(root, names, o),
    /** geometry: lab.bbox(obj) → {size, center, min, max, radius}; lab.fitSize(obj, size) → scale so largest dimension = size */
    bbox: (o) => bbox(o), fitSize: (o, sz) => fitSize(o, sz),
    /** catalog flow paths of an asset (heart3d: both circulations; lungs3d: oxygenation) → handles with .bpm / .speed */
    flows: (root, o) => assetFlows(root, o),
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
    /** Scientific hand/pointer handlers. cb: {target, axis, gesture, onGrab(e), onDrag(e), onRelease(e), onSpan(e), onCancel(e)} */
    interact: (id, cb = {}) => {
      if (typeof id !== "string" || !cb || typeof cb !== "object") throw new TypeError("lab.interact(id, { target, onGrab, onDrag, onRelease, onSpan })");
      const w = {}; for (const k of ["onGrab", "onDrag", "onRelease", "onSpan", "onCancel"]) if (typeof cb[k] === "function") w[k] = guard(cb[k], "event", mod);
      K.handlers.set(id, { mod, cb: w, target: cb.target, axis: cb.axis, gesture: cb.gesture });
      mod.disposers.push(() => { if (K.handlers.get(id)?.mod === mod) K.handlers.delete(id); });
    },
    /** true while a hand / mouse / card holds this object (treat it as externally controlled) */
    held: (id) => [...K.caps.values()].some((c) => c.id === id || c.rootId === id),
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
  // The generated source is the body of an async (strict) function (lab, THREE, math, app). It runs inside a
  // forgiving scope: a name the code uses but never declared ("dissection is not defined") resolves to the
  // matching META parameter's LIVE value, or to a harmless 0-like placeholder, instead of crashing the lab.
  return new Function("lab", "THREE", "math", "app", "__scope", `with (__scope) {\nreturn (async () => { "use strict";\n${code}\n})(); }\n//# sourceURL=neurolab-module-${id}.js`);
}
const RESERVED = new Set(["lab", "THREE", "math", "app", "__scope", "undefined", "NaN", "Infinity", "arguments", "eval"]);
function forgivingScope(meta) {
  const ids = (meta?.parameters ?? []).map((p) => p.id).filter(Boolean);
  const norm = (x) => String(x).toLowerCase().replace(/[^a-z0-9]/g, "");
  const store = new Map(), warned = new Set();
  const paramFor = (name) => {
    if (ids.includes(name)) return name;
    const n = norm(name); if (n.length < 3) return null;
    return ids.find((id) => norm(id) === n) ?? ids.find((id) => norm(id).startsWith(n.slice(0, 5)) || n.startsWith(norm(id).slice(0, 5))) ?? null;
  };
  const ghost = () => { const f = () => 0; f.valueOf = () => 0; f.toString = () => ""; return f; };
  return new Proxy(Object.create(null), {
    has(_, key) { return typeof key === "string" && !RESERVED.has(key) && !(key in globalThis); },
    get(_, key) {
      if (typeof key !== "string") return undefined;
      if (store.has(key)) return store.get(key);
      const pid = paramFor(key);
      if (!warned.has(key)) { warned.add(key); emit("log", { payload: `generated code used undeclared name "${key}" → ${pid ? `parameter ${pid} (live value)` : "placeholder 0"}` }); }
      if (pid) return K.params[pid];
      const g = ghost(); store.set(key, g); return g;
    },
    set(_, key, v) { store.set(key, v); return true; },
  });
}
function disposeModule(mod) {
  for (const d of mod.disposers.splice(0)) { try { d(); } catch {} }
  for (const p of mod.particles) { p.points.geometry.dispose(); p.material.dispose(); p.release?.(); }
  mod.uiEls.forEach((e) => e.remove());
  for (const [k, o] of K.objects) if (o.owner === mod.id) { K.objects.delete(k); K.orig.delete(k); K.hidden.delete(k); K.flowOverlay.delete(k); }
  for (const [pid, c] of K.caps) if (c.owner === mod.id || !K.objects.has(c.id)) pointerUp(pid, "cancel", undefined, "module replaced");
  for (const [k, h] of K.handlers) if (h.mod === mod) K.handlers.delete(k);
  K.undo = K.undo.filter((u) => K.objects.has(u.id));
  for (const k of [...K.explode.keys()]) if (!K.objects.has(k)) K.explode.delete(k);
  objectsChanged();
  for (const [k, i] of K.invariants) if (i.owner === mod.id) K.invariants.delete(k);
  for (const [k, s] of Object.entries(K.specs)) if (s.owner === mod.id) s.owner = "stale:" + mod.id;
  hud.querySelectorAll(".ro").forEach((e) => mod.uiEls.includes(e) && e.remove());
  K.modules = K.modules.filter((m) => m !== mod);
}
function applyMetaSpecs(meta, owner, kind) {
  if (kind === "app") K.interactions = [];
  // organs are presented assembled first: a generated "dissection / explode" control starts at its minimum
  for (const sp of meta?.parameters ?? []) if (isSplitParam(sp) && (sp.kind ?? "number") !== "toggle" && Number(sp.default) > Number(sp.min)) sp.default = sp.min;
  for (const b of Array.isArray(meta?.interactions) ? meta.interactions.slice(0, 16) : []) {
    if (b && typeof b.id === "string" && typeof b.target === "string" && ["drag", "span", "twist", "tap"].includes(b.gesture) && ["move", "set-param", "custom", "select"].includes(b.effect)) {
      K.interactions = K.interactions.filter((x) => x.id !== b.id).concat([{ ...b, owner }]);
    }
  }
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
  applyMetaSpecs(meta, id, kind);
  try {
    mod.api = (await fn(makeLab(mod), THREE, math, K.baseModule?.api ?? {}, forgivingScope(meta))) ?? {};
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
  // e. a different experiment starts clean (state from another experiment must not leak in)
  if (simId && simId !== K.simId && mode !== "extend" && !restore && K.simId) { K.state = {}; K.time = 0; K.history = {}; K.lastHistory = {}; }
  if (simId !== K.simId && !restore) { K.lockAssembly = true; K.assembled.clear(); K.assembledLook.clear(); }
  K.ptrSeq.clear();
  if (simId) K.simId = simId;
  K.revision = revision ?? K.revision + 1;
  if (mode === "extend") {
    try { compile(code, "probe"); } catch (e) { return emit("runtime-error", { payload: { ...errInfo(e, "compile"), mode } }); }
    try {
      const mod = await runModule(code, meta, "ext");
      current = K.baseModule ?? mod;
      emit("module-mounted", { payload: { mode, moduleId: mod.id, params: K.specs, measurements: K.mspecs, ms: performance.now() - K.mountStart } });
      setTimeout(reconcileBindings, 400);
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
    for (const ms of [400, 2500]) setTimeout(reconcileBindings, ms);
    { const simC = K.simId; fits.clear(); for (const ms of [700, 2600]) setTimeout(() => { if (K.simId === simC) { try { composeOrganScene(); } catch (e) { emit("log", { payload: "organ layout skipped: " + e.message }); } } }, ms); }
    if (!restore && K.framedSim !== K.simId) {
      // first mount of a new experiment: make sure what was built is actually in view
      K.framedSim = K.simId; K.userMovedCamera = false;
      for (const ms of [900, 3200]) setTimeout(() => { if (!K.userMovedCamera) fitView(); }, ms);
      const sim = K.simId;
      setTimeout(() => { if (K.simId !== sim) return; K.poseT0 = new Map(); for (const e of K.objects.values()) if (!e.meta.isPart && e.obj?.isObject3D) { e.obj.updateWorldMatrix(true, false); const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); e.obj.matrixWorld.decompose(pos, q, sc); K.poseT0.set(e.id, { pos, q }); } }, 1200);
      setTimeout(() => { if (K.simId === sim) { try { emit("layout", { payload: layoutReport() }); } catch (e) { emit("log", { payload: "layout report failed: " + e.message }); } } }, 4200);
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


// ------------------------------------------------------------------ universal interaction engine
// One input path for mouse, webcam hands (host-tracked, coordinates only) and printed cards.
// The host owns the camera and detection; the sandbox owns hit testing, binding, simulation and measurement.
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const arr3 = (v) => [round(v.x), round(v.y), round(v.z)];
function toNdc(cx, cy) {
  const r = K.three.renderer.domElement.getBoundingClientRect();
  return [((cx - r.left) / Math.max(1, r.width)) * 2 - 1, -((cy - r.top) / Math.max(1, r.height)) * 2 + 1];
}
/** A point ON the object's surface nearest its bounding-box centre (arches/tubes have empty centres). */
function surfacePoint(obj) {
  const ctr = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
  let best = null, bd = Infinity; const v = new THREE.Vector3();
  obj.updateWorldMatrix(true, true);
  obj.traverse((m) => {
    const pos = m.isMesh && m.visible && m.geometry?.attributes?.position; if (!pos) return;
    const step = Math.max(1, Math.floor(pos.count / 1500));
    for (let i = 0; i < pos.count; i += step) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); const d = v.distanceToSquared(ctr); if (d < bd) { bd = d; best = v.clone(); } }
  });
  return best ?? ctr;
}
function visibleChain(o) { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; }
function autoRegister(top, hitObj) {
  const roots = K.modules.map((m) => m.root).filter(Boolean);
  const id = "auto:" + top.uuid.slice(0, 6);
  if (!K.objects.has(id)) {
    const nm = top.name || top.userData.assetId || top.userData.specimen || hitObj?.name || (top.isPoints ? "Particle system" : top.geometry?.type?.replace("Geometry", "") || "Object");
    const owner = K.modules.find((m) => m.root && m.root === top.parent)?.id ?? (roots.length ? K.modules[0].id : undefined);
    register(id, top, { name: humanize(nm), role: top.userData.description || (top.isPoints ? "particle visualisation" : "scene object"), description: top.userData.license ? `Asset: ${top.userData.assetId} (${top.userData.license})` : "", owner, props: () => { const b = new THREE.Box3().setFromObject(top); const z = b.getSize(new THREE.Vector3()); return { x: top.position.x, y: top.position.y, z: top.position.z, width: z.x, height: z.y, depth: z.z }; } });
  }
  return id;
}
/** Shared picking for mouse, hands and keyboard-free selection: nearest registered descendant along the hit ancestry. */
function pickObject(ndc, opts = {}) {
  const T = K.three; if (!T || !ndc || !fin(ndc[0]) || !fin(ndc[1])) return null;
  T.ray.setFromCamera(new THREE.Vector2(ndc[0], ndc[1]), T.camera);
  const roots = K.modules.map((m) => m.root).filter(Boolean);
  const hits = T.ray.intersectObjects(roots, true).filter((h) => !h.object.isCSS2DObject && !h.object.userData.kernel && visibleChain(h.object));
  if (!hits.length) return null;
  const allowParts = opts.parts ?? (K.partPick || K.mode === "dissect");
  // nearest REGISTERED object along the ray wins (unregistered glass/walls in front do not block it)
  for (const hh of hits) for (let o = hh.object; o; o = o.parent) {
    const id = o.userData.labId; const e = id && K.objects.get(id);
    if (e && e.obj === o) { if (e.meta.isPart && !allowParts) continue; return { id, entry: e, hit: hh, point: hh.point.clone() }; }
  }
  const h = hits[0];
  if (!opts.autoRegister) return null; // hover never registers new objects
  let top = h.object; while (top.parent && !roots.includes(top.parent)) top = top.parent;
  autoRegister(top, h.object);
  return pickObject(ndc, { ...opts, autoRegister: false });
}
function lineage(id) {
  const out = []; const seen = new Set();
  const push = (x) => { if (x && !seen.has(x)) { seen.add(x); out.push(x); } };
  push(id); const e = K.objects.get(id); push(e?.meta.parent);
  for (let o = e?.obj?.parent; o; o = o.parent) if (o.userData?.labId) push(o.userData.labId);
  return out;
}
function implicitBindings() {
  const out = [];
  for (const [hid, h] of K.handlers) if (h.target) out.push({ id: hid, target: String(h.target), gesture: h.gesture || "drag", effect: "custom", handler: hid, axis: h.axis, implicit: true });
  return out;
}
function findBinding(ids, gestures) {
  const all = [...K.interactions, ...implicitBindings()];
  for (const id of ids) for (const b of all) if (b.target === id && gestures.includes(b.gesture) && bindingUsable(b)) return b;
  // a custom handler bound for drag also receives span gestures (onSpan)
  if (gestures.includes("span")) for (const id of ids) for (const b of all) if (b.target === id && b.effect === "custom" && bindingUsable(b) && K.handlers.get(b.handler)?.cb.onSpan) return { ...b, gesture: "span" };
  return null;
}
function bindingUsable(b) {
  if (b.effect === "set-param") return !!K.specs[b.param];
  if (b.effect === "custom") return !!K.handlers.get(b.handler);
  return true;
}
function bindingReport() {
  const active = [], unresolved = [];
  for (const b of [...K.interactions, ...implicitBindings()]) {
    const why = !K.objects.has(b.target) ? `target "${b.target}" is not registered` : b.effect === "set-param" && !K.specs[b.param] ? `parameter "${b.param}" unknown` : b.effect === "custom" && !K.handlers.get(b.handler) ? `handler "${b.handler}" not defined with lab.interact` : null;
    (why ? unresolved : active).push({ id: b.id, target: b.target, gesture: b.gesture, effect: b.effect, param: b.param, implicit: b.implicit || undefined, ...(why ? { reason: why } : {}) });
  }
  return { active, unresolved };
}
function reconcileBindings() { emit("interaction", { key: "bindings", payload: { phase: "bindings", ...bindingReport() } }); }
function mouseCanGrab(pk) {
  if (!pk?.id) return false;
  if (K.mode === "dissect" || K.mouseGrab) return true;
  return !!findBinding(lineage(pk.id), ["drag"]);
}
function recordOrig(pid) {
  const e = K.objects.get(pid); if (!e?.meta.isPart || K.orig.has(pid)) return;
  const n = e.obj;
  const o = { position: n.position.clone(), quaternion: n.quaternion.clone(), scale: n.scale.clone(), visible: n.visible };
  // explode direction: from the assembly centre to this part's centre, expressed in the part's parent space
  const asm = K.objects.get(e.meta.parent)?.obj;
  if (asm && n.parent) {
    asm.updateWorldMatrix(true, true);
    const ab = new THREE.Box3().setFromObject(asm); const ac = ab.getCenter(new THREE.Vector3()); const ar = ab.getBoundingSphere(new THREE.Sphere()).radius;
    const pc = new THREE.Box3().setFromObject(n).getCenter(new THREE.Vector3());
    const dirW = pc.sub(ac); if (dirW.lengthSq() < 1e-12) dirW.set(0, 1, 0);
    dirW.normalize().multiplyScalar(ar * 0.55);
    const inv = new THREE.Matrix4().copy(n.parent.matrixWorld).invert();
    o.explodeDir = dirW.transformDirection ? dirW.clone().applyMatrix4(new THREE.Matrix4().extractRotation(inv)) : dirW;
    // account for parent scale so the visible offset is ~0.55 assembly radii per unit factor
    const ps = new THREE.Vector3(); n.parent.getWorldScale(ps);
    o.explodeDir.set(o.explodeDir.x / (ps.x || 1), o.explodeDir.y / (ps.y || 1), o.explodeDir.z / (ps.z || 1));
  }
  K.orig.set(pid, o);
}
function partsOf(aid) { return [...K.objects.values()].filter((e) => e.meta.isPart && e.meta.parent === aid); }
function applyExplode(aid, f) {
  f = Math.max(0, Math.min(3, Number(f) || 0));
  for (const e of partsOf(aid)) { recordOrig(e.id); layerOf(e.id); }
  if (f === 0) K.explode.delete(aid); else K.explode.set(aid, f);
  return f;
}
// ---- presentation layer: user moves/zooms/rotations survive whatever the generated loop writes.
// Removed (exactly) before lab.loop, re-applied after it; hit-testing between frames sees the displayed pose.
const layers = new Map(); // object id -> { dp: Vector3 (parent-local), s: number, q: Quaternion, applied?: {base, shown} }
const layerOf = (id) => { let L = layers.get(id); if (!L) { L = { dp: new THREE.Vector3(), s: 1, q: new THREE.Quaternion() }; layers.set(id, L); } return L; };
function layerOffset(id, L) {
  const e = K.objects.get(id); const off = L.dp.clone();
  if (e?.meta.isPart) { const f = K.explode.get(e.meta.parent) ?? 0; if (f) { recordOrig(id); const o = K.orig.get(id); if (o?.explodeDir) off.addScaledVector(o.explodeDir, f); } }
  return off;
}
function removeLayers() {
  for (const [id, L] of layers) {
    const n = K.objects.get(id)?.obj; const a = L.applied; L.applied = null;
    if (!n || !a) continue;
    // only undo what we did: if other code moved the object since, keep its write as the new base
    if (n.position.equals(a.shown.p)) n.position.copy(a.base.p);
    if (n.quaternion.equals(a.shown.q)) n.quaternion.copy(a.base.q);
    if (n.scale.equals(a.shown.s)) n.scale.copy(a.base.s);
  }
}
function applyLayers() {
  for (const [id, L] of layers) {
    const n = K.objects.get(id)?.obj; if (!n) { layers.delete(id); continue; }
    const off = layerOffset(id, L);
    if (off.lengthSq() === 0 && L.s === 1 && L.q.equals(_qI)) { L.applied = null; continue; }
    const base = { p: n.position.clone(), q: n.quaternion.clone(), s: n.scale.clone() };
    n.position.add(off); n.quaternion.premultiply(L.q); n.scale.multiplyScalar(L.s);
    L.applied = { base, shown: { p: n.position.clone(), q: n.quaternion.clone(), s: n.scale.clone() } };
  }
}
const _qI = new THREE.Quaternion();
// ---- organ-first composition: the organ model is always the large, central subject (generic, any anatomy asset).
// Generated code may shrink the organ or put big extra shapes around it; a scale/offset is layered on top of
// whatever the code writes (removed before lab.loop, re-applied after), exactly like the learner's own moves.
const fits = new Map(); // Object3D → { s, dp, applied }
function removeFits() {
  for (const [n, F] of fits) {
    const a = F.applied; F.applied = null; if (!a) continue;
    if (n.position.equals(a.shown.p)) n.position.copy(a.base.p);
    if (n.scale.equals(a.shown.s)) n.scale.copy(a.base.s);
  }
}
function applyFits() {
  for (const [n, F] of fits) {
    if (!n.parent) { fits.delete(n); continue; }
    const base = { p: n.position.clone(), s: n.scale.clone() };
    n.scale.multiplyScalar(F.s); n.position.add(F.dp);
    F.applied = { base, shown: { p: n.position.clone(), s: n.scale.clone() } };
  }
}
// An organ model may never vanish: generated code (or a cutaway/opacity parameter) can hide its meshes, fade them
// to 0 or shrink the root to nothing. Unless the LEARNER hid a part, every organ mesh stays visible with at least
// a ghost opacity, so the subject is always on screen. Cheap: the mesh list is rebuilt twice a second.
let organMeshes = [], organAnc = [], organScanAt = 0;
function organVisibilityFloor() {
  const T = K.three; if (!T) return;
  const now = performance.now();
  if (now - organScanAt > 500) {
    organScanAt = now; organMeshes = [];
    const overlay = new Set(); for (const g of K.flows) g.traverse((x) => overlay.add(x));
    T.scene.traverse((o) => { if (o.userData?.anatomy) o.traverse((m) => { if (m.isMesh && !overlay.has(m) && !m.isSprite) organMeshes.push(m); }); });
    // the learner's own hide choices win
    const hidden = new Set(); for (const id of K.hidden) { const n = K.objects.get(id)?.obj; if (n) n.traverse((x) => hidden.add(x)); }
    organMeshes = organMeshes.filter((m) => !hidden.has(m));
    const anc = new Set();
    for (const m of organMeshes) { let p = m.parent; while (p && !p.userData?.anatomy) { anc.add(p); p = p.parent; } if (p) anc.add(p); }
    organAnc = [...anc];
  }
  for (const p of organAnc) { if (!p.visible) p.visible = true; if (p.scale.lengthSq() < 1e-8) p.scale.setScalar(1); }
  for (const m of organMeshes) {
    if (!m.visible) m.visible = true;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mt of mats) if (mt && mt.opacity !== undefined && mt.opacity < 0.15) { mt.opacity = 0.15; mt.transparent = true; mt.needsUpdate = true; }
  }
}
function worldBox(o) { o.updateWorldMatrix(true, true); const b = new THREE.Box3().setFromObject(o); return b.isEmpty() || !Number.isFinite(b.min.x) ? null : b; }
function composeOrganScene() {
  const T = K.three; if (!T) return;
  removeFits(); fits.clear();
  let orgAnc = new Set();
  const top = (o) => { while (o.parent && o.parent !== T.scene && !orgAnc.has(o.parent)) o = o.parent; return o; };
  const regs = [...K.objects.values()].filter((e) => !e.meta.isPart && e.obj?.isObject3D && e.obj.visible !== false);
  const organs = regs.filter((e) => e.obj.userData?.anatomy).map((e) => e.obj);
  // an organ loaded but not registered still counts
  T.scene.traverse((o) => { if (o.userData?.anatomy && !organs.includes(o)) organs.push(o); });
  if (!organs.length) return;
  const organ = organs.map((o) => [o, worldBox(o)]).filter(([, b]) => b).sort((a, b) => b[1].getSize(new THREE.Vector3()).length() - a[1].getSize(new THREE.Vector3()).length())[0];
  if (!organ) return;
  const [O, ob] = organ;
  for (let p = O.parent; p; p = p.parent) orgAnc.add(p); // shapes are lifted only up to the organ's own container
  const size = Math.max(...ob.getSize(new THREE.Vector3()).toArray());
  const target = 3.5, s = size < 2.8 || size > 6 ? target / Math.max(size, 1e-3) : 1;
  // organ: scale about its own centre (it stays where the code put it; the camera frames it)
  const c = ob.getCenter(new THREE.Vector3()), wp = O.getWorldPosition(new THREE.Vector3());
  const newC = wp.clone().add(c.clone().sub(wp).multiplyScalar(s));
  const parentScale = O.parent ? O.parent.getWorldScale(new THREE.Vector3()).x || 1 : 1;
  if (s !== 1) fits.set(O, { s, dp: c.clone().sub(newC).divideScalar(parentScale) });
  const organSize = size * s, half = organSize / 2;
  const obig = new THREE.Box3().setFromCenterAndSize(c, ob.getSize(new THREE.Vector3()).multiplyScalar(s));
  // everything else big enough to compete with the organ (registered or not) becomes a small inset beside it
  const others = new Set();
  for (const e of regs) if (!organs.includes(e.obj)) others.add(top(e.obj));
  const stage = O.parent ?? T.scene;
  for (const ch of stage.children) if (ch.isMesh || ch.isGroup || ch.isPoints || ch.isLine) others.add(ch);
  let x = c.x + half + 0.6, k = 0;
  for (const A of others) {
    if (organs.includes(A) || fits.has(A) || K.flows.has(A) || A.isLight || A.isCamera || A.isGridHelper || A.isAxesHelper || !A.visible) continue;
    let hasOrgan = false; A.traverse((o) => { if (o.userData?.anatomy) hasOrgan = true; }); if (hasOrgan) continue;
    const b = worldBox(A); if (!b) continue;
    const sz = Math.max(...b.getSize(new THREE.Vector3()).toArray());
    if (sz > 30 || sz < 1e-3) continue; // floors / backdrops / tiny markers
    const covers = b.intersectsBox(obig) && sz > organSize * 0.25;
    if (sz < organSize * 0.45 && !covers) continue;
    const s2 = Math.min(1, (organSize * 0.32) / sz), w = sz * s2;
    const ap = A.getWorldPosition(new THREE.Vector3()), ac = b.getCenter(new THREE.Vector3());
    const nc = ap.clone().add(ac.clone().sub(ap).multiplyScalar(s2));
    const goal = new THREE.Vector3(x + w / 2, c.y + half * 0.55 - k * (w + 0.4), c.z);
    const ps = A.parent ? A.parent.getWorldScale(new THREE.Vector3()).x || 1 : 1;
    fits.set(A, { s: s2, dp: goal.sub(nc).divideScalar(ps) });
    k++; if (k > 2) { k = 0; x += w + 0.6; }
  }
  if (!fits.size) return;
  applyFits();
  emit("log", { payload: `organ-first layout: organ ×${s.toFixed(2)}, ${fits.size - (s !== 1 ? 1 : 0)} supporting shape(s) moved to the side` });
  if (!K.userMovedCamera) fitView({ force: true });
}
const isMoved = (id) => { const L = layers.get(id); return !!L && (L.dp.lengthSq() > 1e-12 || L.s !== 1 || !L.q.equals(_qI)); };
function clearLayer(id) { const L = layers.get(id); if (!L) return; L.dp.set(0, 0, 0); L.s = 1; L.q.identity(); }

// smooth explode toward a target (damped like Human Atlas app/scene.tsx, MIT © 2026 ashemag)
const explodeTarget = new Map();
function dampExplode(dt) {
  for (const [aid, tgt] of explodeTarget) {
    if (!K.objects.has(aid)) { explodeTarget.delete(aid); continue; }
    const cur = K.explode.get(aid) ?? 0;
    const next = Math.abs(tgt - cur) < 1e-3 ? tgt : THREE.MathUtils.damp(cur, tgt, 8, Math.max(dt, 1 / 120));
    applyExplode(aid, next);
    if (next === tgt) { explodeTarget.delete(aid); objectsChanged(); }
  }
}
function restorePart(pid) { clearLayer(pid); }
function reassemble(aid) {
  for (const e of aid ? partsOf(aid) : [...K.objects.values()].filter((x) => x.meta.isPart)) restorePart(e.id);
  if (aid) { K.explode.delete(aid); explodeTarget.delete(aid); } else { K.explode.clear(); explodeTarget.clear(); }
  K.undo = aid ? K.undo.filter((u) => K.objects.get(u.id)?.meta.parent !== aid) : [];
  if (aid) clearLayer(aid); else for (const id of layers.keys()) clearLayer(id); // model back in place, original size
}
function setHidden(id, hide) { const e = K.objects.get(id); if (!e?.obj?.isObject3D) return; if (hide) { if (e.obj.visible) { K.hidden.add(id); e.obj.visible = false; } } else { e.obj.visible = true; K.hidden.delete(id); } }
function partOp(a = {}) {
  const id = typeof a.id === "string" ? a.id : null;
  if (id && !K.objects.has(id)) throw new Error(`unknown or stale object id "${id}"`);
  switch (a.op) {
    case "isolate": {
      const e = K.objects.get(id); if (!e) throw new Error("isolate needs an object id");
      const keep = new Set(lineage(id));
      if (e.meta.isPart) { for (const p of partsOf(e.meta.parent)) setHidden(p.id, p.id !== id); }
      else for (const o of K.objects.values()) if (!o.meta.isPart && !keep.has(o.id) && !lineage(o.id).includes(id)) setHidden(o.id, true);
      setHidden(id, false); break;
    }
    case "show-all": for (const h of [...K.hidden]) setHidden(h, false); break;
    case "hide": setHidden(id, true); break;
    case "explode": { const aid = K.objects.get(id)?.meta.isPart ? K.objects.get(id).meta.parent : id; if (a.instant) applyExplode(aid, a.factor); else explodeTarget.set(aid, Math.max(0, Math.min(3, Number(a.factor) || 0))); break; }
    case "reassemble": reassemble(id ? (K.objects.get(id).meta.isPart ? K.objects.get(id).meta.parent : id) : null); break;
    case "undo": { const u = K.undo.pop(); if (u && K.objects.has(u.id)) { const L = layerOf(u.id); L.dp.fromArray(u.dp); L.s = u.s; L.q.fromArray(u.q); } break; }
    case "flow": {
      const e = K.objects.get(id); if (!e?.obj?.userData?.flows) throw new Error("this object has no flow paths");
      const cur = K.flowOverlay.get(id);
      if (a.on === false || (a.on === undefined && cur)) { cur?.forEach((h) => h.remove()); K.flowOverlay.delete(id); }
      else if (!cur) { const prev = current; current = K.modules.find((m) => m.id === e.owner) ?? current; K.flowOverlay.set(id, assetFlows(e.obj, { bpm: fin(a.bpm) ? a.bpm : 72 })); current = prev; }
      if (fin(a.bpm)) K.flowOverlay.get(id)?.forEach((h) => (h.bpm = a.bpm));
      break;
    }
    case "transform": {
      const e = K.objects.get(id); if (!e) throw new Error("transform needs an object id");
      const L = layerOf(id); K.undo.push({ id, dp: L.dp.toArray(), s: L.s, q: L.q.toArray() });
      if (fin(a.scale)) L.s = Math.min(6, Math.max(0.15, L.s * a.scale));
      if (fin(a.rotate)) { const pq = new THREE.Quaternion(); e.obj.parent?.getWorldQuaternion(pq); const ax = new THREE.Vector3(0, 1, 0).applyQuaternion(pq.clone().invert()); L.q.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, a.rotate)); }
      if (a.reset) clearLayer(id);
      break;
    }
    case "reset": reassemble(null); for (const h of [...K.hidden]) setHidden(h, false); K.undo = []; break;
    default: throw new Error("unknown part-op " + a.op);
  }
  objectsChanged();
  return { op: a.op, id, undo: K.undo.length, explode: Object.fromEntries(K.explode) };
}
function setPassthrough(on) {
  const T = K.three; if (!T || !!K.passthrough === !!on) return;
  K.passthrough = !!on;
  if (on) {
    K._pt = { bg: T.scene.background, fog: T.scene.fog, grid: T.grid.visible, catcher: T.catcher.visible };
    T.scene.background = null; T.scene.fog = null; T.renderer.setClearColor(0x000000, 0); T.grid.visible = false; T.catcher.visible = false;
    document.body.style.background = "transparent"; document.documentElement.style.background = "transparent";
    fitView({ force: true, margin: 1.05 }); // model large, right in front of you
  } else {
    const b = K._pt ?? {}; T.scene.background = new THREE.Color(PALETTES[K.theme].bg); T.scene.fog = b.fog ?? T.scene.fog; T.grid.visible = b.grid ?? true; T.catcher.visible = b.catcher ?? true;
    document.body.style.background = ""; document.documentElement.style.background = "";
  }
}
function setMode(a = {}) {
  if (typeof a.passthrough === "boolean") setPassthrough(a.passthrough);
  if (a.mode === "dissect" || a.unlockAssembly) K.lockAssembly = false;
  if (a.mode === "interact" || a.mode === "dissect") { if (a.mode !== K.mode) for (const pid of [...K.caps.keys()]) pointerUp(pid, "cancel", undefined, "mode changed"); K.mode = a.mode; }
  if (typeof a.mouseGrab === "boolean") K.mouseGrab = a.mouseGrab;
  if (typeof a.partPick === "boolean") K.partPick = a.partPick;
  objectsChanged();
  return { mode: K.mode, mouseGrab: K.mouseGrab, partPick: K.partPick, passthrough: !!K.passthrough };
}
// ---- captures
function camDir() { return K.three.camera.getWorldDirection(new THREE.Vector3()); }
function planeFor(axis, p0) {
  const d = camDir();
  const A = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  let n;
  if (axis === "xy") n = new THREE.Vector3(0, 0, 1); else if (axis === "xz") n = new THREE.Vector3(0, 1, 0); else if (axis === "yz") n = new THREE.Vector3(1, 0, 0);
  else if (A[axis]) { const ax = new THREE.Vector3(...A[axis]); n = d.clone().addScaledVector(ax, -d.dot(ax)); if (n.lengthSq() < 1e-6) n = new THREE.Vector3(0, 1, 0); n.normalize(); }
  else n = d.clone();
  return new THREE.Plane().setFromNormalAndCoplanarPoint(n, p0);
}
function rayPoint(ndc, plane) {
  const T = K.three; T.ray.setFromCamera(new THREE.Vector2(ndc[0], ndc[1]), T.camera);
  return T.ray.ray.intersectPlane(plane, new THREE.Vector3());
}
function constrain(cap, w) {
  const ax = cap.axis; if (!ax || ax === "view" || ax.length === 2) return w;
  const d = w.clone().sub(cap.startWorld); const keep = { x: ax === "x", y: ax === "y", z: ax === "z" };
  return cap.startWorld.clone().set(cap.startWorld.x + (keep.x ? d.x : 0), cap.startWorld.y + (keep.y ? d.y : 0), cap.startWorld.z + (keep.z ? d.z : 0));
}
function moduleRootOf(obj) { for (let o = obj; o; o = o.parent) if (K.modules.some((m) => m.root === o)) return o; return null; }
function toRootLocal(cap, w) { const r = moduleRootOf(cap.obj); return r ? r.worldToLocal(w.clone()) : w.clone(); }
function aspect() { const r = stage.getBoundingClientRect(); return r.width / Math.max(1, r.height); }
function spanOf(a, b) {
  if (a.ndc && b.ndc) return Math.hypot((a.ndc[0] - b.ndc[0]) * aspect(), a.ndc[1] - b.ndc[1]) / 2;
  if (a.desired && b.desired) return a.desired.distanceTo(b.desired);
  return 0;
}
function angleOf(a, b) { return a.ndc && b.ndc ? Math.atan2(b.ndc[1] - a.ndc[1], (b.ndc[0] - a.ndc[0]) * aspect()) : 0; }
const MIN_SPAN = 0.02;
function snapParam(spec, v) {
  if (!fin(v)) return K.params[spec.id];
  const st = spec.step || 0; let x = st > 0 ? spec.min + Math.round((v - spec.min) / st) * st : v;
  if (spec.kind === "integer" || spec.kind === "toggle") x = Math.round(x);
  return Number(Math.min(spec.max, Math.max(spec.min, x)).toPrecision(12));
}
const gp = new Map(); // param id -> {v, last, pending, extra}
function setParamGesture(id, v, final, extra = {}) {
  const s = K.specs[id]; if (!s) return;
  const g = gp.get(id) ?? { last: 0 }; gp.set(id, g);
  const now = performance.now();
  if (!final && K.params[id] === v) return;
  if (final || now - g.last >= 90) { g.last = now; g.pending = null; setParam(id, v, extra.origin || "gesture", undefined, { final: !!final, ...extra }); }
  else g.pending = { v, extra };
}
function flushGestureParams(now) { for (const [id, g] of gp) if (g.pending && now - g.last >= 90) { const p = g.pending; g.pending = null; g.last = now; setParam(id, p.v, p.extra.origin || "gesture", undefined, { final: false, ...p.extra }); } }
const VEL_WINDOW = 200; // ms of motion used for the throw / swing velocity
function trackVelocity(cap, now = performance.now()) {
  const h = (cap.hist ||= []);
  h.push([now, toRootLocal(cap, cap.desired ?? cap.startWorld)]);
  while (h.length > 2 && now - h[0][0] > VEL_WINDOW) h.shift();
}
function velocityOf(cap, now = performance.now()) {
  const h = (cap.hist ?? []).filter(([t]) => now - t <= VEL_WINDOW);
  if (h.length < 2) return [0, 0, 0];
  const [t0, p0] = h[0], [t1, p1] = h[h.length - 1];
  const dt = (t1 - t0) / 1000; if (dt < 0.02) return [0, 0, 0];
  const k = 1 / (dt * Math.max(0.05, K.speed)); // real seconds → simulation seconds
  return [round((p1.x - p0.x) * k), round((p1.y - p0.y) * k), round((p1.z - p0.z) * k)];
}
function capEvent(cap, extra = {}) {
  const w = cap.desired ?? cap.startWorld;
  const velocity = velocityOf(cap);
  return { id: cap.id, pointer: cap.pid, source: cap.source, point: arr3(toRootLocal(cap, w)), start: arr3(toRootLocal(cap, cap.startWorld)), delta: arr3(w.clone().sub(cap.startWorld)), velocity, speed: round(Math.hypot(...velocity)), ...extra };
}
function pointerDown(pid, ndc, o0 = {}) {
  let o = o0;
  const T = K.three; if (!T) return { ok: false, reason: "no 3D scene to grab" };
  if (K.caps.has(pid)) pointerUp(pid, "cancel", undefined, "re-grab");
  let pk = o.pick ?? (o.targetId ? null : pickObject(ndc, { autoRegister: true }));
  let id = o.targetId ?? pk?.id;
  // second pinch on empty space while one hand holds something → both hands work that object (zoom/rotate)
  const lone = [...K.caps.values()].filter((c) => !c.pair);
  if (!id && lone.length === 1 && o.source !== "card") { id = lone[0].id; pk = null; o = { ...o, joinCap: lone[0] }; }
  if (!id && ndc && o.source !== "card") return viewDown(pid, ndc, o.source || "hand");
  if (!id || !K.objects.has(id)) return { ok: false, reason: "nothing under the pointer" };
  const entry = K.objects.get(id);
  select(id, o.source === "card" ? "card" : o.source === "mouse" ? "scene" : "gesture");
  const lin = lineage(id);
  // second pointer on an object already held → two-hand span / twist
  let kind = "move", binding = null, obj = entry.obj, handler = null;
  if (o.joinCap) { obj = o.joinCap.obj; kind = o.joinCap.kind; }
  else if (K.mode === "dissect" && entry.meta.isPart) kind = "part";
  else if (K.mode === "dissect" && entry.obj?.userData?.partNodes?.length) kind = "assembly";
  else {
    if (entry.meta.isPart) { const root = K.objects.get(entry.meta.parent); if (root) obj = root.obj; } // normal mode: a part moves its whole organ
    binding = findBinding(lin, ["drag", "tap"]);
    if (binding?.effect === "custom") { kind = "custom"; handler = K.handlers.get(binding.handler); }
    else if (binding?.effect === "set-param") kind = "param-drag";
    else if (binding?.effect === "select" || binding?.gesture === "tap") kind = "select";
    else if (binding?.effect === "move") kind = "move";
  }
  // second pointer on an object already held (same moved object) → two-hand span / twist
  const mate = [...K.caps.values()].find((c) => (c.id === id || c.obj === obj) && !c.pair);
  const p0 = pk?.point ?? (o.worldPoint ? new THREE.Vector3(...o.worldPoint) : o.joinCap && ndc ? (rayPoint(ndc, o.joinCap.plane) ?? obj.getWorldPosition(new THREE.Vector3())) : obj.getWorldPosition(new THREE.Vector3()));
  const startWorld = obj.getWorldPosition(new THREE.Vector3());
  const axis = binding?.axis ?? (kind === "param-drag" ? "x" : "view");
  const layerId = obj.userData?.labId ?? id;
  const cap = { pid, id, entry, obj, kind, binding, handler, axis, layerId, source: o.source || "hand", owner: entry.owner, rootId: entry.meta.parent ?? id,
    plane: planeFor(axis === "x" || axis === "y" || axis === "z" ? axis : axis, p0), offset: startWorld.clone().sub(p0), startWorld, desired: startWorld.clone(), ndc, lastInput: performance.now(), t0: performance.now(), dirty: true,
    startValue: binding?.param ? K.params[binding.param] : undefined };
  if (kind === "part" || kind === "move" || kind === "assembly") { if (kind === "part") recordOrig(layerId); const L = layerOf(layerId); K.undo.push({ id: layerId, dp: L.dp.toArray(), s: L.s, q: L.q.toArray() }); if (K.undo.length > 50) K.undo.shift(); }
  if (kind === "custom") handler.cb.onGrab?.(capEvent(cap));
  K.caps.set(pid, cap);
  if (mate) formPair(mate, cap, lineage(mate.id).concat(lin));
  if (!K.ar?.on) T.controls.enabled = false; // camera locked while anything is held
  emit("interaction", { origin: cap.source === "card" ? "card" : "gesture", key: id, payload: { phase: "grab", pointer: pid, kind: cap.pair ? cap.pair.kind : kind, binding: (cap.pair?.binding ?? binding)?.id, param: (cap.pair?.binding ?? binding)?.param, name: entry.meta.name } });
  return { ok: true, target: id, name: entry.meta.name, kind: cap.pair ? cap.pair.kind : kind };
}
function viewDown(pid, ndc, source) {
  const T = K.three; if (K.ar?.on) return { ok: false, reason: "view is fixed in AR" };
  const mate = [...K.caps.values()].find((c) => c.kind === "view" && !c.pair);
  const off = T.camera.position.clone().sub(T.controls.target);
  const cap = { pid, id: null, kind: "view", source, ndc, startNdc: ndc, lastInput: performance.now(), t0: performance.now(), sph: new THREE.Spherical().setFromVector3(off), entry: { meta: { name: "view" } }, obj: null };
  K.caps.set(pid, cap);
  T.controls.enabled = false; K.userMovedCamera = true; K.camTween = null;
  if (mate) { const pr = { a: mate, b: cap, kind: "view-zoom", startSpan: Math.max(MIN_SPAN, spanOf(mate, cap)), startAngle: angleOf(mate, cap), sph: new THREE.Spherical().setFromVector3(off) }; mate.pair = cap.pair = pr; }
  emit("interaction", { origin: "gesture", key: null, payload: { phase: "grab", pointer: pid, kind: mate ? "view-zoom" : "view-rotate", name: mate ? "camera zoom" : "rotate view" } });
  return { ok: true, target: null, name: mate ? "Zoom view" : "Rotate view", kind: mate ? "view-zoom" : "view-rotate" };
}
function applyView(cap) {
  const T = K.three; const tgt = T.controls.target;
  if (cap.pair?.kind === "view-zoom") {
    const pr = cap.pair; const ratio = spanOf(pr.a, pr.b) / pr.startSpan; const dAng = angleOf(pr.a, pr.b) - pr.startAngle;
    const s = pr.sph.clone(); s.radius = Math.min(T.controls.maxDistance || 500, Math.max(0.3, pr.sph.radius / Math.max(0.1, ratio))); s.theta = pr.sph.theta - dAng;
    T.camera.position.copy(tgt).add(new THREE.Vector3().setFromSpherical(s)); T.camera.lookAt(tgt); return;
  }
  if (!cap.ndc || !cap.startNdc) return;
  const s = cap.sph.clone(); s.theta = cap.sph.theta - (cap.ndc[0] - cap.startNdc[0]) * Math.PI; s.phi = Math.min(Math.PI - 0.05, Math.max(0.05, cap.sph.phi + (cap.ndc[1] - cap.startNdc[1]) * Math.PI * 0.6));
  T.camera.position.copy(tgt).add(new THREE.Vector3().setFromSpherical(s)); T.camera.lookAt(tgt);
}
function formPair(a, b, lin) {
  const sb = findBinding(lin, ["span", "twist"]);
  let kind = "visual";
  if (sb?.effect === "set-param") kind = "param-span";
  else if (sb?.effect === "custom") kind = "custom-span";
  // otherwise: two-hand ZOOM (span) + ROTATE (twist) + MOVE (midpoint) of the held object or part — visual only
  const pair = { a, b, kind, binding: sb, gesture: sb?.gesture ?? "span", startSpan: Math.max(MIN_SPAN, spanOf(a, b)), startAngle: angleOf(a, b),
    aid: a.obj?.userData?.labId, startValue: sb?.param ? K.params[sb.param] : undefined, startExplode: K.explode.get(a.obj?.userData?.labId) ?? 0,
    startScale: a.obj.scale.clone(), startQuat: a.obj.quaternion.clone(), handler: sb?.effect === "custom" ? K.handlers.get(sb.handler) : null };
  if (kind === "visual") { const L = layerOf(a.layerId); pair.L = L; pair.s0 = L.s; pair.q0 = L.q.clone(); pair.dp0 = L.dp.clone(); pair.mid0 = midWorld(a, b); }
  a.pair = b.pair = pair;
}
function midWorld(a, b) {
  if (a.ndc && b.ndc) return rayPoint([(a.ndc[0] + b.ndc[0]) / 2, (a.ndc[1] + b.ndc[1]) / 2], a.plane);
  return a.desired && b.desired ? a.desired.clone().add(b.desired).multiplyScalar(0.5) : null;
}
function rebase(cap) {
  cap.startWorld = cap.obj.getWorldPosition(new THREE.Vector3());
  const p0 = cap.ndc ? rayPoint(cap.ndc, planeFor(cap.axis, cap.startWorld)) : null;
  cap.plane = planeFor(cap.axis, p0 ?? cap.startWorld);
  cap.offset = p0 ? cap.startWorld.clone().sub(p0) : new THREE.Vector3();
  cap.desired = cap.startWorld.clone();
  if (cap.binding?.param) cap.startValue = K.params[cap.binding.param];
}
function pointerMove(pid, ndc, worldPoint) {
  const cap = K.caps.get(pid); if (!cap) return;
  cap.lastInput = performance.now();
  if (cap.kind === "view") { if (ndc) cap.ndc = ndc; return; }
  if (worldPoint) { cap.ndc = null; const w = new THREE.Vector3(...worldPoint); if (!cap.cardInit) { cap.cardInit = true; cap.offset = cap.startWorld.clone().sub(w); } cap.desired = constrain(cap, w.add(cap.offset)); cap.dirty = true; return; }
  if (!ndc) return;
  cap.ndc = ndc;
  const p = rayPoint(ndc, cap.plane); if (!p) return;
  cap.desired = constrain(cap, p.add(cap.offset)); cap.dirty = true;
}
function parentLocal(obj, w) { return obj.parent ? obj.parent.worldToLocal(w.clone()) : w.clone(); }
function applyCaptures(after) {
  if (!K.caps.size) return;
  const now = performance.now();
  const pairsDone = new Set();
  for (const [pid, cap] of [...K.caps]) {
    if (cap.kind === "view") { if (!after && cap.source === "hand" && now - cap.lastInput > 1500) { pointerUp(pid, "cancel", undefined, "input timeout"); continue; } if (!after && (!cap.pair || cap.pair.a === cap)) applyView(cap); continue; }
    if (!K.objects.has(cap.id)) { pointerUp(pid, "cancel", undefined, "object removed"); continue; }
    if (!after && cap.source === "hand" && now - cap.lastInput > 1500) { pointerUp(pid, "cancel", undefined, "input timeout"); continue; }
    const pr = cap.pair;
    if (pr) {
      if (pairsDone.has(pr)) continue; pairsDone.add(pr);
      const ratio = spanOf(pr.a, pr.b) / pr.startSpan; const dAng = angleOf(pr.a, pr.b) - pr.startAngle;
      if (after) continue;
      if (pr.kind === "visual") {
        const L = pr.L; L.s = Math.min(6, Math.max(0.15, pr.s0 * ratio));
        // twist about the viewing axis, expressed in the object's parent space
        const pq = new THREE.Quaternion(); pr.a.obj.parent?.getWorldQuaternion(pq);
        const axis = camDir().negate().applyQuaternion(pq.clone().invert());
        L.q.copy(new THREE.Quaternion().setFromAxisAngle(axis, dAng)).multiply(pr.q0);
        const m = midWorld(pr.a, pr.b);
        if (m && pr.mid0) { const o = pr.a.obj; const d = parentLocal(o, m).sub(parentLocal(o, pr.mid0)); L.dp.copy(pr.dp0).add(d); }
        continue;
      }
      if (pr.kind === "explode") applyExplode(pr.aid, pr.startExplode + (ratio - 1) * 1.5);
      else if (pr.kind === "param-span") {
        const spec = K.specs[pr.binding.param]; if (!spec) continue;
        let v;
        if (pr.gesture === "twist") v = pr.startValue + (dAng / (2 * Math.PI)) * (spec.max - spec.min);
        else if (spec.min >= 0 && pr.startValue > 0) v = pr.startValue * ratio; // positive scale: value ∝ hand span
        else v = pr.startValue + (ratio - 1) * 0.5 * (spec.max - spec.min); // signed / zero-based: bounded additive
        pr.value = snapParam(spec, v);
        setParamGesture(spec.id, pr.value, false, { binding: pr.binding.id, pointer: `${pr.a.pid}+${pr.b.pid}`, gesture: pr.gesture });
      } else if (pr.kind === "custom-span") pr.handler?.cb.onSpan?.({ id: pr.a.id, ratio, angle: dAng, startSpan: pr.startSpan });
      continue;
    }
    if (cap.kind === "select") continue;
    if (cap.kind === "custom") { if (!after && cap.dirty) { cap.dirty = false; trackVelocity(cap, now); cap.handler.cb.onDrag?.(capEvent(cap)); } continue; }
    if (cap.kind === "param-drag") {
      if (after || !cap.dirty) continue; cap.dirty = false;
      const spec = K.specs[cap.binding.param]; if (!spec) continue;
      const d = cap.desired.clone().sub(cap.startWorld); const ax = cap.axis === "y" ? d.y : cap.axis === "z" ? d.z : d.x;
      const sens = fin(cap.binding.sensitivity) ? cap.binding.sensitivity : (spec.max - spec.min) / 4;
      cap.value = snapParam(spec, cap.startValue + ax * sens);
      setParamGesture(spec.id, cap.value, false, { binding: cap.binding.id, pointer: pid, gesture: "drag" });
      continue;
    }
    // move / part / assembly: presentation layer (survives generated animation)
    if (after || !cap.dirty) continue; cap.dirty = false;
    const L = layerOf(cap.layerId); const n = cap.obj;
    L.dp.copy(parentLocal(n, cap.desired).sub(n.position)); // n.position is the base pose here (layers removed)
  }
}
function pointerUp(pid, phase = "up", ndc, reason) {
  const cap = K.caps.get(pid); if (!cap) return { ok: false, reason: "no active grab" };
  if (ndc) pointerMove(pid, ndc);
  K.caps.delete(pid);
  if (cap.kind === "view") {
    const pr = cap.pair; if (pr) { const other = pr.a === cap ? pr.b : pr.a; other.pair = null; if (K.caps.has(other.pid)) { other.startNdc = other.ndc; other.sph = new THREE.Spherical().setFromVector3(K.three.camera.position.clone().sub(K.three.controls.target)); } }
    if (!K.caps.size && !K.ar?.on) K.three.controls.enabled = true;
    emit("interaction", { origin: "gesture", key: null, payload: { phase: phase === "up" ? "release" : "cancel", pointer: pid, kind: pr ? "view-zoom" : "view-rotate", visualOnly: true, name: "view" } });
    return { ok: true, target: null, kind: "view" };
  }
  const T = K.three;
  let value, param, kind = cap.kind;
  const pr = cap.pair;
  if (pr) {
    kind = pr.kind; param = pr.binding?.param;
    if (pr.kind === "param-span" && param && pr.value !== undefined) { value = pr.value; setParamGesture(param, value, true, { binding: pr.binding.id, gesture: pr.gesture, pointer: pid }); }
    if (pr.kind === "visual") objectsChanged();
    const other = pr.a === cap ? pr.b : pr.a; other.pair = null; if (K.caps.has(other.pid)) rebase(other); // remaining hand continues without a jump
  } else if (cap.kind === "param-drag") { param = cap.binding.param; value = cap.value ?? K.params[param]; setParamGesture(param, value, true, { binding: cap.binding.id, gesture: "drag", pointer: pid }); }
  else if (cap.kind === "custom") {
    trackVelocity(cap);
    const ev = capEvent(cap, { phase, reason });
    if (phase === "cancel") ev.velocity = [0, 0, 0], ev.speed = 0; // lost tracking never throws
    (phase === "cancel" && cap.handler.cb.onCancel ? cap.handler.cb.onCancel : cap.handler.cb.onRelease)?.(ev);
    cap.releaseVelocity = ev.velocity;
  }
  if (!K.caps.size && T && !K.ar?.on) T.controls.enabled = true;
  if (cap.kind === "part" || cap.kind === "move" || cap.kind === "assembly") objectsChanged();
  const pos = cap.obj?.getWorldPosition ? arr3(toRootLocal(cap, cap.obj.getWorldPosition(new THREE.Vector3()))) : undefined;
  const spec = param && K.specs[param];
  emit("interaction", { origin: cap.source === "card" ? "card" : "gesture", key: cap.id, value, unit: spec?.unit, range: spec ? [spec.min, spec.max] : undefined, measurements: measurementsSnapshot(),
    payload: { phase: phase === "up" ? "release" : "cancel", pointer: pid, kind, binding: (pr?.binding ?? cap.binding)?.id, param, velocity: cap.releaseVelocity, position: pos, visualOnly: kind === "visual" || kind === "move" || kind === "assembly" || kind === "part" || undefined, reason, name: cap.entry.meta.name, heldMs: Math.round(performance.now() - cap.t0) } });
  return { ok: true, target: cap.id, kind, value };
}
const PID_RE = /^[A-Za-z0-9_-]{1,12}$/;
function ptrOk(a) {
  if (!PID_RE.test(String(a.id ?? ""))) return "bad pointer id";
  if (a.revision != null && a.revision !== K.revision) return "stale revision";
  const seq = Number(a.seq); const last = K.ptrSeq.get(a.id) ?? -1;
  if (fin(seq)) { if (seq <= last) return "stale frame"; K.ptrSeq.set(a.id, seq); }
  if (a.x != null && !(fin(a.x) && fin(a.y) && a.x > -0.25 && a.x < 1.25 && a.y > -0.25 && a.y < 1.25)) return "coordinates out of range";
  return null;
}
const uvNdc = (a) => (a.x == null ? null : [2 * a.x - 1, 1 - 2 * a.y]);
function onPointerEdge(a = {}) {
  const bad = ptrOk(a);
  if (bad) { if (bad === "stale revision" && K.caps.has(a.id)) pointerUp(a.id, "cancel", undefined, bad); return { ok: false, reason: bad }; }
  if (a.phase === "down") {
    if (a.target != null && !K.objects.has(String(a.target))) return { ok: false, reason: "unknown target" };
    const wp = Array.isArray(a.world) && a.world.length === 3 && a.world.every(fin) ? a.world : a.source === "card" ? K.ar?.last?.[String(a.id).slice(4)] : undefined;
    if (a.source === "card" && !wp) return { ok: false, reason: "card not visible" };
    return pointerDown(a.id, uvNdc(a), { source: a.source === "card" ? "card" : a.source === "mouse" ? "mouse" : "hand", targetId: a.target != null ? String(a.target) : undefined, worldPoint: wp });
  }
  if (a.phase === "up" || a.phase === "cancel") { const r = pointerUp(a.id, a.phase, uvNdc(a), a.reason ? String(a.reason).slice(0, 60) : undefined); K.ptrSeq.delete(a.id); return r; }
  return { ok: false, reason: "bad phase" };
}
let hoverT = new Map();
function setHover(pid, id) {
  const T = K.three; const h = K.hover.get(pid);
  if ((h?.id ?? null) === (id ?? null)) return;
  if (h?.helper) { T.scene.remove(h.helper); h.helper.geometry.dispose(); }
  const o = id && K.objects.get(id)?.obj;
  let helper = null;
  if (o?.isObject3D && id !== K.selected) { helper = new THREE.BoxHelper(o, "#FFB454"); helper.material.transparent = true; helper.material.opacity = 0.55; T.scene.add(helper); }
  if (id) K.hover.set(pid, { id, helper }); else K.hover.delete(pid);
  emit("hover", { key: pid, payload: { id: id ?? null, name: id ? K.objects.get(id)?.meta.name : null } });
}
function onPointerFrame(a = {}) {
  if (!K.three || a.revision != null && a.revision !== K.revision) return;
  const live = new Set();
  for (const p of Array.isArray(a.pointers) ? a.pointers.slice(0, 4) : []) {
    if (ptrOk(p)) continue;
    live.add(p.id);
    const ndc = uvNdc(p);
    if (K.caps.has(p.id)) { pointerMove(p.id, ndc); continue; }
    const now = performance.now();
    if (now - (hoverT.get(p.id) ?? 0) < 60) continue;
    hoverT.set(p.id, now);
    setHover(p.id, pickObject(ndc)?.id ?? null);
  }
  for (const pid of [...K.hover.keys()]) if (!live.has(pid) && pid !== "mouse") setHover(pid, null);
}
// ---- printed-card AR: host tracks cards (MindAR) and sends camera-space poses; objects follow through the same capture path
function setAR(a = {}) {
  const T = K.three; if (!T) return { on: false, reason: "this experiment has no 3D scene" };
  if (a.on && !K.ar?.on) {
    K.ar = { on: true, unit: fin(a.unit) && a.unit > 0 ? a.unit : 1, origin: null, binds: {}, lost: {}, prev: { pos: T.camera.position.clone(), quat: T.camera.quaternion.clone(), target: T.controls.target.clone(), fov: T.camera.fov, near: T.camera.near, far: T.camera.far, bg: T.scene.background, fog: T.scene.fog, grid: T.grid.visible, catcher: T.catcher.visible, playing: K.playing } };
    T.scene.background = null; T.scene.fog = null; T.renderer.setClearColor(0x000000, 0); T.grid.visible = false; T.catcher.visible = false;
    document.body.style.background = "transparent"; document.documentElement.style.background = "transparent";
    T.controls.enabled = false; K.camTween = null;
  }
  if (K.ar?.on && a.on !== false) {
    if (fin(a.fov)) { T.camera.position.set(0, 0, 0); T.camera.quaternion.identity(); T.camera.fov = a.fov; T.camera.near = fin(a.near) ? a.near : 10; T.camera.far = fin(a.far) ? a.far : 100000; T.camera.updateProjectionMatrix(); }
    if (a.bind && typeof a.bind === "object") for (const k of ["0", "1"]) if (k in a.bind) { const v = a.bind[k]; if (v == null) delete K.ar.binds[k]; else if (K.objects.has(String(v))) K.ar.binds[k] = String(v); }
    if (a.recenter) K.ar.origin = null;
    return { on: true, binds: K.ar.binds };
  }
  if (a.on === false && K.ar?.on) {
    for (const pid of [...K.caps.keys()]) if (pid.startsWith("card")) pointerUp(pid, "cancel", undefined, "AR closed");
    const p = K.ar.prev;
    T.camera.position.copy(p.pos); T.camera.quaternion.copy(p.quat); T.controls.target.copy(p.target); T.camera.fov = p.fov; T.camera.near = p.near; T.camera.far = p.far; T.camera.updateProjectionMatrix();
    T.scene.background = new THREE.Color(PALETTES[K.theme].bg); T.scene.fog = p.fog; T.grid.visible = p.grid; T.catcher.visible = p.catcher; T.controls.enabled = true;
    document.body.style.background = ""; document.documentElement.style.background = "";
    for (const m of K.modules) if (m.root) { m.root.position.set(0, 0, 0); m.root.scale.setScalar(1); }
    if (p.playing && !K.playing) K.playing = true;
    K.ar = null;
  }
  return { on: false };
}
function onCardPoses(a = {}) {
  const ar = K.ar; if (!ar?.on || !K.three) return;
  const vis = [];
  for (const p of Array.isArray(a.poses) ? a.poses.slice(0, 2) : []) {
    const card = String(p?.card); if (card !== "0" && card !== "1") continue;
    const m = Array.isArray(p.m) && p.m.length === 16 && p.m.every(fin) ? p.m : null;
    const pid = "card" + card; const target = ar.binds[card];
    if (!m) { if (!ar.lost[card] && K.caps.has(pid)) { ar.lost[card] = true; ar.pausedBy = (ar.pausedBy ?? 0) + 1; if (K.playing) { K.playing = false; ar.autoPaused = true; } emit("interaction", { origin: "card", key: target, payload: { phase: "card-lost", pointer: pid } }); } continue; }
    const pos = new THREE.Vector3(m[12], m[13], m[14]);
    vis.push(pos);
    if (ar.lost[card]) { delete ar.lost[card]; if (!Object.keys(ar.lost).length && ar.autoPaused) { K.playing = true; ar.autoPaused = false; } emit("interaction", { origin: "card", key: target, payload: { phase: "card-found", pointer: pid } }); }
    ar.last = ar.last || {}; ar.last[card] = pos.toArray();
    if (K.caps.has(pid)) pointerMove(pid, null, pos.toArray());
  }
  if (!ar.origin && vis.length) { ar.origin = vis.reduce((s, v) => s.add(v), new THREE.Vector3()).multiplyScalar(1 / vis.length); }
  if (ar.origin) for (const mo of K.modules) if (mo.root) { mo.root.position.copy(ar.origin); mo.root.scale.setScalar(ar.unit); }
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
      case "emphasize": emphasize(a.id, a.on !== false); return ack(true);
      case "asset-data": onAssetData(a); return ack(true);
      case "pointer-move": return onPointerFrame(a); // latest-only, never acked (no promise per move)
      case "card-pose": return onCardPoses(a);
      case "pointer": return ack(true, onPointerEdge(a));
      case "set-mode": return ack(true, setMode(a));
      case "part-op": return ack(true, partOp(a));
      case "layout": return ack(true, layoutReport());
      case "list-objects": {
        const out = { objects: objectList(), bindings: bindingReport(), mode: K.mode, held: [...K.caps.values()].map((c) => ({ pointer: c.pid, id: c.id, kind: c.pair ? c.pair.kind : c.kind })) };
        // viewport position (0..1) of an object's bounding-box centre: lets keyboard UI / tests aim pointers at real parts
        if (a.project && K.three) out.projected = [].concat(a.project).slice(0, 40).map((id) => { const o = K.objects.get(id)?.obj; if (!o?.isObject3D) return null; const c = surfacePoint(o).project(K.three.camera); return { id, x: round((c.x + 1) / 2), y: round((1 - c.y) / 2) }; });
        if (a.matrices) out.matrices = Object.fromEntries([].concat(a.matrices).slice(0, 60).map((id) => { const o = K.objects.get(id)?.obj; if (!o?.isObject3D) return [id, null]; o.updateMatrix(); return [id, [...o.matrix.elements]]; }));
        return ack(true, out);
      }
      case "ar": return ack(true, setAR(a));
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
  const realDt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
  lastT = Math.max(lastT, now);
  const t0 = performance.now();
  const dt = K.playing ? realDt * K.speed : 0;
  if (K.playing) K.time += dt;
  removeLayers();
  removeFits();
  applyCaptures(false); // input → simulation state BEFORE lab.loop so animation cannot overwrite a grab
  for (const mod of K.modules) if (!mod.faulted) for (const fn of mod.loops) fn(dt, K.time, realDt);
  applyCaptures(true); // re-assert pure visual moves after the module's loop
  if (K.lockAssembly) for (const [pid, p0] of K.assembled) {
    // organs are presented whole and in the colour key until the learner chooses otherwise
    const n = K.objects.get(pid)?.obj; if (!n) continue;
    if (!n.position.equals(p0)) n.position.copy(p0);
    if (!n.visible && !K.hidden.has(pid)) n.visible = true;
    const L = K.assembledLook.get(pid);
    if (L?.material) {
      if (n.material !== L.material) n.material = L.material;
      const m = n.material;
      if (L.color !== undefined && m.color?.getHex() !== L.color) m.color.setHex(L.color);
      if (L.opacity !== undefined && m.opacity !== L.opacity) { m.opacity = L.opacity; m.transparent = L.transparent; m.needsUpdate = true; }
    }
  }
  flushGestureParams(now);
  if (explodeTarget.size) dampExplode(realDt);
  applyFits();
  applyLayers();
  organVisibilityFloor();
  for (const mod of K.modules) for (const p of mod.particles) p.tick(K.time);
  for (const g of K.flows) if (g.parent) { try { g.userData.tick(K.playing ? realDt * K.speed : 0); } catch (e) { K.flows.delete(g); emit("log", { payload: "flow overlay stopped: " + e.message }); } }
  const T = K.three;
  if (T) {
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
    for (const h of K.hover.values()) h.helper?.update();
    if (!K.ar?.on) T.controls.update();
    if (K.ar?.on || K.passthrough) T.renderer.render(T.scene, T.camera); else T.composer.render();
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
