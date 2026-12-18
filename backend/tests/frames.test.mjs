// Unit tests for the generation-frame parser / module normalizer.  Run: node tests/frames.test.mjs
import { build } from "esbuild";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const out = join(process.cwd(), "node_modules", ".cache", "neurolab", "frames.test.bundle.mjs");
await build({ entryPoints: [join(process.cwd(), "src", "lib", "frames.ts")], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error" });
const { normalizeModuleCode: N, parseFrames, bracesBalanced } = await import(pathToFileURL(out).href + "?t=" + Date.now());

const body = "const { scene } = lab.scene3d({ camera: [0, 2, 5] });\nconst s = `x ${'}'} y`; // brace in string }\nlab.loop((dt) => { s; });";
const cases = [
  ["async function wrapper (from screenshot)", `async function(lab, THREE, math, app) {\n${body}\n}`, body],
  ["named async function", `async function main(lab, THREE, math, app) {\n${body}\n};`, body],
  ["arrow", `async (lab, THREE, math, app) => {\n${body}\n}`, body],
  ["IIFE", `(async function(lab, THREE, math, app) {\n${body}\n})(lab, THREE, math, app);`, body],
  ["export default", `export default async function (lab, THREE, math, app) {\n${body}\n}`, body],
  ["const arrow", `const run = async (lab) => {\n${body}\n};`, body],
  ["leading comment + wrapper", `// Cardiac model\nasync function(lab, THREE, math, app) {\n${body}\n}`, body],
];
for (const [name, input, expected] of cases) { assert.equal(N(input), expected, name); console.log("✓", name); }
// must NOT unwrap
const helper = `function damp(x) { return x * 0.9; }\nconst { scene } = lab.scene3d();\nlab.loop(() => damp(1));`;
assert.equal(N(helper), helper); console.log("✓ helper function followed by code is untouched");
assert.equal(N(body), body); console.log("✓ plain body untouched");
const twoFns = `async function(lab) {\na();\n}\nfunction b() {}`;
assert.equal(N(twoFns), twoFns); console.log("✓ wrapper followed by more code is untouched");
// frames
const f = parseFrames(`@@MODEL m\n@@META\n{"title":"x"}\n@@CODE\nasync function(lab, THREE, math, app) {\n${body}\n}\n@@END`);
assert.equal(f.code, body); assert.equal(f.codeComplete, true); assert.equal(f.balanced, true); console.log("✓ parseFrames unwraps + flags");
assert.equal(bracesBalanced("lab.loop(() => { a({b: 1}"), false); console.log("✓ unbalanced detected");
console.log("all frame tests passed");
