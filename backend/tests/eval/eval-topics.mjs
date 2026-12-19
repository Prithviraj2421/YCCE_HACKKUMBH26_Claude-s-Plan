// Real end-to-end evaluation on unseen STEM topics (uses the live dev server + real model calls).
// usage: node tests/eval/eval-topics.mjs [baseUrl]   → writes tests/eval/results-<timestamp>.json
// Every number is measured from the running app state; nothing is estimated.
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("@playwright/test");

const BASE = process.argv[2] || "http://localhost:3001";
const TOPICS = [
  ["Physics", "Doppler effect: an ambulance siren moving past a listener, with source speed and siren frequency controls"],
  ["Earth science", "Why Earth has seasons: axial tilt and sunlight angle over a year"],
  ["Chemistry", "Titration curve of a strong acid with a strong base, with concentration controls"],
  ["Chemistry", "Le Chatelier's principle for the ammonia equilibrium N2 + 3H2 ⇌ 2NH3 with temperature and pressure"],
  ["Biology", "How enzyme reaction rate depends on temperature and substrate concentration"],
  ["Biology", "How a kidney nephron filters blood"],
  ["Mathematics", "Fourier series approximating a square wave as more terms are added"],
  ["Mathematics", "Bayes' theorem with an email spam filter example"],
  ["Computer science", "Binary search tree insertion and in-order traversal"],
  ["Engineering", "Four-stroke petrol engine cycle with piston, valves and crankshaft"],
];
const GEN_TIMEOUT = 200_000, OBSERVE_MS = 15_000;

const b = await chromium.launch({ args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const ONLY = process.env.EVAL_ONLY ? process.env.EVAL_ONLY.split(",").map(Number) : null; // 1-based topic numbers
for (const [i, [area, prompt]] of TOPICS.entries()) {
  if (ONLY && !ONLY.includes(i + 1)) continue;
  // fresh browser profile per topic: no saved state can leak from the previous experiment
  const ctx = await b.newContext({ viewport: { width: 1400, height: 850 } });
  const page = await ctx.newPage();
  // only the generation pipeline is evaluated: voice, professor, translation, quiz and situations are not called
  await page.route(/\/api\/(tts|professor|translate|quiz|suggest|scientist)/, (r) => r.abort());
  const r = { area, prompt, codeGenCalls: 0 };
  page.on("request", (q) => { if (/\/api\/(generate|repair|mutate)$/.test(new URL(q.url()).pathname)) r.codeGenCalls++; });
  const t0 = Date.now();
  try {
    await page.goto(BASE, { waitUntil: "load", timeout: 90000 });
    await page.waitForFunction(() => !!window.__NEUROLAB_DEV__, null, { timeout: 90000 });
    await page.evaluate(() => window.__NEUROLAB_DEV__.store.getState().set({ voiceOn: false }));
    await page.evaluate((p) => { void window.__NEUROLAB_DEV__.orch.generate(p, { mode: "text" }); }, prompt);
    // wait for a terminal state
    let st;
    for (;;) {
      await page.waitForTimeout(1000);
      st = await page.evaluate(() => window.__NEUROLAB_DEV__.store.getState().status);
      if (st === "ready" || st === "error" || Date.now() - t0 > GEN_TIMEOUT) break;
    }
    r.reachedReady = st === "ready";
    r.wallToReadyS = +((Date.now() - t0) / 1000).toFixed(1);
    // observe the running app for runtime faults / self-repair
    if (r.reachedReady) await page.waitForTimeout(OBSERVE_MS);
    const s = await page.evaluate(() => {
      const g = window.__NEUROLAB_DEV__.store.getState();
      const t = g.timings, d = (x) => (x && t.submit ? +((x - t.submit) / 1000).toFixed(2) : null);
      const proofs = Object.values(g.proofs);
      return {
        status: g.status, model: g.app?.model ?? null, render: g.app?.meta?.render ?? null, title: g.app?.meta?.title ?? null,
        firstTokenS: d(t.firstToken), ttiS: d(t.interactive),
        repairsAttempted: g.repairs.attempted, repairsSucceeded: g.repairs.succeeded,
        runtimeErrors: g.events.filter((e) => e.kind === "error").length,
        params: g.specs.length, measurements: Object.keys(g.mspecs).length, equations: g.app?.meta?.equations?.length ?? 0,
        proofsTotal: proofs.length, proofsPass: proofs.filter((p) => p.ok === true).length, proofsFail: proofs.filter((p) => p.ok === false).length,
        fps: g.runtime.fps,
        nonFinite: Object.values(g.measurements).filter((v) => typeof v === "number" && !Number.isFinite(v)).length,
      };
    });
    Object.assign(r, s);
    r.success = r.reachedReady && s.status === "ready";
    // parameter responsiveness: change each parameter and check that at least one measurement moves
    if (r.success && s.params) {
      const pr = await page.evaluate(async () => {
        const D = window.__NEUROLAB_DEV__, h = D.host(), g = D.store.getState();
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const sample = async () => (await h.send("sample", undefined, 4000)).measurements ?? {};
        let responsive = 0;
        const per = [];
        for (const p of g.specs) {
          const before = await sample();
          await sleep(1200);
          const drift = await sample(); // natural change over the same interval, without touching anything
          const cur = D.store.getState().params[p.id] ?? p.default;
          const target = p.kind === "toggle" ? (cur ? 0 : 1) : Math.abs(cur - p.max) > Math.abs(cur - p.min) ? p.max : p.min;
          await D.orch.setParam(p.id, target, "host");
          await sleep(1200);
          const after = await sample();
          // responsive = after differs from the no-touch drift path by more than noise on some measurement
          const keys = Object.keys(after);
          const moved = keys.some((k) => {
            const a = after[k], dr = drift[k], b0 = before[k];
            if (typeof a !== "number" || typeof dr !== "number" || typeof b0 !== "number") return false;
            const natural = Math.abs(dr - b0), change = Math.abs(a - dr);
            return change > Math.max(1e-9, Math.abs(dr) * 0.01, natural * 1.5);
          });
          if (moved) responsive++;
          per.push({ id: p.id, moved });
          await D.orch.setParam(p.id, cur, "host");
          await sleep(300);
        }
        return { responsive, per };
      });
      r.paramsResponsive = pr.responsive;
      r.paramDetail = pr.per;
    }
    // 3D structure: separable / named parts (HoloLab's view of the scene)
    if (r.success) {
      const hs = await page.evaluate(() => window.__NEUROLAB_DEV__.host().send("holo", { op: "state" }, 4000).catch(() => null));
      r.scene3d = !!hs?.scene3d; r.parts = hs?.parts ?? 0; r.namedParts = hs?.named ?? 0;
    }
  } catch (e) {
    r.success = false; r.error = String(e?.message ?? e).slice(0, 300);
  }
  r.totalS = +((Date.now() - t0) / 1000).toFixed(1);
  results.push(r);
  console.log(JSON.stringify({ area: r.area, ok: r.success, tti: r.ttiS, repairs: r.repairsAttempted, params: `${r.paramsResponsive ?? "-"}/${r.params ?? "-"}`, proofs: `${r.proofsPass ?? "-"}/${r.proofsTotal ?? "-"}`, render: r.render, parts: r.parts, named: r.namedParts, model: r.model }));
  await ctx.close();
}
await b.close();
const out = join(dirname(fileURLToPath(import.meta.url)), `results-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(results, null, 2));
console.log("saved", out);
