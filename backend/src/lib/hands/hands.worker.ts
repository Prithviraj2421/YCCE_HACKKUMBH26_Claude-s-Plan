/**
 * MediaPipe HandLandmarker in a module Web Worker (inference off the render thread).
 * Adapted from HoloPinch src/hands.worker.ts (MIT, © 2026 Liz, github.com/lizliz404/holopinch):
 * self-hosted files only (no CDN fallback), GPU→CPU delegate fallback, ImageBitmap in, plain landmarks out.
 * Module workers must use FilesetResolver.forVisionTasks(path, true) → vision_wasm_module_internal.*
 */
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

let landmarker: HandLandmarker | null = null;
const base = (self as any).location?.origin ?? "";
const WASM = base + "/vendor/mediapipe/wasm";
const MODEL = base + "/vendor/mediapipe/hand_landmarker.task";

async function init() {
  const errors: string[] = [];
  for (const delegate of ["GPU", "CPU"] as const) {
    try {
      const vision = await FilesetResolver.forVisionTasks(WASM, true);
      landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: "VIDEO", numHands: 2,
        minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.5,
      });
      (self as any).postMessage({ type: "ready", delegate });
      return;
    } catch (e) { errors.push(`${delegate}: ${(e as Error).message}`); }
  }
  (self as any).postMessage({ type: "init-error", error: errors.join(" | ") });
}

function detect(bitmap: ImageBitmap, timestamp: number) {
  if (!landmarker) { bitmap.close(); (self as any).postMessage({ type: "detect-error", error: "not ready" }); return; }
  try {
    const t0 = performance.now();
    const r = landmarker.detectForVideo(bitmap, timestamp);
    const hands = (r.landmarks ?? []).map((lm, i) => ({ landmarks: lm.map((p) => ({ x: p.x, y: p.y, z: p.z })), handedness: r.handedness?.[i]?.[0]?.categoryName ?? "" }));
    (self as any).postMessage({ type: "result", hands, w: bitmap.width, h: bitmap.height, ms: performance.now() - t0 });
  } catch (e) {
    (self as any).postMessage({ type: "detect-error", error: (e as Error).message });
  } finally { bitmap.close(); }
}

self.onmessage = (ev: MessageEvent) => {
  const d = ev.data;
  if (d?.type === "init") void init();
  else if (d?.type === "detect") detect(d.bitmap, d.timestamp);
  else if (d?.type === "dispose") { landmarker?.close(); landmarker = null; }
};
