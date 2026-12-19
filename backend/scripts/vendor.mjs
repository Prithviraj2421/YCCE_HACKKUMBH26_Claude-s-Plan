// Builds the self-contained sandbox runtime bundle (kernel + three.js + addons + math.js).
// The bundle is INLINED into the iframe srcdoc: the sandbox loads nothing from the network
// (browsers block opaque-origin frames from fetching local resources anyway).
import { build } from "esbuild";
import { cpSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
mkdirSync(join(root, "public", "runtime"), { recursive: true });
await build({
  entryPoints: [join(root, "runtime-src", "entry.js")],
  bundle: true,
  format: "iife",
  minify: true,
  target: "es2020",
  legalComments: "eof",
  outfile: join(root, "public", "runtime", "bundle.js"),
  logLevel: "warning",
});
cpSync(join(root, "node_modules", "mathlive", "fonts"), join(root, "public", "mathlive", "fonts"), { recursive: true });

// Emit the specimen list (names + descriptions only) for the server-side prompt catalog.
const cacheDir = join(root, "node_modules", ".cache", "neurolab");
mkdirSync(cacheDir, { recursive: true });
const tmp = join(cacheDir, "specimens.mjs");
await build({ entryPoints: [join(root, "runtime-src", "specimens.js")], bundle: true, format: "esm", platform: "node", outfile: tmp, logLevel: "warning" });
const { SPECIMENS } = await import(pathToFileURL(tmp).href + "?t=" + Date.now());
writeFileSync(join(root, "public", "runtime", "specimens.json"), JSON.stringify(Object.entries(SPECIMENS).map(([id, [, description]]) => ({ id, description })), null, 1));
const kb = Math.round(statSync(join(root, "public", "runtime", "bundle.js")).size / 1024);
console.log(`runtime bundle built (${kb} KB) + mathlive fonts copied`);

// HoloLab: MediaPipe hand tracking served locally (works offline at the venue; not committed to git)
{
  const { existsSync } = await import("node:fs");
  const mp = join(root, "public", "mediapipe");
  mkdirSync(join(mp, "wasm"), { recursive: true });
  try { cpSync(join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm"), join(mp, "wasm"), { recursive: true }); } catch { console.warn("mediapipe wasm not found — run npm install"); }
  const model = join(mp, "hand_landmarker.task");
  if (!existsSync(model)) {
    try {
      const r = await fetch("https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task");
      if (r.ok) { writeFileSync(model, Buffer.from(await r.arrayBuffer())); console.log("hand_landmarker.task downloaded"); }
    } catch { console.warn("could not download hand_landmarker.task (offline?) — HoloLab camera mode needs it"); }
  }
}
