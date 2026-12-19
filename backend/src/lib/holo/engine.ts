"use client";
// HoloLab host engine: webcam → MediaPipe Hand Landmarker (local, no network, no AI calls) →
// deterministic gesture state machine → high-level "holo" intents sent to the sandbox.
// Landmarks never leave the browser; React state is only touched on changes (≤ 4 Hz for stats).
import { create } from "zustand";
import { useLab } from "../store";
import { runtimeHost } from "../runtime/host";

export type HoloMode = "explore" | "dissect" | "separate" | "xray";
export type Gesture = "none" | "point" | "pinch" | "two-hand" | "open";
export interface HoloScene { scene3d: boolean; parts: number; named: number; clip: boolean; clipAxis: string; clipPos: number; clipFlip: boolean; labels: boolean; labelMode: "focus" | "all"; labelCount: number; xray: boolean; explode: number; isolated: string | null; undo: number; partNames: string[] }

interface HoloUI {
  open: boolean;
  camera: "off" | "loading" | "on" | "error";
  error: string | null;
  delegate: string;
  hands: number;
  gesture: Gesture;
  fps: number;
  mode: HoloMode;
  hover: string | null;
  scene: HoloScene | null;
  sensitivity: number;
  showVideo: boolean;
  note: string | null;
}
export const useHolo = create<HoloUI>(() => ({
  open: false, camera: "off", error: null, delegate: "", hands: 0, gesture: "none", fps: 0, mode: "explore", hover: null, scene: null, sensitivity: 1, showVideo: true, note: null,
}));
const U = () => useHolo.getState();

// ------------------------------------------------------------------ sandbox bridge
async function holo(op: string, args: Record<string, unknown> = {}): Promise<any> {
  const h = runtimeHost.get();
  if (!h) return { ok: false, reason: "no experiment loaded" };
  try { return await h.send("holo", { op, ...args }, 4000); } catch (e: any) { return { ok: false, reason: e?.message }; }
}
export async function holoCmd(op: string, args: Record<string, unknown> = {}) {
  const r = await holo(op, args);
  if (r && typeof r === "object" && "parts" in r) useHolo.setState({ scene: r as HoloScene });
  if (r?.reason && r.ok === false) flash(r.reason);
  if (!["hover", "drag", "zoom"].includes(op)) useLab.getState().log("command", `holo ${op}${args.mode ? " " + args.mode : ""}`, { args, result: r });
  return r;
}
let flashT: any;
export function flash(note: string) { useHolo.setState({ note }); clearTimeout(flashT); flashT = setTimeout(() => useHolo.setState({ note: null }), 2600); }

export async function setMode(mode: HoloMode) {
  useHolo.setState({ mode });
  await holoCmd("mode", { mode });
}

// ------------------------------------------------------------------ cursor shared with the overlay canvas (no React)
export interface Cursor { x: number; y: number; on: boolean; pinch: boolean; hand: "Left" | "Right"; gesture: Gesture }
export const cursors: Cursor[] = [];
export const landmarksRef: { hands: { x: number; y: number }[][] } = { hands: [] };

// ------------------------------------------------------------------ hand tracking
type Pt = { x: number; y: number; z: number };
let landmarker: any = null;
let video: HTMLVideoElement | null = null;
let stream: MediaStream | null = null;
let running = false;
let lastInfer = 0;
let frames = 0, fpsT = 0;
let vfcHandle = 0, rafHandle = 0;

export function getVideo() { return video; }

export async function startCamera() {
  if (U().camera === "on" || U().camera === "loading") return;
  useHolo.setState({ camera: "loading", error: null });
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser has no camera access (needs https or localhost).");
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }, audio: false });
    video = document.createElement("video");
    video.muted = true; video.playsInline = true; video.srcObject = stream;
    await video.play();
    if (!landmarker) await createLandmarker(preferCpu ? "CPU" : "GPU");
    running = true;
    startedAt = performance.now();
    useHolo.setState({ camera: "on" });
    useLab.getState().log("command", `HoloLab: hand tracking started (${U().delegate})`);
    schedule();
  } catch (e: any) {
    stopCamera();
    const msg = e?.name === "NotAllowedError" ? "Camera permission was blocked — allow it in the address bar, or use the mouse controls." : e?.name === "NotFoundError" ? "No camera found — the mouse controls still work." : e?.message ?? "Camera failed";
    useHolo.setState({ camera: "error", error: msg });
  }
}

let preferCpu = false, startedAt = 0, switching = false;
async function createLandmarker(delegate: "GPU" | "CPU") {
  const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
  const opts = (d: "GPU" | "CPU") => ({
    baseOptions: { modelAssetPath: "/mediapipe/hand_landmarker.task", delegate: d },
    runningMode: "VIDEO" as const, numHands: 2,
    minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.5,
  });
  try { landmarker = await HandLandmarker.createFromOptions(files, opts(delegate)); useHolo.setState({ delegate }); }
  catch { landmarker = await HandLandmarker.createFromOptions(files, opts("CPU")); useHolo.setState({ delegate: "CPU" }); }
}
/** Adaptive: if the GPU delegate is slow on this machine (e.g. software WebGL), switch to CPU once. */
async function maybeSwitchToCpu(fps: number) {
  if (switching || preferCpu || U().delegate !== "GPU" || performance.now() - startedAt < 4000 || fps >= 12) return;
  switching = true; preferCpu = true;
  try { landmarker?.close?.(); } catch {}
  landmarker = null;
  await createLandmarker("CPU");
  useLab.getState().log("command", `HoloLab: GPU hand tracking ran at ${fps} Hz — switched to CPU`);
  startedAt = performance.now();
  switching = false;
}

export function stopCamera() {
  running = false;
  if (video && vfcHandle && "cancelVideoFrameCallback" in video) (video as any).cancelVideoFrameCallback(vfcHandle);
  cancelAnimationFrame(rafHandle);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  if (video) { video.srcObject = null; video = null; }
  releaseAll();
  cursors.length = 0; landmarksRef.hands = [];
  if (U().camera !== "error") useHolo.setState({ camera: "off" });
  useHolo.setState({ hands: 0, gesture: "none", fps: 0 });
}

function schedule() {
  if (!running || !video) return;
  // process only NEW camera frames when the browser supports it
  if ("requestVideoFrameCallback" in video) vfcHandle = (video as any).requestVideoFrameCallback(tick);
  else rafHandle = requestAnimationFrame(tick);
}

function tick() {
  if (!running || !video) return;
  if (!landmarker) { schedule(); return; } // delegate switch in progress
  const now = performance.now();
  // throttle inference (~30 Hz) independently of rendering
  if (now - lastInfer >= 33 && video.readyState >= 2) {
    lastInfer = now;
    let res: any = null;
    try { res = landmarker.detectForVideo(video, now); } catch { /* transient (e.g. resize) */ }
    if (res) process(res, now);
    frames++;
    if (now - fpsT > 1000) { const fps = Math.round((frames * 1000) / (now - fpsT)); useHolo.setState({ fps }); frames = 0; fpsT = now; void maybeSwitchToCpu(fps); }
  }
  schedule();
}

// ------------------------------------------------------------------ gesture engine
const d2 = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, (a.y - b.y) * 0.75); // 4:3 aspect correction
interface HandState { sx: number; sy: number; pinch: boolean; pinchFrames: number; releaseFrames: number; seen: number; init: boolean }
const hs: Record<string, HandState> = {};
type Phase = "idle" | "grab" | "zoom";
let phase: Phase = "idle";
let owner: string | null = null;
let zoomD0 = 0;
let lastHover = 0, hoverX = 9, hoverY = 9;
let dwell = { t: 0, x: 0, y: 0, fired: false };
let lastSeen = 0;
let lastGesture: Gesture = "none";

const PINCH_ON = 0.32, PINCH_OFF = 0.46; // hysteresis, relative to palm size

function extended(l: Pt[], tip: number, pip: number) { return d2(l[tip], l[0]) > d2(l[pip], l[0]) * 1.12; }

function process(res: any, now: number) {
  const lms: Pt[][] = res.landmarks ?? [];
  const handed: string[] = (res.handedness ?? res.handednesses ?? []).map((h: any) => h?.[0]?.categoryName ?? "Right");
  landmarksRef.hands = lms.map((l) => l.map((p) => ({ x: 1 - p.x, y: p.y })));
  if (lms.length !== U().hands) useHolo.setState({ hands: lms.length });
  if (!lms.length) {
    // tracking loss: release safely after 300 ms, never keep moving
    if (now - lastSeen > 300) { releaseAll(); cursors.length = 0; setGesture("none"); }
    return;
  }
  lastSeen = now;
  const sens = U().sensitivity;
  const cur: Cursor[] = [];
  lms.forEach((l, i) => {
    // camera is mirrored for the user (selfie view); handedness label is flipped accordingly
    const key = handed[i] === "Left" ? "Right" : "Left";
    const palm = Math.max(1e-3, d2(l[0], l[9]));
    const pr = d2(l[4], l[8]) / palm;
    const s = (hs[key] ??= { sx: 0, sy: 0, pinch: false, pinchFrames: 0, releaseFrames: 0, seen: 0, init: false });
    // pinch with hysteresis + minimum activation (2 frames) + release debounce (2 frames)
    if (!s.pinch) { s.pinchFrames = pr < PINCH_ON ? s.pinchFrames + 1 : 0; if (s.pinchFrames >= 2) { s.pinch = true; s.releaseFrames = 0; } }
    else { s.releaseFrames = pr > PINCH_OFF ? s.releaseFrames + 1 : 0; if (s.releaseFrames >= 2) { s.pinch = false; s.pinchFrames = 0; } }
    const idx = extended(l, 8, 6), mid = extended(l, 12, 10), ring = extended(l, 16, 14), pinky = extended(l, 20, 18);
    const gesture: Gesture = s.pinch ? "pinch" : idx && !mid && !ring && !pinky ? "point" : idx && mid && ring && pinky ? "open" : "none";
    // interaction point: pinch midpoint while pinching, else index fingertip; map the central 80% of the camera to the full stage
    const px = s.pinch ? (l[4].x + l[8].x) / 2 : l[8].x, py = s.pinch ? (l[4].y + l[8].y) / 2 : l[8].y;
    const ux = Math.min(1, Math.max(0, (1 - px - 0.1) / 0.8)), uy = Math.min(1, Math.max(0, (py - 0.1) / 0.8));
    // adaptive exponential smoothing: steady when still, responsive when moving fast
    if (!s.init) { s.sx = ux; s.sy = uy; s.init = true; }
    const speed = Math.hypot(ux - s.sx, uy - s.sy);
    const a = Math.min(0.85, 0.3 + speed * 9);
    s.sx += (ux - s.sx) * a; s.sy += (uy - s.sy) * a;
    s.seen = now;
    cur.push({ x: s.sx, y: s.sy, on: true, pinch: s.pinch, hand: key as any, gesture });
  });
  cursors.length = 0; cursors.push(...cur);
  const ndc = (c: Cursor) => ({ x: c.x * 2 - 1, y: -(c.y * 2 - 1) });

  // ---- finite-state machine: one owner at a time, no conflicting gestures ----
  const pinching = cur.filter((c) => c.pinch);
  if (phase === "zoom") {
    if (pinching.length < 2) { phase = "idle"; void holo("zoom-end"); setGesture("none"); }
    else { const d = Math.hypot(pinching[0].x - pinching[1].x, pinching[0].y - pinching[1].y); void holo("zoom", { ratio: Math.pow(d / Math.max(0.02, zoomD0), sens) }); }
    return;
  }
  if (pinching.length >= 2 && phase === "idle") {
    phase = "zoom"; zoomD0 = Math.hypot(pinching[0].x - pinching[1].x, pinching[0].y - pinching[1].y);
    void holo("zoom-start"); setGesture("two-hand");
    return;
  }
  if (phase === "grab") {
    const c = cur.find((x) => x.hand === owner);
    if (!c || !c.pinch) { phase = "idle"; owner = null; void holo("release"); setGesture("none"); return; }
    const p = ndc(c); void holo("drag", { x: p.x, y: p.y, sens });
    return;
  }
  // idle: primary hand = the one pinching, else the first
  const c = pinching[0] ?? cur[0];
  const p = ndc(c);
  if (c.pinch) {
    phase = "grab"; owner = c.hand;
    void holo("grab", { x: p.x, y: p.y }).then((r) => { if (r?.kind === "part") flash("Grabbed a part — move your hand, open fingers to drop"); });
    setGesture("pinch"); dwell.t = 0;
    return;
  }
  setGesture(c.gesture);
  // pointing: hover highlight (≤ 12 Hz) and dwell-to-select (hold still ~0.9 s)
  if (c.gesture === "point" && U().mode !== "explore") {
    if (now - lastHover > 80 && Math.hypot(p.x - hoverX, p.y - hoverY) > 0.004) { lastHover = now; hoverX = p.x; hoverY = p.y; void holo("hover", { x: p.x, y: p.y }); }
  }
  if (c.gesture === "point") {
    if (!dwell.t || Math.hypot(p.x - dwell.x, p.y - dwell.y) > 0.05) dwell = { t: now, x: p.x, y: p.y, fired: false };
    else if (!dwell.fired && now - dwell.t > 900) { dwell.fired = true; void holoCmd("select", { x: p.x, y: p.y }).then((r) => r?.ok && flash(`Selected: ${r.name}`)); }
  } else dwell.t = 0;
}

function setGesture(g: Gesture) { if (g !== lastGesture) { lastGesture = g; useHolo.setState({ gesture: g }); } }

function releaseAll() {
  if (phase === "grab") void holo("release");
  if (phase === "zoom") void holo("zoom-end");
  phase = "idle"; owner = null;
  for (const k in hs) { hs[k].pinch = false; hs[k].pinchFrames = 0; }
}

export async function openHolo() {
  useHolo.setState({ open: true });
  await holoCmd("labels", { on: true, mode: "focus" }); // name of the pointed-at / selected part (no clutter)
}
export function closeHolo() {
  stopCamera();
  void holo("exit");
  useHolo.setState({ open: false, mode: "explore", hover: null });
}

/** Telemetry from the sandbox ("holo" events): hover names, moves, clipping. */
export function onHoloTelemetry(p: any) {
  if (!p) return;
  if (p.event === "hover") useHolo.setState({ hover: p.name ?? null });
  if (p.event === "moved" || p.event === "clip" || p.event === "restored") void holoCmd("state");
}
