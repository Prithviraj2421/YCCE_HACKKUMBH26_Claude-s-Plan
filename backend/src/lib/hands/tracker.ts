"use client";
// Host-only webcam hand tracking (MediaPipe HandLandmarker, VIDEO mode, 2 hands).
// Lazy-loaded after the learner enables Hands. Frames and landmarks stay in this module:
// only cursor coordinates + pinch edges leave it (see input.ts).
import { acquireCamera, releaseCamera } from "./camera";
import { GestureEngine } from "./gestures";
import { feed, cancelAll } from "./input";
import { useLab } from "../store";

const WASM = "/vendor/mediapipe/wasm";
const MODEL = "/vendor/mediapipe/hand_landmarker.task";
const TARGET_HZ = 20;

let landmarker: any = null;
let timer: any = null;
let running = false;
let engine = new GestureEngine();
let viewEl: HTMLElement | null = null;
let stats = { frames: 0, t0: 0, inferMs: 0 };

export function setViewElement(el: HTMLElement | null) { viewEl = el; }
export function tuneThresholds(close: number, open: number) { engine.opt.close = close; engine.opt.open = Math.max(open, close + 0.05); }

async function checkFiles() {
  const head = await fetch(MODEL, { method: "HEAD" }).catch(() => null);
  if (!head?.ok) throw new Error("Hand-tracking model is missing (public/vendor/mediapipe/hand_landmarker.task). Run: node scripts/fetch-mediapipe.mjs");
  const wasmHead = await fetch(`${WASM}/vision_wasm_module_internal.wasm`, { method: "HEAD" }).catch(() => null);
  if (!wasmHead?.ok) throw new Error("MediaPipe runtime files are missing. Run: node scripts/vendor.mjs (or npm run dev).");
}

/** Preferred: inference in a module worker with single-frame backpressure (HoloPinch pattern). */
function startWorker(): Promise<Worker> {
  return new Promise((resolve, reject) => {
    let w: Worker;
    try { w = new Worker(new URL("./hands.worker.ts", import.meta.url), { type: "module" }); } catch (e) { reject(e); return; }
    const t = setTimeout(() => { w.terminate(); reject(new Error("hand model init timed out")); }, 60000);
    w.onmessage = (ev) => {
      if (ev.data?.type === "ready") { clearTimeout(t); resolve(w); }
      else if (ev.data?.type === "init-error") { clearTimeout(t); w.terminate(); reject(new Error(ev.data.error)); }
    };
    w.onerror = (e) => { clearTimeout(t); w.terminate(); reject(new Error(e.message || "worker failed")); };
    w.postMessage({ type: "init" });
  });
}
/** Fallback: same detector on the main thread. */
async function loadLandmarker() {
  if (landmarker) return landmarker;
  const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
  const fileset = await FilesetResolver.forVisionTasks(WASM);
  const make = (delegate: "GPU" | "CPU") => HandLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: "VIDEO", numHands: 2, minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.5 });
  try { landmarker = await make("GPU"); } catch { landmarker = await make("CPU"); }
  return landmarker;
}
let worker: Worker | null = null;

export async function startHands() {
  const set = useLab.getState().set;
  if (running) return;
  running = true;
  set({ hands: { status: "starting", error: null, rate: 0, count: 0 } });
  try {
    await checkFiles();
    const video = await acquireCamera();
    if (!running) { releaseCamera(); return; }
    try { worker = await startWorker(); } catch (e) { console.warn("[hands] worker unavailable, using main thread:", (e as Error).message); worker = null; await loadLandmarker(); }
    if (!running) { worker?.terminate(); worker = null; releaseCamera(); return; }
    engine = new GestureEngine(engine.opt);
    stats = { frames: 0, t0: performance.now(), inferMs: 0 };
    let lastVideoTime = -1, lastTs = 0, busy = false;
    const handle = (hands: any[], ms: number) => {
      stats.inferMs = stats.inferMs * 0.9 + ms * 0.1;
      const r = viewEl?.getBoundingClientRect();
      const fit = { videoW: video.videoWidth, videoH: video.videoHeight, viewW: r?.width || 1, viewH: r?.height || 1, mirror: true };
      const out = engine.update(hands, performance.now(), fit);
      feed(out.pointers, out.edges);
      stats.frames++;
      const now = performance.now();
      if (now - stats.t0 > 1000) { useLab.getState().set({ hands: { status: "on", error: null, rate: Math.round((stats.frames * 1000) / (now - stats.t0)), count: hands.length, inferMs: Math.round(stats.inferMs) } }); stats.frames = 0; stats.t0 = now; }
    };
    if (worker) worker.onmessage = (ev) => {
      if (ev.data?.type === "result") { busy = false; if (running) handle(ev.data.hands, ev.data.ms); }
      else if (ev.data?.type === "detect-error") busy = false;
    };
    timer = setInterval(() => {
      if (!running || busy || document.visibilityState !== "visible") return;
      if (video.readyState < 2 || video.currentTime === lastVideoTime) return; // stale frame: skip
      lastVideoTime = video.currentTime;
      busy = true; // single outstanding inference
      const ts = Math.max(lastTs + 1, Math.round(performance.now())); lastTs = ts; // monotonic timestamps
      if (worker) {
        createImageBitmap(video).then((bitmap) => { if (worker && running) worker.postMessage({ type: "detect", bitmap, timestamp: ts }, [bitmap]); else { bitmap.close(); busy = false; } }).catch(() => { busy = false; });
        return;
      }
      const t0 = performance.now();
      let res: any;
      try { res = landmarker.detectForVideo(video, ts); } catch { busy = false; return; }
      busy = false;
      handle((res?.landmarks ?? []).map((lm: any, i: number) => ({ landmarks: lm, handedness: res?.handedness?.[i]?.[0]?.categoryName })), performance.now() - t0);
    }, 1000 / TARGET_HZ);
    set({ hands: { status: "on", error: null, rate: 0, count: 0 } });
  } catch (e) {
    running = false;
    clearInterval(timer); timer = null;
    worker?.terminate(); worker = null;
    releaseCamera();
    set({ hands: { status: "error", error: (e as Error).message, rate: 0, count: 0 } });
  }
}

export function stopHands(reason = "hands off") {
  const wasRunning = running;
  running = false;
  clearInterval(timer); timer = null;
  if (worker) { worker.postMessage({ type: "dispose" }); worker.terminate(); worker = null; }
  feed([], engine.reset());
  cancelAll(reason);
  if (wasRunning) releaseCamera();
  useLab.getState().set({ hands: { status: "off", error: null, rate: 0, count: 0 } });
}
export function handsRunning() { return running; }
