// Unit tests for the pure gesture engine (synthetic landmark traces).  Run: node tests/gestures.test.mjs
import { build } from "esbuild";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const out = join(process.cwd(), "node_modules", ".cache", "neurolab", "gestures.test.bundle.mjs");
await build({ entryPoints: [join(process.cwd(), "src", "lib", "hands", "gestures.ts")], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error" });
const { GestureEngine, pinchRatio, videoToView } = await import(pathToFileURL(out).href + "?t=" + Date.now());

/** Synthetic hand: wrist at (wx,wy), palm width 0.1, thumb–index gap = ratio × palm. */
function hand(wx, wy, ratio, handedness = "Right") {
  const lm = Array.from({ length: 21 }, () => ({ x: wx, y: wy, z: 0 }));
  lm[5] = { x: wx - 0.05, y: wy - 0.08, z: 0 }; lm[17] = { x: wx + 0.05, y: wy - 0.08, z: 0 };
  lm[8] = { x: wx, y: wy - 0.15, z: 0 }; lm[4] = { x: wx + ratio * 0.1, y: wy - 0.15, z: 0 };
  return { landmarks: lm, handedness };
}
const fit = { videoW: 640, videoH: 480, viewW: 640, viewH: 480, mirror: true };
const run = (eng, frames) => frames.map(([hands, t]) => eng.update(hands, t, fit));
const edgesOf = (res) => res.flatMap((r) => r.edges);

assert.ok(Math.abs(pinchRatio(hand(0.5, 0.5, 0.2).landmarks) - 0.2) < 1e-9); console.log("✓ pinch ratio = thumb–index / palm width");
{ const lm = hand(0.5, 0.5, 0.2).landmarks; lm[17] = { ...lm[5] }; assert.ok(Number.isNaN(pinchRatio(lm))); console.log("✓ zero palm width guarded"); }
{ const p = videoToView(0.25, 0.5, fit); assert.ok(Math.abs(p.u - 0.75) < 1e-9 && p.inView); console.log("✓ mirror X once"); }
{ const p = videoToView(0.5, 0.5, { videoW: 640, videoH: 480, viewW: 1280, viewH: 480, mirror: false }); assert.ok(Math.abs(p.u - 0.5) < 1e-9 && Math.abs(p.v - 0.5) < 1e-9); const q = videoToView(0.5, 0.05, { videoW: 640, videoH: 480, viewW: 1280, viewH: 480, mirror: false }); assert.ok(!q.inView); console.log("✓ object-fit cover crop maps and rejects out-of-view points"); }

// one pinch → exactly one down, one release → one up (hysteresis + 2 stable frames)
{ const e = new GestureEngine(); const tr = []; let t = 0;
  for (const r of [0.6, 0.6, 0.2, 0.2, 0.2, 0.3, 0.35, 0.2, 0.2, 0.5, 0.5, 0.5]) tr.push([[hand(0.5, 0.5, r)], (t += 50)]);
  const ed = edgesOf(run(e, tr)); assert.deepEqual(ed.map((x) => x.phase), ["down", "up"]); console.log("✓ one pinch = one down + one up (0.3/0.35 inside hysteresis band ignored)"); }
// jitter around the threshold: single-frame spikes do not toggle
{ const e = new GestureEngine(); const tr = []; let t = 0;
  for (const r of [0.6, 0.2, 0.6, 0.2, 0.6, 0.6]) tr.push([[hand(0.5, 0.5, r)], (t += 50)]);
  assert.equal(edgesOf(run(e, tr)).length, 0); console.log("✓ jitter does not create grabs"); }
// two hands, left/right independent, array order swapped every frame → stable ids
{ const e = new GestureEngine(); const ids = new Set(); let t = 0;
  for (let i = 0; i < 8; i++) { const L = hand(0.3, 0.5, i >= 2 ? 0.2 : 0.6, "Left"), R = hand(0.7, 0.5, 0.6, "Right"); const r = e.update(i % 2 ? [L, R] : [R, L], (t += 50), fit); r.edges.forEach((x) => ids.add(x.id + x.phase)); }
  assert.equal(ids.size, 1); console.log("✓ detection order swaps do not swap hand identity; only the pinching hand grabs"); }
// tracking loss while pinched → cancel
{ const e = new GestureEngine(); let t = 0;
  run(e, [[[hand(0.5, 0.5, 0.2)], (t += 50)], [[hand(0.5, 0.5, 0.2)], (t += 50)], [[hand(0.5, 0.5, 0.2)], (t += 50)]]);
  const r = e.update([], (t += 400), fit); assert.deepEqual(r.edges.map((x) => [x.phase, x.reason]), [["cancel", "tracking lost"]]); console.log("✓ tracking loss cancels the grab"); }
// crossing hands → cancel held grabs
{ const e = new GestureEngine(); let t = 0;
  for (let i = 0; i < 3; i++) e.update([hand(0.3, 0.5, 0.2, "Left"), hand(0.7, 0.5, 0.6, "Right")], (t += 50), fit);
  let ed = []; for (let i = 0; i < 6; i++) { const d = 0.4 * (1 - (i + 1) / 6); ed = ed.concat(e.update([hand(0.5 - d / 2, 0.5, 0.2, "Left"), hand(0.5 + d / 2, 0.5, 0.6, "Right")], (t += 50), fit).edges); }
  assert.ok(ed.some((x) => x.phase === "cancel" && x.reason === "hands crossed")); console.log("✓ ambiguous crossing cancels safely"); }
// pinch outside the viewport is not a grab
{ const e = new GestureEngine(); let t = 0; const crop = { videoW: 640, videoH: 480, viewW: 1280, viewH: 480, mirror: true };
  const ed = [0, 1, 2].flatMap(() => e.update([hand(0.5, 0.95, 0.2)], (t += 50), crop).edges); assert.equal(ed.filter((x) => x.phase === "down").length, 0); console.log("✓ out-of-view pinch ignored"); }
console.log("all gesture tests passed");
