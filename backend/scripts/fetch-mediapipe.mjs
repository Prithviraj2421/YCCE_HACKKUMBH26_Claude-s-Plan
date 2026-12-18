// Downloads the pinned MediaPipe Hand Landmarker model (Apache-2.0) for host-only hand tracking.
// Run once: node scripts/fetch-mediapipe.mjs   (WASM runtime files are copied by scripts/vendor.mjs)
import { mkdirSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const dir = join(process.cwd(), "public", "vendor", "mediapipe");
const out = join(dir, "hand_landmarker.task");
mkdirSync(dir, { recursive: true });
if (existsSync(out) && statSync(out).size > 1_000_000 && !process.argv.includes("--force")) { console.log("hand_landmarker.task already present", statSync(out).size, "bytes"); process.exit(0); }
const r = await fetch(URL);
if (!r.ok) { console.error(`download failed: HTTP ${r.status} ${URL}`); process.exit(1); }
const buf = Buffer.from(await r.arrayBuffer());
if (buf.length < 1_000_000) { console.error("unexpected model size", buf.length); process.exit(1); }
writeFileSync(out, buf);
console.log(`saved ${out} (${buf.length} bytes, sha256 ${createHash("sha256").update(buf).digest("hex").slice(0, 16)}…)`);
