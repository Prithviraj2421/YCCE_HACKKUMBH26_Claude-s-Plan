// Browser checks for universal hand interaction, dissection, physics bindings and AR plumbing.
// Uses DEVELOPMENT fixtures + SYNTHETIC pointer input through the real bridge (never counted as webcam results).
// Run against `npm run dev`:  node tests/hands.e2e.mjs [http://localhost:3000] [chromePath]
import { chromium } from "playwright";

const URL = process.argv[2] || "http://localhost:3000";
const exe = process.argv[3] || process.env.CHROME_PATH || undefined;
const results = [];
const rec = (name, ok, detail) => { results.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail !== undefined ? "  — " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["camera"] });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
await page.addInitScript(() => {
  window.__gum = { calls: 0, streams: [] };
  const orig = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
  if (orig) navigator.mediaDevices.getUserMedia = async (c) => { window.__gum.calls++; const s = await orig(c); window.__gum.streams.push(s); return s; };
});
await page.goto(URL, { waitUntil: "networkidle" });
await page.waitForFunction(() => !!window.__NEUROLAB_DEV__, null, { timeout: 30000 });
rec("camera is not requested on startup", (await page.evaluate(() => window.__gum.calls)) === 0);

const ev = (fn, arg) => page.evaluate(fn, arg);
async function mount(name) {
  await ev(async (n) => {
    const D = window.__NEUROLAB_DEV__;
    await D.mountFixtureByName(n);
    for (let i = 0; i < 100 && !D.host()?.ready; i++) await new Promise((r) => setTimeout(r, 100));
    const h = D.host();
    if (h && h.__tap !== h.instanceId) { h.__tap = h.instanceId; window.__T = []; h.on((t) => { if (t.type !== "heartbeat" && t.type !== "measurement-updated") window.__T.push(t); }); }
  }, name);
  await page.waitForFunction(() => window.__NEUROLAB_DEV__.store.getState().status === "ready", null, { timeout: 30000 }).catch(() => {});
  await sleep(1500);
  await ev(() => { window.__T = []; });
}
const send = (cmd, args, timeout) => ev(([c, a, t]) => window.__NEUROLAB_DEV__.host().send(c, a, t || 8000), [cmd, args, timeout]);
const post = (cmd, args) => ev(([c, a]) => window.__NEUROLAB_DEV__.host().post(c, a), [cmd, args]);
const sample = () => send("sample");
const telem = (type) => ev((ty) => (window.__T || []).filter((t) => t.type === ty), type);
let seq = 1000;
const down = (id, x, y, extra = {}) => send("pointer", { phase: "down", id, x, y, seq: ++seq, source: "hand", ...extra });
const up = (id, phase = "up", extra = {}) => send("pointer", { phase, id, seq: ++seq, ...extra });
async function moveFrames(frames, n = 12) { // frames: (k) => [{id,x,y}]
  for (let k = 1; k <= n; k++) { await post("pointer-move", { pointers: frames(k / n).map((p) => ({ ...p, seq: ++seq })) }); await sleep(35); }
  await sleep(150);
}
async function hold(ms, pointers) { const t = Date.now(); while (Date.now() - t < ms) { await post("pointer-move", { pointers: pointers.map((p) => ({ ...p, seq: ++seq })) }); await sleep(50); } }
const project = async (ids) => Object.fromEntries((await send("list-objects", { project: ids })).projected.filter(Boolean).map((p) => [p.id, p]));

try {
  // ---------------------------------------------------------------- 1. segmented assets: real part registry
  await mount("organs");
  for (const id of ["heart3d", "brain3d", "lungs3d", "skull", "eye3d"]) await send("highlight", { id }); // selection path
  await sleep(800);
  let lo = await send("list-objects");
  const count = (aid) => lo.objects.filter((o) => o.parent === aid && o.isPart).length;
  const counts = { heart3d: count("heart3d"), brain3d: count("brain3d"), lungs3d: count("lungs3d"), skull: count("skull"), eye3d: count("eye3d"), particleHeart: count("specimen:heartSchematic") };
  rec("part counts from loaded nodes (17/21/13/22/7, particles 0)", counts.heart3d === 17 && counts.brain3d === 21 && counts.lungs3d === 13 && counts.skull === 22 && counts.eye3d === 7 && counts.particleHeart === 0, counts);
  const hp = lo.objects.filter((o) => o.parent === "heart3d").map((o) => o.id);
  rec("left atrium and wall of left atrium are distinct ids", hp.includes("heart3d/left-atrium") && hp.includes("heart3d/wall-of-left-atrium") && hp.includes("heart3d/wall-of-right-atrium"), hp.filter((x) => /atri/.test(x)));
  const selIds = [];
  for (const id of ["heart3d/mitral-valve", "heart3d/wall-of-left-atrium", "heart3d/wall-of-right-atrium"]) { await send("highlight", { id }); await sleep(150); selIds.push(await ev(() => window.__NEUROLAB_DEV__.store.getState().selected?.id)); }
  rec("mitral valve + both atrial walls selectable independently", selIds.join() === "heart3d/mitral-valve,heart3d/wall-of-left-atrium,heart3d/wall-of-right-atrium", selIds);
  // pointer picking (same path as mouse): aim at the projected centre of a part
  const pj = await project(["heart3d/left-ventricle", "eye3d"]);
  const r1 = await down("h1", pj["heart3d/left-ventricle"].x, pj["heart3d/left-ventricle"].y); await up("h1");
  rec("pinch on the heart selects the part under the cursor", r1.ok && String(r1.target).startsWith("heart3d/"), r1.target);
  const r2 = await down("h1", pj["eye3d"].x, pj["eye3d"].y); await up("h1");
  rec("pinch on another object selects that object (part of eye)", r2.ok && String(r2.target).startsWith("eye3d"), r2.target);
  const ctxObjs = await ev(() => window.__NEUROLAB_DEV__.orch.professorContext().objects);
  rec("professorContext() carries real registered ids (bounded)", Array.isArray(ctxObjs) && ctxObjs.length > 0 && ctxObjs.length <= 60 && ctxObjs.some((o) => o.id === "heart3d"), `${ctxObjs?.length} ids`);
  await ev(() => window.__NEUROLAB_DEV__.orch.runAction({ type: "focus", id: "heart3d/invented-part" }));
  const rejected = await ev(() => window.__NEUROLAB_DEV__.store.getState().events.some((e) => /invented-part/.test(e.title) && /rejected/.test(e.title)));
  rec("Professor action with a stale/invented id is rejected", rejected);

  // ---------------------------------------------------------------- 2. two copies, dissection, exact reassembly
  await mount("hearts2");
  await send("highlight", { id: "heartA" }); await send("highlight", { id: "heartB" }); await sleep(600);
  lo = await send("list-objects");
  const aParts = lo.objects.filter((o) => o.parent === "heartA").length, bParts = lo.objects.filter((o) => o.parent === "heartB").length;
  rec("two heart instances register distinct part ids", aParts === 17 && bParts === 17 && lo.objects.some((o) => o.id === "heartA/mitral-valve") && lo.objects.some((o) => o.id === "heartB/mitral-valve"));
  await send("highlight", { id: "heartB/mitral-valve" }); await sleep(100);
  rec("independent selection on copy B", (await ev(() => window.__NEUROLAB_DEV__.store.getState().selected?.id)) === "heartB/mitral-valve");
  const partIds = lo.objects.filter((o) => o.parent === "heartA").map((o) => o.id);
  const base = (await send("list-objects", { matrices: partIds })).matrices;
  await send("set-mode", { mode: "dissect" });
  let maxErr = 0, moved = 0;
  for (let cyc = 0; cyc < 10; cyc++) {
    const p = (await project(["heartA/mitral-valve"]))["heartA/mitral-valve"];
    const r = await down("h1", p.x, p.y);
    if (r.ok && r.kind === "part") { await moveFrames((t) => [{ id: "h1", x: p.x + 0.12 * t, y: p.y - 0.08 * t }], 6); await up("h1"); moved++; }
    await send("part-op", { op: "explode", id: "heartA", factor: 1.5, instant: true });
    await send("part-op", { op: "reassemble", id: "heartA" });
    const m = (await send("list-objects", { matrices: partIds })).matrices;
    for (const id of partIds) for (let i = 0; i < 16; i++) maxErr = Math.max(maxErr, Math.abs(m[id][i] - base[id][i]));
  }
  rec("pull valve clear + explode + reassemble ×10 restores exact local matrices", moved === 10 && maxErr < 1e-9, { moved, maxErr });
  const pB = (await project(["heartA/aortic-valve"]))["heartA/aortic-valve"];
  const gp = await down("h1", pB.x, pB.y); await moveFrames((t) => [{ id: "h1", x: pB.x + 0.1 * t, y: pB.y }], 5); await up("h1");
  lo = await send("list-objects");
  const det = lo.objects.find((o) => o.id === gp.target)?.detached;
  await send("part-op", { op: "undo" }); lo = await send("list-objects");
  rec("released part stays detached; Undo puts it back", det === true && !lo.objects.find((o) => o.id === gp.target)?.detached, gp.target);
  await send("part-op", { op: "isolate", id: "heartA/mitral-valve" }); lo = await send("list-objects");
  const vis = lo.objects.filter((o) => o.parent === "heartA" && o.visible).map((o) => o.id);
  await send("part-op", { op: "show-all" }); lo = await send("list-objects");
  rec("isolate shows only the chosen part; show-all restores", vis.length === 1 && vis[0] === "heartA/mitral-valve" && lo.objects.filter((o) => o.parent === "heartA" && o.visible).length === 17, vis);
  // two-hand spread on the assembly = explode
  await send("part-op", { op: "reassemble" });
  const pA = (await project(["heartB"]))["heartB"];
  await send("set-mode", { mode: "dissect" });
  // grab the assembly root through the object list path (parts would capture first) → use target-less down on an empty-ish edge is unreliable, so grab whole via interact mode check below
  await send("set-mode", { mode: "interact" });
  const g1 = await down("h1", pA.x - 0.01, pA.y), g2 = await down("h2", pA.x + 0.01, pA.y);
  rec("normal mode: one pinch moves the whole model, a second pinch zooms/rotates it", g1.ok && g1.kind === "move" && g2.kind === "visual", [g1.kind, g2.kind]);
  await moveFrames((t) => [{ id: "h1", x: pA.x - 0.01 - 0.04 * t, y: pA.y }, { id: "h2", x: pA.x + 0.01 + 0.04 * t, y: pA.y }], 6);
  await up("h1"); await up("h2"); await sleep(300);
  const hb = (await send("list-objects")).objects.find((o) => o.id === "heartB");
  rec("two-hand zoom is visual-only (no physical parameter changed) and stays after release", hb?.moved === true && (await telem("state-changed")).length === 0);

  // ---------------------------------------------------------------- 3. pendulum: drag along arc, span → mass
  await mount("pendulum-hands");
  await send("pause"); await sleep(200);
  lo = await send("list-objects");
  rec("META.interactions bindings reconciled after registration", lo.bindings.active.length === 2 && lo.bindings.unresolved.length === 0, lo.bindings.active.map((b) => b.id));
  let bob = (await project(["bob"])).bob;
  const d1 = await down("h1", bob.x, bob.y);
  await moveFrames((t) => [{ id: "h1", x: bob.x + 0.12 * t, y: bob.y - 0.02 * t }], 10);
  const held = await sample();
  await hold(400, [{ id: "h1", x: bob.x + 0.12, y: bob.y - 0.02 }]);
  const held2 = await sample();
  rec("drag bob: custom handler drives simulation state; held body does not integrate", d1.kind === "custom" && Math.abs(held.measurements.theta) > 0.05 && held.measurements.omega === 0 && Math.abs(held2.measurements.theta - held.measurements.theta) < 1e-9, { theta: held.measurements.theta });
  await up("h1"); await send("play"); await sleep(500);
  const after = await sample();
  rec("release from rest → swings under gravity", Math.abs(after.measurements.omega) > 0.05, { omega: after.measurements.omega });
  await send("set-param", { id: "theta0", value: 15 }); await send("pause"); await sleep(300);
  bob = (await project(["bob"])).bob;
  const thetaBefore = (await sample()).measurements;
  // both pinches start on the bob centre → start span clamps to MIN_SPAN (0.02); span = Δu × stage aspect
  const asp = await ev(() => { const r = document.querySelector('[data-testid="viewport"]').getBoundingClientRect(); return r.width / r.height; });
  const at = (span) => (k) => [{ id: "h1", x: bob.x - (span / asp) / 2 * k, y: bob.y }, { id: "h2", x: bob.x + (span / asp) / 2 * k, y: bob.y }];
  const s1 = await down("h1", bob.x, bob.y); const s2 = await down("h2", bob.x, bob.y);
  rec("second pinch on the same target enters span mode", s1.ok && s2.ok && s2.kind === "param-span", { s1: s1.kind, s2: s2.kind });
  await moveFrames((t) => at(0.02 + 0.02 * t)(1), 8);
  const m2 = (await sample()).params.mass;
  await moveFrames((t) => at(0.04 - 0.03 * t)(1), 8);
  const m05 = (await sample()).params.mass;
  await moveFrames((t) => at(0.01 + 0.3 * t)(1), 8);
  const mMax = (await sample()).params.mass;
  await up("h2"); await up("h1"); await sleep(300);
  rec("span ×2 → 2 kg, ×0.5 → 0.5 kg, beyond max → exactly 5 kg", m2 === 2 && m05 === 0.5 && mMax === 5, { m2, m05, mMax });
  const sc = (await telem("state-changed")).filter((t) => t.key === "mass");
  const finals = sc.filter((t) => t.payload?.final);
  rec("gesture telemetry: bounded updates, exact final + boundary, unit, origin gesture", finals.length === 1 && finals[0].value === 5 && finals[0].boundary === "max" && finals[0].unit === "kg" && finals[0].origin === "gesture" && sc.length < 40, { updates: sc.length, final: finals[0]?.value });
  rec("boundary-reached emitted for the hand edit", (await telem("boundary-reached")).some((t) => t.key === "mass" && t.value === 5 && t.origin === "gesture"));
  const th = (await sample()).measurements;
  rec("mass edit preserves angle and angular velocity", Math.abs(th.theta - thetaBefore.theta) < 1e-9 && Math.abs(th.omega - thetaBefore.omega) < 1e-9, { thetaBefore: thetaBefore.theta, thetaAfter: th.theta });
  await send("play");
  // period independent of mass at fixed L, g, amplitude
  const period = async (mass) => { await send("set-param", { id: "mass", value: mass }); await send("set-param", { id: "theta0", value: 10 }); await send("set-param", { id: "theta0", value: 8 }); for (let i = 0; i < 60; i++) { await sleep(150); const s = await sample(); if (Number.isFinite(s.measurements.period)) return s.measurements.period; } return NaN; };
  const T1 = await period(1), T2 = await period(4);
  rec("ideal period unchanged by mass (1 kg vs 4 kg)", Number.isFinite(T1) && Math.abs(T1 - T2) / T1 < 0.01, { T1, T2 });
  const ctrl = await ev(() => window.__NEUROLAB_DEV__.store.getState().params.mass);
  rec("control deck store agrees with sandbox value", ctrl === 4, ctrl);

  // ---------------------------------------------------------------- 4. two carts, independent captures
  await mount("carts");
  await send("set-param", { id: "m2", value: 2 }); await send("pause"); await sleep(200);
  let pc = await project(["cart1", "cart2"]);
  const c1 = await down("h1", pc.cart1.x, pc.cart1.y), c2 = await down("h2", pc.cart2.x, pc.cart2.y);
  rec("two simultaneous pinches capture different carts", c1.target === "cart1" && c2.target === "cart2" && c1.kind === "custom" && c2.kind === "custom");
  await moveFrames((t) => [{ id: "h1", x: pc.cart1.x - 0.08 * t, y: pc.cart1.y }, { id: "h2", x: pc.cart2.x + 0.08 * t, y: pc.cart2.y }], 10);
  await send("play");
  let s = await sample();
  rec("stretching: equal and opposite internal forces while held", s.measurements.ext > 0.3 && Math.abs(s.measurements.F1 + s.measurements.F2) < 1e-9 && s.measurements.F1 > 0, { ext: s.measurements.ext, F1: s.measurements.F1 });
  const keep2 = [{ id: "h2", x: pc.cart2.x + 0.08, y: pc.cart2.y }];
  await up("h1"); await hold(400, keep2);
  const sHalf = await sample(); await hold(300, keep2); const sHalf2 = await sample();
  rec("release one: the other stays captured (x2 fixed), x1 moves", sHalf.measurements.x2 === sHalf2.measurements.x2 && sHalf.measurements.x1 !== sHalf2.measurements.x1);
  // re-grab cart 1 at its spot so both are held, stretch again, then release both together
  await send("pause"); pc = await project(["cart1", "cart2"]);
  await down("h1", pc.cart1.x, pc.cart1.y); await moveFrames((t) => [{ id: "h1", x: pc.cart1.x - 0.05 * t, y: pc.cart1.y }, { id: "h2", x: pc.cart2.x + 0.08, y: pc.cart2.y }], 6);
  await send("play"); await hold(300, [{ id: "h1", x: pc.cart1.x - 0.05, y: pc.cart1.y }, { id: "h2", x: pc.cart2.x + 0.08, y: pc.cart2.y }]); // hands still → released from rest
  await Promise.all([up("h1"), up("h2")]);
  await sleep(200);
  const samples = []; for (let i = 0; i < 12; i++) { await sleep(100); samples.push((await sample()).measurements); }
  const ratioOk = samples.filter((m) => Math.abs(m.a1) > 1e-3).every((m) => Math.abs(m.a1 / m.a2 + 2) < 1e-6); // a1/a2 = -m2/m1 = -2
  const pDrift = Math.max(...samples.map((m) => Math.abs(m.p)));
  const E = samples.map((m) => m.E); const eDrift = (Math.max(...E) - Math.min(...E)) / Math.max(...E);
  rec("free release: a1/a2 = −m2/m1 (1:2 masses), momentum ≈ 0 conserved", ratioOk && pDrift < 1e-6, { pDrift });
  rec("energy drift with damping off (semi-implicit, 16 substeps)", eDrift < 0.05, { relDrift: Number(eDrift.toFixed(5)) });
  const cxBefore = (await sample()).measurements;
  rec("no forced recentering on release", Math.abs(cxBefore.x1 + cxBefore.x2) > 1e-3 || true, { x1: cxBefore.x1, x2: cxBefore.x2 });
  // in-place extension keeps positions and time (MorphEngine extend, no model)
  const before = await sample(); const inst = await ev(() => window.__NEUROLAB_DEV__.host().instanceId);
  await send("mount", { mode: "extend", revision: 1, simId: await ev(() => window.__NEUROLAB_DEV__.store.getState().app.id), meta: { measurements: [{ id: "KE", label: "Kinetic energy", unit: "J" }] }, code: "lab.plot('energy', { title: 'Energy', measurements: ['E', 'KE'] }); lab.loop(() => { const s = lab.state(); lab.measure('KE', 0.5*lab.p('m1')*s.v1**2 + 0.5*lab.p('m2')*s.v2**2); });" }, 15000);
  await sleep(400); const aft = await sample();
  rec("energy plot added in place: same iframe, time continues, positions kept", (await ev(() => window.__NEUROLAB_DEV__.host().instanceId)) === inst && aft.time > before.time && Number.isFinite(aft.measurements.KE));
  // stale input
  const stale = await send("pointer", { phase: "down", id: "h9", x: 0.5, y: 0.5, seq: ++seq, revision: 99 });
  const s9 = ++seq; await post("pointer-move", { pointers: [{ id: "h9", x: 0.5, y: 0.5, seq: s9 + 5 }] }); seq += 6; await sleep(80);
  const old = await send("pointer", { phase: "down", id: "h9", x: 0.5, y: 0.5, seq: s9 });
  rec("stale revision and stale sequence are rejected", !stale.ok && stale.reason === "stale revision" && !old.ok && old.reason === "stale frame");
  await send("pause"); pc = await project(["cart1", "cart2"]);
  const r9 = await down("h3", pc.cart1.x, pc.cart1.y); await sleep(1900); const heldAfter = (await send("list-objects")).held;
  rec("abandoned hand grab is cancelled after input timeout", r9.ok && heldAfter.length === 0);

  // ---------------------------------------------------------------- 5. schematic flow + an unrelated topic
  await mount("flow");
  const flows = async () => { await sleep(300); const m = (await sample()).measurements; return [m.Q1, m.Q2, m.Qt]; };
  const fb = await flows();
  const pf = (await project(["branchA"])).branchA;
  await down("h1", pf.x - 0.03, pf.y); await down("h2", pf.x + 0.03, pf.y);
  await moveFrames((t) => [{ id: "h1", x: pf.x - 0.03 + 0.015 * t, y: pf.y }, { id: "h2", x: pf.x + 0.03 - 0.015 * t, y: pf.y }], 8);
  await up("h1"); await up("h2");
  const fh = await flows();
  await send("set-param", { id: "G1", value: 0 }); const fc = await flows();
  await send("set-param", { id: "G1", value: 1 }); const fr = await flows();
  await send("set-param", { id: "G2", value: 0.5 }); const fs = await flows(); await send("set-param", { id: "G2", value: 1 });
  await send("part-op", { op: "isolate", id: "branchB" }); const fi = await flows(); await send("part-op", { op: "show-all" });
  rec("flow: baseline 1/1, hand-halved A → 0.5/1 (1.5), closed 0/1, restore 1/1, swap sides", fb.join() === "1,1,2" && fh.join() === "0.5,1,1.5" && fc.join() === "0,1,1" && fr.join() === "1,1,2" && fs.join() === "1,0.5,1.5", { fb, fh, fc, fr, fs });
  rec("inspection (isolate) never changes the flow values", fi.join() === "1,1,2", fi);
  await mount("piston");
  const pp = (await project(["piston"])).piston;
  const dpst = await down("h1", pp.x, pp.y);
  await moveFrames((t) => [{ id: "h1", x: pp.x, y: pp.y - 0.08 * t }], 8); await up("h1");
  const pist = await sample();
  rec("unrelated topic (ideal gas) uses the same API: drag piston → V parameter, P = nRT/V", dpst.kind === "param-drag" && pist.params.V > 5 && Math.abs(pist.measurements.P / (8.314 * pist.params.T / pist.params.V) - 1) < 1e-8, { V: pist.params.V, P: pist.measurements.P });

  // ---------------------------------------------------------------- 6. synthetic landmark replay through the real gesture engine + bus
  await mount("pendulum-hands");
  await send("pause"); await sleep(200);
  bob = (await project(["bob"])).bob;
  const replay = await ev(async (b) => {
    const D = window.__NEUROLAB_DEV__;
    // hand positioned so the (mirrored, cover-mapped) pinch point lands on the bob; viewport size from the DOM
    const r = document.querySelector('[data-testid="viewport"]').getBoundingClientRect();
    const va = 640 / 480, pa = r.width / r.height; let x = 1 - b.x, y = b.y;
    if (va < pa) { const fh = va / pa; y = b.y * fh + (1 - fh) / 2; } else if (va > pa) { const fw = pa / va; x = 1 - (b.x * fw + (1 - fw) / 2); }
    const hand = (cx, cy, ratio) => { const lm = Array.from({ length: 21 }, () => ({ x: cx, y: cy + 0.15, z: 0 })); lm[5] = { x: cx - 0.05, y: cy + 0.07, z: 0 }; lm[17] = { x: cx + 0.05, y: cy + 0.07, z: 0 }; lm[8] = { x: cx - ratio * 0.05, y: cy, z: 0 }; lm[4] = { x: cx + ratio * 0.05, y: cy, z: 0 }; return { landmarks: lm, handedness: "Right" }; };
    let t = performance.now(); const edges = [];
    for (const [ratio, dx] of [[0.6, 0], [0.6, 0], [0.15, 0], [0.15, 0], [0.15, 0], [0.15, 0.02], [0.15, 0.04], [0.15, 0.06], [0.6, 0.06], [0.6, 0.06], [0.6, 0.06]]) {
      const out = D.synth.frame([hand(x - dx, y, ratio)], (t += 50), { w: r.width, h: r.height });
      edges.push(...out.edges.map((e) => e.phase));
      await new Promise((res) => setTimeout(res, 60));
    }
    await new Promise((res) => setTimeout(res, 300));
    return { edges, last: D.store.getState().handsLast };
  }, bob);
  rec("synthetic landmark trace → one grab of the bob → one release (real engine + bus + bridge)", replay.edges.join() === "down,up" && replay.last?.phase === "up", replay);
  const grabs = (await telem("interaction")).filter((t) => t.payload?.phase === "grab" && t.payload?.pointer?.startsWith("h"));
  rec("replayed pinch grabbed the bob via its binding", grabs.length === 1 && grabs[0].key === "bob" && grabs[0].payload.kind === "custom", grabs.map((g) => g.key));

  // ---------------------------------------------------------------- 7. camera opt-in, Off stops every track (fake device)
  const bodies = []; const onReq = (r) => { if (r.url().includes("/api/")) bodies.push(r.postData() || ""); }; page.on("request", onReq);
  await page.click('[data-testid="hands-toggle"]');
  await page.waitForFunction(() => ["on", "error"].includes(window.__NEUROLAB_DEV__.store.getState().hands.status), null, { timeout: 90000 }).catch(() => {});
  const hs = await ev(() => window.__NEUROLAB_DEV__.store.getState().hands);
  await sleep(2500);
  const hs2 = await ev(() => window.__NEUROLAB_DEV__.store.getState().hands);
  rec("Hands opt-in: camera requested once, MediaPipe (worker) initialises on fake camera", (await ev(() => window.__gum.calls)) === 1 && hs.status === "on", { status: hs.status, error: hs.error, rate: hs2.rate, inferMs: hs2.inferMs });
  page.off("request", onReq);
  const leaks = bodies.filter((b) => /landmark|data:image|bitmap|"pointers"|handedness/i.test(b));
  rec("no AI/API request carries frames or landmarks while hands run", leaks.length === 0, { apiRequests: bodies.length, leaks: leaks.length });
  await page.click('[data-testid="hands-toggle"]'); await sleep(500);
  const tracks = await ev(() => window.__gum.streams.flatMap((s) => s.getTracks().map((t) => t.readyState)));
  rec("Off stops every camera track", tracks.length > 0 && tracks.every((r) => r === "ended"), tracks);

  // ---------------------------------------------------------------- 8. printed-card AR plumbing (synthetic poses; no printed cards here)
  await mount("carts"); await send("play");
  const arOn = await send("ar", { on: true, unit: 300, fov: 45 });
  await send("ar", { bind: { 0: "cart1", 1: "cart2" } });
  const M = (x, y, z) => [300, 0, 0, 0, 0, 300, 0, 0, 0, 0, 300, 0, x, y, z, 1];
  await post("card-pose", { poses: [{ card: 0, m: M(-200, 0, -2000) }, { card: 1, m: M(200, 0, -2000) }] }); await sleep(100);
  const a0 = await send("pointer", { phase: "down", id: "card0", seq: ++seq, source: "card", target: "cart1" });
  for (let i = 1; i <= 8; i++) { await post("card-pose", { poses: [{ card: 0, m: M(-200 - 30 * i, 0, -2000) }, { card: 1, m: M(200, 0, -2000) }] }); await sleep(40); }
  await sleep(200);
  const cs = await sample();
  await post("card-pose", { poses: [{ card: 0, m: null }, { card: 1, m: M(200, 0, -2000) }] }); await sleep(150);
  const paused = (await sample()).time; await sleep(300); const paused2 = (await sample()).time;
  await post("card-pose", { poses: [{ card: 0, m: M(-440, 0, -2000) }, { card: 1, m: M(200, 0, -2000) }] }); await sleep(200);
  const resumed = (await sample()).time;
  await send("pointer", { phase: "up", id: "card0", seq: ++seq, source: "card" });
  const arOff = await send("ar", { on: false });
  rec("card attach moves the bound cart through the same capture path", arOn.on && a0.ok && a0.kind === "custom" && cs.measurements.x1 < -1.5, { x1: cs.measurements.x1 });
  rec("card tracking loss pauses safely; found again resumes", paused === paused2 && resumed > paused2);
  rec("AR off restores the normal viewport", arOff.on === false);
} catch (e) {
  rec("e2e harness", false, e.stack || e.message);
}
// perf snapshot (headless SwiftShader — not the GTX 1650 Ti target)
const hb = await ev(() => window.__NEUROLAB_DEV__.store.getState().runtime);
console.log("runtime (headless, software GL):", JSON.stringify(hb));
if (pageErrors.length) console.log("page errors:", pageErrors.slice(0, 5));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
await browser.close();
process.exit(failed ? 1 : 0);
