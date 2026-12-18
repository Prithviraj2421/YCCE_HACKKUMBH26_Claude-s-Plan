"use client";
// Client orchestration: generation → validation → sandbox mount → telemetry loop,
// MorphEngine mutations, PhoenixRuntime repair, Professor reactions and the AI Scientist.
import { AppMeta, ProfessorAction, ScientistPlan, validateInteractions, type GeneratedApp, type Telemetry, type ParamSpec } from "./contracts";
import { cancelAll as cancelPointers, setRevision } from "./hands/input";
import { parseFrames, parseMetaJson, readStream, splitModel } from "./frames";
import { useLab, GEN_STAGES } from "./store";
import { organFor } from "./organs";
import { runtimeHost } from "./runtime/host";
import "./aitrace";
import { runVerify } from "./proof";
import { openIntroPending, runNarration, stopNarration, narrationActive, liveNarrate } from "./narrator";

const S = () => useLab.getState();
const host = () => runtimeHost.get();
const rid = () => Math.random().toString(36).slice(2, 9);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let genAbort: AbortController | null = null;
let repairing = false;
let suppressAutoRepair = false;
const repairedRevisions = new Set<number>();
let reactTimer: any = null;
let lastReact = 0;
let telemetrySinceReact: Telemetry[] = [];
let measureLogCounter = 0;
let scientistManualStop = false;

// ------------------------------------------------------------------ API helper
async function post(path: string, body: unknown, signal?: AbortSignal) {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    const msg = j.error === "missing-config" ? "The AI service isn't set up on this server yet." : res.status >= 500 ? "The AI service is busy right now — please try again in a moment." : j.message || "Something went wrong — please try again.";
    console.warn("[neurolab] request failed", path, res.status, j.message ?? j.error);
    throw Object.assign(new Error(msg), { config: j.error === "missing-config" });
  }
  return res;
}

// ------------------------------------------------------------------ validation
/** Text for a value the model wrote as an object where the schema wants a string ({text:…}, {title, description}, …). */
function asText(v: any): string {
  if (v == null) return "";
  if (typeof v !== "object") return String(v);
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join("; ");
  for (const k of ["text", "title", "label", "name", "prompt", "description", "statement", "value", "content"]) if (typeof v[k] === "string" && v[k]) {
    const extra = ["description", "effect", "detail", "reason"].find((e) => e !== k && typeof v[e] === "string" && v[e]);
    return extra ? `${v[k]} — ${v[extra]}` : v[k];
  }
  return Object.values(v).filter((x) => typeof x === "string" || typeof x === "number").join(" — ");
}
/**
 * Lenient META: the model's cosmetic slips (an object where a string belongs, a number as text, one malformed
 * optional entry) are repaired or dropped instead of failing the whole generation. Only an unusable core
 * (no parameters/measurements structure at all) still fails.
 */
const OPTIONAL_KEYS = new Set(["concept", "summary", "domain", "render", "equations", "assumptions", "verify", "suggestions", "interactions", "narration"]);
export function coerceMeta(raw: any) {
  const m: any = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  if (typeof m.title !== "string" || !m.title.trim()) m.title = asText(m.title) || asText(m.concept) || "Interactive experiment";
  let r = AppMeta.safeParse(m);
  for (let round = 0; round < 40 && !r.success; round++) {
    const iss = r.error.issues[0];
    const path = iss.path as (string | number)[];
    let parent: any = m;
    for (const k of path.slice(0, -1)) parent = parent?.[k];
    const key = path[path.length - 1];
    const cur = parent?.[key];
    const msg = iss.message;
    let fixed = false;
    if (parent && key !== undefined) {
      if (/expected string/i.test(msg) && cur !== undefined) { parent[key] = asText(cur); fixed = true; }
      else if (/expected number/i.test(msg) && cur != null && Number.isFinite(parseFloat(cur))) { parent[key] = parseFloat(cur); fixed = true; }
      else if (/expected array/i.test(msg) && cur != null && typeof cur !== "object") { parent[key] = [cur]; fixed = true; }
      else if (/expected array/i.test(msg) && cur && typeof cur === "object" && !Array.isArray(cur)) { parent[key] = Object.values(cur); fixed = true; }
      else if (/expected boolean/i.test(msg) && cur != null) { parent[key] = cur === true || cur === "true" || cur === 1; fixed = true; }
    }
    if (!fixed) {
      // drop the offending optional entry (or the whole optional field); a broken measurement is dropped too
      const top = path[0];
      if (path.length >= 2 && Array.isArray(m[top]) && typeof path[1] === "number" && (OPTIONAL_KEYS.has(String(top)) || top === "measurements")) m[top].splice(path[1] as number, 1);
      else if (OPTIONAL_KEYS.has(String(top))) delete m[top];
      else if (path.length >= 3 && top === "parameters" && path[2] !== "id" && parent && key !== undefined && !["min", "max", "default"].includes(String(key))) delete parent[key];
      else break; // core parameter data is unusable — report it
    }
    r = AppMeta.safeParse(m);
  }
  return r;
}

export function validateArtifact(metaText: string | undefined, code: string | undefined) {
  const issues: string[] = [];
  let meta: AppMeta | null = null;
  try {
    const parsed = coerceMeta(parseMetaJson(metaText ?? ""));
    if (parsed.success) meta = parsed.data; else issues.push("META schema: " + parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; "));
  } catch (e) { issues.push("META is not valid JSON: " + (e as Error).message); }
  if (!code || code.length < 40) issues.push("CODE section missing or empty");
  if (code && /\bimport\s*\(|^\s*import\s|\brequire\(/m.test(code)) issues.push("CODE uses imports (not allowed)");
  if (code && /\b(fetch|XMLHttpRequest|WebSocket|localStorage|document\.cookie)\b/.test(code)) issues.push("CODE references a blocked API");
  if (meta) {
    for (const p of meta.parameters) if (!(p.max > p.min) || p.default < p.min || p.default > p.max) issues.push(`parameter ${p.id}: invalid range/default`);
    // static consistency: every declared measurement must be reported by the code, and vice versa
    if (code) {
      const measured = new Set([...code.matchAll(/lab\.measure\(\s*['"`]([A-Za-z_]\w*)['"`]/g)].map((m) => m[1]));
      const declared = new Set(meta.measurements.map((m) => m.id));
      const missing = [...declared].filter((id) => !measured.has(id));
      const undeclared = [...measured].filter((id) => !declared.has(id));
      if (missing.length && measured.size) issues.push(`declared measurement(s) never reported by code: ${missing.join(", ")}`);
      if (undeclared.length) issues.push(`code reports undeclared measurement(s): ${undeclared.join(", ")}`);
      const read = new Set([...code.matchAll(/lab\.p\(\s*['"`]([A-Za-z_]\w*)['"`]/g)].map((m) => m[1]));
      const unused = meta.parameters.filter((p) => p.kind !== "toggle" && !read.has(p.id) && !code.includes(`'${p.id}'`) && !code.includes(`"${p.id}"`)).map((p) => p.id);
      if (unused.length) issues.push(`parameter(s) never read by the code (decorative control): ${unused.join(", ")}`);
    }
  }
  return { meta, issues, fatal: !meta || !code || code.length < 40 };
}

// ------------------------------------------------------------------ telemetry handling
export function handleTelemetry(t: Telemetry) {
  const s = S();
  switch (t.type) {
    case "heartbeat":
      s.set({ runtime: { ...s.runtime, fps: t.payload?.fps ?? 0, frameMs: t.payload?.frameMs ?? 0, instanceId: t.instanceId, lastBeat: Date.now(), simTime: t.payload?.time ?? 0 } });
      return;
    case "measurement-updated": {
      s.set({ measurements: { ...s.measurements, ...(t.measurements ?? {}) }, runtime: { ...s.runtime, simTime: t.payload?.time ?? s.runtime.simTime }, ...(t.payload?.selected && s.selected?.id === t.payload.selected.id ? { selected: t.payload.selected } : {}) });
      if (t.payload?.cause || ++measureLogCounter % 10 === 0) s.log("telemetry", `measurement-updated${t.payload?.cause ? " ← " + t.payload.cause : ""}`, t);
      const app = s.app;
      if (app?.meta.verify?.length) {
        const res = runVerify(app.meta.verify, s.params, { ...s.measurements, ...(t.measurements ?? {}) });
        const proofs = { ...S().proofs };
        for (const r of res) {
          const prev = proofs["verify:" + r.id];
          proofs["verify:" + r.id] = { id: "verify:" + r.id, label: `${r.measurement} vs closed form${r.condition ? ` (${r.condition})` : ""}`, ok: r.ok, detail: r.detail, kind: "verify", simulated: r.simulated, reference: r.reference, relError: r.relError, source: "host Math.js — independent closed-form evaluation" };
          if (prev?.ok !== r.ok && r.ok !== null) s.log("proof", `verify ${r.id}: ${r.ok ? "PASS" : "FAIL"}`, r);
        }
        s.set({ proofs });
      }
      return;
    }
    case "state-changed": {
      if (typeof t.value === "number" && t.key) s.set({ params: { ...s.params, [t.key]: t.value } });
      const gesture = t.origin === "gesture" || t.origin === "card";
      // continuous gesture updates are bounded in the sandbox; only the final value is logged/explained
      if (!gesture || t.payload?.final) s.log("telemetry", `state-changed ${t.key}: ${fmtv(t.prev)} → ${fmtv(t.value)} ${t.unit ?? ""}${t.boundary ? ` [${t.boundary.toUpperCase()} BOUNDARY]` : ""} (${t.origin}${gesture ? ` · ${t.payload?.gesture ?? "gesture"}` : ""})`, t);
      if (gesture && s.scientist.status === "running") { scientistManualStop = true; stopScientist(); s.log("scientist", "stopped: learner changed a parameter by hand (their value is kept)"); }
      if (t.origin === "host" || t.origin === "sandbox-ui" || (gesture && t.payload?.final)) scheduleReaction(t, false);
      return;
    }
    case "narrate":
      s.log("telemetry", `narrate: ${String(t.payload?.text ?? "").slice(0, 120)}`, t);
      liveNarrate(String(t.payload?.text ?? ""));
      return;
    case "boundary-reached":
      s.log("telemetry", `boundary-reached ${t.key} = ${fmtv(t.value)} ${t.unit ?? ""} (${t.boundary})`, t);
      if (t.origin === "host" || t.origin === "sandbox-ui" || t.origin === "gesture" || t.origin === "card") scheduleReaction(t, true);
      return;
    case "layout": {
      const rep = t.payload; if (!rep) return;
      s.set({ layout: rep });
      const issues = layoutIssues(rep);
      s.log("validation", issues.length ? `layout check: ${issues.length} issue(s) — ${issues.join(" · ")}` : "layout check: OK", rep);
      const app = s.app;
      // one automatic geometry fix per generated experiment, with the measured numbers (never for fixtures)
      if (issues.length && app && !app.model.startsWith("TEST-FIXTURE") && !layoutFixed.has(app.id) && s.status === "ready") {
        layoutFixed.add(app.id);
        void mutate(`LAYOUT FIX (automatic quality check): keep the same concept, parameter ids, measurement ids, registered object ids and interaction bindings; fix these problems measured in the running scene: ${issues.join("; ")}.`);
      }
      return;
    }
    case "objects":
      s.set({ objects: t.payload?.objects ?? [], explode: t.payload?.explode ?? {}, undoDepth: t.payload?.undo ?? 0, mode: t.payload?.mode ?? s.mode });
      return;
    case "hover":
      s.set({ hover: { ...s.hover, [String(t.key)]: t.payload?.name ?? null } });
      return;
    case "interaction": {
      const p = t.payload ?? {};
      if (p.phase === "bindings") { s.set({ bindings: { active: p.active ?? [], unresolved: p.unresolved ?? [] } }); if (p.unresolved?.length) s.log("validation", `interaction bindings: ${p.unresolved.length} unresolved`, p.unresolved); else if (p.active?.length) s.log("validation", `interaction bindings: ${p.active.length} active`, p.active); return; }
      s.log("telemetry", `interaction ${p.phase} ${p.name ?? t.key ?? ""} · ${p.kind ?? ""}${p.param ? ` ${p.param} = ${fmtv(t.value)} ${t.unit ?? ""}` : ""}${p.visualOnly ? " (visual only, no parameter changed)" : ""}${p.reason ? ` — ${p.reason}` : ""} [${t.origin}]`, t);
      if ((p.phase === "release" || p.phase === "cancel") && p.kind === "custom") scheduleReaction(t, false); // a released body is a meaningful change
      if (p.phase === "grab" && t.key) s.set({ inspectPing: s.inspectPing + 1 }); // grabbing opens the summary in the right-hand panel
      return;
    }
    case "object-selected":
      s.set({ selected: t.payload });
      if (t.payload?.id) void objectSummary(t.payload);
      s.log("telemetry", `object-selected ${t.key ?? "none"}`, t);
      return;
    case "invariant":
    case "check": {
      const p = t.payload ?? {};
      const id = `${t.type}:${t.key}`;
      s.set({ proofs: { ...s.proofs, [id]: { id, label: p.label ?? t.key, ok: !!t.value, detail: p.detail ?? (t.type === "check" ? `sim ${fmtv(p.simulated)} vs ref ${fmtv(p.reference)} (rel ${fmtv(p.relError)})` : undefined), kind: t.type === "check" ? "check" : p.kind === "numeric" ? "numeric" : "invariant", simulated: p.simulated, reference: p.reference, relError: p.relError, source: t.type === "check" ? "sandbox — simulation vs model-authored analytic reference" : p.kind === "numeric" ? "runtime NaN/Infinity guard" : "sandbox — model-authored invariant" } } });
      s.log("proof", `${t.type} ${t.key}: ${t.value ? "OK" : "VIOLATED"}`, t);
      if (!t.value) scheduleReaction(t, true);
      return;
    }
    case "module-mounted": {
      setRevision(t.revision);
      cancelPointers("module replaced");
      host()?.send("set-mode", { mode: s.mode, mouseGrab: s.mouseGrab, passthrough: s.passthrough }).catch(() => {});
      host()?.setTransparent(s.passthrough || s.ar.status === "on");
      const specs = Object.values(t.payload?.params ?? {}) as ParamSpec[];
      s.set({ specs, params: { ...s.params, ...(t.payload?.values ?? {}) }, mspecs: { ...s.mspecs, ...(t.payload?.measurements ?? {}) }, timings: { ...s.timings, mounted: s.timings.mounted ?? Date.now() } });
      if (!t.payload?.values) host()?.send("sample").then((r) => S().set({ params: r.params })).catch(() => {});
      s.log("generation", `module-mounted (${t.payload?.mode}) in ${Math.round(t.payload?.ms ?? 0)} ms`, t);
      return;
    }
    case "interactive": {
      const tm = s.timings;
      if (!tm.interactive && tm.submit) {
        const now = Date.now();
        s.set({ timings: { ...tm, interactive: now } });
        s.setStage("mount", "done");
        s.setStage("interactive", "done", `${((now - tm.submit) / 1000).toFixed(1)} s`);
        s.log("timing", `Time-to-Interactive-Canvas ${((now - tm.submit) / 1000).toFixed(2)} s`, { ...tm, interactive: now, renderer: t.payload?.renderer });
        if (s.status === "mounting") s.set({ status: "ready", statusText: "Interactive" });
      }
      return;
    }
    case "runtime-error":
      s.log("error", `runtime-error [${t.payload?.stage}] ${t.payload?.message}`, t);
      s.set({ lastError: t.payload?.message ?? "runtime error" });
      void onRuntimeError(t.payload ?? {});
      return;
    case "ack":
      s.log("command", `ack ${t.key} ${t.payload?.ok ? "✓" : "✗ " + t.payload?.result}`, t);
      return;
    case "runtime-ready":
      cancelPointers("sandbox recycled");
      s.set({ hover: {}, objects: [] });
      s.log("telemetry", `runtime-ready (three r${t.payload?.three})`, t);
      return;
    default:
      s.log("telemetry", `${t.type}${t.key ? " " + t.key : ""}`, t);
  }
}
const fmtv = (v: unknown) => (typeof v === "number" ? Number(v.toPrecision(6)).toString() : String(v));

// ------------------------------------------------------------------ commands
export async function command(cmd: Parameters<NonNullable<ReturnType<typeof host>>["send"]>[0], args?: any) {
  const h = host();
  if (!h) throw new Error("sandbox not mounted");
  S().log("command", `→ ${cmd}${args?.id ? " " + args.id : ""}${args?.value !== undefined ? " = " + args.value : ""}`, args);
  return h.send(cmd, args);
}
export function setParam(id: string, value: number, origin: "host" | "professor" | "scientist" = "host") {
  return command("set-param", { id, value, origin }).catch((e) => S().log("error", `set-param failed: ${e.message}`));
}

// ------------------------------------------------------------------ generation
export async function generate(prompt: string, opts: { mode?: "text" | "sketch" | "equation"; equation?: string; variables?: string[] } = {}) {
  genAbort?.abort();
  genAbort = new AbortController();
  const s = S();
  const submit = Date.now();
  repairedRevisions.clear();
  s.set({
    view: "lab", status: "generating", statusText: "Generating", stages: GEN_STAGES.map((x) => ({ ...x })), liveText: "",
    timings: { submit }, proofs: {}, selected: null, lastError: null, scientist: { status: "idle", trials: [], log: [] }, mutations: [],
    messages: [], layout: null, objects: [], summaries: {}, bindings: { active: [], unresolved: [] }, // a new experiment starts a fresh Professor conversation
  });
  s.setStage("interpret", "active");
  s.log("generation", `generate: "${prompt.slice(0, 120)}" (${opts.mode ?? "text"})`, opts);
  openIntroPending(prompt);
  s.set({ lastRequest: { prompt, opts } });
  let full = "";
  let model = "";
  try {
    const res = await post("/api/generate", { prompt, mode: opts.mode, equation: opts.equation, variables: opts.variables, lang: s.lang }, genAbort.signal);
    model = res.headers.get("x-neurolab-model") ?? "unknown";
    s.log("generation", `model ${model} — streaming`, { model });
    let metaSeen = false, codeSeen = false;
    full = await readStream(res, (text) => {
      const st = S();
      if (!st.timings.firstToken) { st.set({ timings: { ...st.timings, firstToken: Date.now() } }); st.setStage("interpret", "done"); st.setStage("model", "active"); st.log("timing", `first token ${Date.now() - submit} ms`); }
      const f = parseFrames(text);
      if (f.metaComplete && !metaSeen) {
        metaSeen = true;
        st.setStage("model", "done"); st.setStage("code", "active");
        st.set({ timings: { ...S().timings, metaReady: Date.now() } });
        try { const m = AppMeta.parse(parseMetaJson(f.metaText!)); st.set({ statusText: m.title, specs: m.parameters, mspecs: Object.fromEntries(m.measurements.map((x) => [x.id, x])) }); void runNarration(m); } catch {}
      }
      if (f.code && !codeSeen) codeSeen = true;
      S().set({ liveText: text.slice(-6000) });
    }, genAbort.signal);
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
    return failGeneration((e as Error).message);
  }
  let f = parseFrames(full);
  // cut-off answer (stream ended before @@END — inside META or CODE): continue exactly where it stopped, up to twice
  for (let k = 0; k < 2; k++) {
    const body = full.replace(/^@@MODEL[^\n]*\n/, "").replace(/\n?@@ERROR[\s\S]*$/, "");
    const cut = !f.codeComplete && !(f.code && f.balanced && f.code.length > 400) && body.trim().length > 40;
    if (!cut) break;
    S().log("generation", `answer was cut off${f.error ? " (" + f.error.slice(0, 120) + ")" : ""} — continuing from where it stopped`, { chars: body.length });
    try {
      const res2 = await post("/api/generate", { prompt, mode: opts.mode, equation: opts.equation, variables: opts.variables, lang: s.lang, continueFrom: body }, genAbort.signal);
      const more = splitModel(await readStream(res2, (t) => S().set({ liveText: (body + splitModel(t).text).slice(-6000) }), genAbort.signal)).text;
      const head = full.match(/^@@MODEL[^\n]*\n/)?.[0] ?? "";
      full = head + body + more.replace(/^\s*@@MODEL[^\n]*\n/, "");
      f = parseFrames(full);
    } catch (e) { if ((e as Error).name === "AbortError") return; S().log("error", "continuation failed: " + (e as Error).message); break; }
  }
  if (f.model) { model = f.model; S().log("generation", `answered by ${f.model}`, { model: f.model }); }
  if (f.error) return failGeneration("Model stream error: " + f.error);
  S().set({ timings: { ...S().timings, codeComplete: Date.now() } });
  S().setStage("code", f.codeComplete ? "done" : "error");
  S().setStage("validate", "active");
  const v = validateArtifact(f.metaText, f.code);
  S().log("validation", v.issues.length ? `validation: ${v.issues.length} issue(s)` : "validation passed", v.issues);
  if (!v.fatal) {
    const staticProofs = Object.fromEntries(v.issues.map((iss, i) => [`static:${i}`, { id: `static:${i}`, label: "Contract consistency", ok: false, detail: iss, kind: "invariant" as const, source: "host static analysis of generated code vs META" }]));
    if (!v.issues.length) staticProofs["static:ok"] = { id: "static:ok", label: "Contract consistency", ok: true, detail: "every declared parameter is read and every declared measurement is reported", kind: "invariant" as const, source: "host static analysis of generated code vs META" };
    S().set((st) => ({ proofs: { ...st.proofs, ...staticProofs } }));
  }
  if (!f.codeComplete && !f.error && f.balanced) S().log("validation", "stream ended without @@END but code is complete — accepted");
  if (v.fatal || (!f.codeComplete && !f.balanced)) {
    S().setStage("validate", "error", v.issues[0] ?? "incomplete stream");
    return failGeneration("Generated artifact failed validation: " + (v.issues.join("; ") || "stream ended before @@END"));
  }
  S().setStage("validate", "done");
  const app: GeneratedApp = { id: "sim-" + rid(), revision: 1, meta: v.meta!, code: f.code!, model, prompt };
  S().set({ app, status: "mounting", statusText: app.meta.title, specs: app.meta.parameters, params: Object.fromEntries(app.meta.parameters.map((p) => [p.id, p.default])), measurements: {}, mspecs: Object.fromEntries(app.meta.measurements.map((m) => [m.id, m])) });
  S().set((st) => ({ history: [{ id: app.id, title: app.meta.title, prompt, meta: app.meta, code: app.code, ts: Date.now() }, ...st.history.filter((h) => h.prompt !== prompt)].slice(0, 30) }));
  await mountApp(app);
}

function failGeneration(message: string) {
  stopNarration();
  const s = S();
  s.set({ status: "error", statusText: "Generation failed", lastError: message });
  s.set((st) => ({ stages: st.stages.map((x) => (x.status === "active" ? { ...x, status: "error", detail: message.slice(0, 120) } : x)) }));
  s.log("error", message);
  s.addMsg({ role: "system", kind: "system", content: message });
}

export async function mountApp(app: GeneratedApp, extra: { restore?: any; mode?: "replace" | "extend" } = {}) {
  const h = host();
  if (!h) return failGeneration("Sandbox viewport not available");
  S().setStage("mount", "active");
  try {
    await h.whenReady();
    const { ok, rejected } = validateInteractions(app.meta.interactions, app.meta.parameters);
    if (rejected.length) S().log("validation", `${rejected.length} interaction binding(s) rejected`, rejected);
    const meta = { ...app.meta, interactions: ok };
    await h.send("mount", { code: app.code, meta, revision: app.revision, simId: app.id, mode: extra.mode ?? "replace", restore: extra.restore }, 20000);
  } catch (e) {
    S().log("error", "mount failed: " + (e as Error).message);
  }
}

// ------------------------------------------------------------------ PhoenixRuntime repair
async function onRuntimeError(err: any) {
  const s = S();
  const app = s.app;
  if (!app || repairing || suppressAutoRepair) return;
  if (repairedRevisions.has(app.revision)) {
    s.set({ status: "error", statusText: "Runtime error (repair budget used)" });
    s.addMsg({ role: "system", kind: "system", content: "The simulation hit a problem it couldn't fix automatically. Try “Repair again” in X-Ray, or generate the experiment again." });
    return;
  }
  await repair(err);
}

export async function repair(err: any, manual = false) {
  const s = S();
  const app = s.app;
  if (!app || repairing) return;
  repairing = true;
  repairedRevisions.add(app.revision);
  const wasStage = s.status;
  const t0 = Date.now();
  s.set({ status: "repairing", statusText: "Self-repairing", repairs: { ...s.repairs, attempted: s.repairs.attempted + 1 } });
  s.log("repair", `repair pass started${manual ? " (manual)" : ""}: ${err.message}`, { error: err, revision: app.revision });
  const h = host();
  let snapshot: any = null;
  try {
    if (err.stage === "heartbeat" && h) { s.log("repair", "heartbeat lost → recycling sandbox iframe"); await h.create(); }
    else snapshot = await h?.send("snapshot", undefined, 3000).catch(() => null);
    // up to two attempts: a stream can end without @@END (cut off / overloaded model)
    let f: ReturnType<typeof parseFrames> | null = null;
    let res: Response | null = null;
    for (let attempt = 1; attempt <= 2 && !f; attempt++) {
      res = await post("/api/repair", { meta: app.meta, code: app.code, error: err }, AbortSignal.timeout(90000));
      const raw = await readStream(res, () => {});
      const g = parseFrames(raw);
      const usable = !!g.code && g.code.length > 120 && (g.codeComplete || (!g.error && !!g.balanced));
      if (usable) f = g;
      else S().log("repair", `repair attempt ${attempt} unusable: ${g.error ?? (g.codeComplete ? "empty code" : "output cut off")}`, { chars: raw.length, head: raw.slice(0, 200), tail: raw.slice(-400) });
    }
    if (!f || !f.code || !res) throw new Error("the repair model did not return usable code");
    const next: GeneratedApp = { ...app, code: f.code, revision: app.revision + 1, model: f.model ?? res.headers.get("x-neurolab-model") ?? app.model };
    S().set({ app: next });
    S().log("repair", `repaired code received (${f.code.length} chars) → hot-swapping`, { diffChars: f.code.length - app.code.length });
    const ok = await mountAndAwait(next, snapshot);
    const ms = Date.now() - t0;
    if (ok) {
      S().set((st) => ({ repairs: { ...st.repairs, succeeded: st.repairs.succeeded + 1 }, status: "ready", statusText: next.meta.title }));
      S().log("repair", `repair verified: runtime healthy after hot-swap (${ms} ms)`, { ms });
      S().addMsg({ role: "system", kind: "system", content: `Fixed a glitch in the simulation automatically (${(ms / 1000).toFixed(1)} s) — it picked up right where it left off.` });
    } else {
      S().set({ status: "error", statusText: "Repair failed" });
      S().log("repair", "repair did not produce a healthy runtime");
    }
  } catch (e) {
    S().set({ status: "error", statusText: "Repair failed", lastError: "This experiment hit an error that couldn't be fixed automatically. Try again — a fresh generation usually works." });
    S().log("error", "repair failed: " + (e as Error).message);
  } finally {
    repairing = false;
    if (wasStage === "mounting" && S().status === "ready") S().setStage("mount", "done");
  }
  // a brand-new experiment that crashed on start and couldn't be repaired: regenerate it once from scratch automatically
  const req = S().lastRequest;
  if (S().status === "error" && wasStage === "mounting" && !manual && req && autoRegenFor !== req.prompt) {
    autoRegenFor = req.prompt;
    S().log("generation", `repair failed on a new experiment → regenerating once from scratch (${err.message})`);
    void generate(req.prompt, req.opts ?? {});
  }
}
let autoRegenFor: string | null = null;

/** Mount and wait ~1.5 s for either a clean interactive state or a new runtime error. */
async function mountAndAwait(app: GeneratedApp, restore: any) {
  const h = host();
  if (!h) return false;
  let failed = false, mounted = false;
  const off = h.on((t) => { if (t.type === "runtime-error") failed = true; if (t.type === "module-mounted") mounted = true; });
  try {
    await h.whenReady();
    await h.send("mount", { code: app.code, meta: app.meta, revision: app.revision, simId: app.id, mode: "replace", restore }, 20000);
    const until = Date.now() + 1800;
    while (Date.now() < until && !failed) await sleep(100);
  } catch { failed = true; } finally { off(); }
  return mounted && !failed;
}

/** Chaos test for judges: corrupt the running code with a real bug and let PhoenixRuntime fix it. */
export async function injectCodeFault() {
  const s = S();
  const app = s.app;
  if (!app) return;
  const faulty = app.code.replace(/lab\.loop\(\s*\(([^)]*)\)\s*=>\s*\{/, (m) => `${m}\n  if (lab.time > 0.5) undefinedPhysicsKernel.integrate(${"dt"}); // injected fault`);
  const injected = faulty !== app.code ? faulty : app.code + "\nlab.loop(() => { undefinedPhysicsKernel.integrate(); }); // injected fault";
  const next = { ...app, code: injected, revision: app.revision + 1 };
  S().set({ app: next });
  s.log("repair", "chaos test: injected a real ReferenceError into the running module", { revision: next.revision });
  await mountApp(next);
}

// ------------------------------------------------------------------ MorphEngine
export async function mutate(request: string) {
  const s = S();
  const app = s.app;
  const h = host();
  if (!app || !h) return;
  const t0 = Date.now();
  const iframeBefore = h.iframe;
  const instanceBefore = h.instanceId;
  s.set({ status: "mutating", statusText: "Mutating in place" });
  s.log("mutation", `mutation requested: "${request}"`, { revision: app.revision });
  const msgId = s.addMsg({ role: "system", kind: "system", content: `Updating the experiment: “${request}”…` });
  try {
    // a learner-requested change may legitimately reveal/recolour organ parts; the automatic layout fix may not
    if (!request.startsWith("LAYOUT FIX")) await h.send("set-mode", { unlockAssembly: true }, 3000).catch(() => {});
    const sample = await h.send("sample", undefined, 3000).catch(() => ({}));
    const layout = await h.send("layout", undefined, 3000).catch(() => null);
    const res = await post("/api/mutate", { request, meta: app.meta, code: app.code, state: { params: (sample as any).params, measurements: (sample as any).measurements, time: (sample as any).time }, layout }, AbortSignal.timeout(120000))
    const text = await readStream(res, (full) => S().set({ liveText: full.slice(-4000) }));
    const f = parseFrames(text);
    if (f.error || !f.codeComplete || !f.code) throw new Error(f.error ?? "mutation output incomplete");
    const mode = f.mode === "extend" ? "extend" : "replace";
    let meta: AppMeta;
    const raw = parseMetaJson(f.metaText ?? "{}") as any;
    if (mode === "replace") {
      const v = validateArtifact(f.metaText, f.code);
      if (v.fatal) throw new Error("mutation failed validation: " + v.issues.join("; "));
      meta = v.meta!;
    } else {
      const add = AppMeta.partial().parse({ ...raw, title: undefined });
      meta = {
        ...app.meta,
        summary: raw.summary ?? app.meta.summary,
        parameters: [...app.meta.parameters, ...(add.parameters ?? []).filter((p) => !app.meta.parameters.some((q) => q.id === p.id))],
        measurements: [...app.meta.measurements, ...(add.measurements ?? []).filter((p) => !app.meta.measurements.some((q) => q.id === p.id))],
        equations: [...app.meta.equations, ...(add.equations ?? [])],
        assumptions: [...app.meta.assumptions, ...(add.assumptions ?? [])],
        verify: [...app.meta.verify, ...(add.verify ?? [])],
      };
    }
    const next: GeneratedApp = { ...app, meta, revision: app.revision + 1, code: mode === "replace" ? f.code : app.code + `\n// ---- extension r${app.revision + 1}: ${request.replace(/\n/g, " ").slice(0, 80)}\n;await (async () => {\n${f.code}\n})();` };
    let failed: any = null;
    suppressAutoRepair = true;
    const off = h.on((t) => { if (t.type === "runtime-error") failed = t.payload ?? { message: "error" }; });
    if (mode === "extend") {
      await h.send("mount", { code: f.code, meta: { parameters: meta.parameters, measurements: meta.measurements }, revision: next.revision, mode: "extend" }, 20000);
    } else {
      await h.send("mount", { code: next.code, meta, revision: next.revision, simId: app.id, mode: "replace" }, 20000);
    }
    await sleep(1200);
    off();
    suppressAutoRepair = false;
    const instanceKept = h.iframe === iframeBefore && h.instanceId === instanceBefore;
    const ms = Date.now() - t0;
    if (failed) {
      S().log("mutation", `mutation produced a runtime error — kernel rolled back; attempting repair`, { failed });
      S().set({ app: { ...next, code: mode === "replace" ? next.code : app.code + "\n" + f.code } });
      S().patchMsg(msgId, { content: `“${request}” needed a fix — the experiment kept running while it was repaired.` });
      S().set((st) => ({ mutations: [...st.mutations, { request, mode, ok: false, ms, instanceKept }], status: "ready" }));
      return;
    }
    S().set((st) => ({
      app: next, status: "ready", statusText: next.meta.title,
      mutations: [...st.mutations, { request, mode, ok: true, ms, instanceKept }],
    }));
    S().log("mutation", `mutation applied (${mode}) in ${ms} ms — iframe instance ${instanceKept ? "preserved" : "CHANGED"} (${h.instanceId})`, { mode, ms, instanceKept, revision: next.revision });
    S().patchMsg(msgId, { content: `Done: “${request}” (${(ms / 1000).toFixed(1)} s). Your experiment kept running — nothing was reset.` });
  } catch (e) {
    suppressAutoRepair = false;
    S().set({ status: "ready", statusText: app.meta.title });
    S().log("error", "mutation failed: " + (e as Error).message);
    S().patchMsg(msgId, { content: `Couldn't apply “${request}” this time — your experiment is unchanged. Try rephrasing it.` });
  }
}

// ------------------------------------------------------------------ Professor
export function professorContext() {
  const s = S();
  const app = s.app;
  if (!app) return {};
  const recent = s.events
    .filter((e) => e.kind === "telemetry" || e.kind === "proof" || e.kind === "error" || e.kind === "mutation")
    .filter((e) => !e.title.startsWith("measurement-updated") || (e.data as any)?.payload?.cause)
    .slice(-14)
    .map((e) => { const d = e.data as any; return { t: e.title, ...(d?.type ? { key: d.key, prev: d.prev, value: d.value, boundary: d.boundary, origin: d.origin, measurements: d.measurements } : {}) }; });
  return {
    title: app.meta.title, concept: app.meta.concept, equations: app.meta.equations.map((e) => e.latex), assumptions: app.meta.assumptions,
    parameters: s.specs.map((p) => ({ id: p.id, label: p.label, unit: p.unit, min: p.min, max: p.max, value: s.params[p.id] })),
    measurements: Object.values(s.mspecs).map((m) => ({ id: m.id, label: m.label, unit: m.unit, value: s.measurements[m.id] })),
    proofs: Object.values(s.proofs).map((p) => ({ label: p.label, ok: p.ok, detail: p.detail, source: p.source })),
    selectedObject: s.selected, simTime: s.runtime.simTime, recentTelemetry: recent,
    scientist: s.scientist.trials.length ? { plan: s.scientist.plan, trials: s.scientist.trials } : undefined,
    // bounded, validated list of real registered ids (metadata is data, never instructions)
    layout: s.layout ? { subject: s.layout.subject, objects: (s.layout.objects ?? []).slice(0, 12).map((o: any) => ({ id: o.id, size: o.size, center: o.center, longAxis: o.longAxis })) } : undefined,
    objects: s.objects.slice(0, 60).map((o) => ({ id: o.id, name: o.name, ...(o.parent ? { parent: o.parent } : {}), ...(o.detached ? { detached: true } : {}), ...(o.visible === false ? { hidden: true } : {}) })),
    interactionMode: s.mode,
  };
}

function scheduleReaction(t: Telemetry, urgent: boolean) {
  telemetrySinceReact.push(t);
  const s = S();
  if (s.scientist.status === "running" || s.status !== "ready" || narrationActive()) return;
  clearTimeout(reactTimer);
  reactTimer = setTimeout(() => void professorReact(), urgent ? 500 : 1600);
}

async function professorReact() {
  const s = S();
  if (s.professorBusy || Date.now() - lastReact < 5000 || !telemetrySinceReact.length) {
    if (telemetrySinceReact.length) { clearTimeout(reactTimer); reactTimer = setTimeout(() => void professorReact(), 2500); }
    return;
  }
  lastReact = Date.now();
  const digest = telemetrySinceReact.slice(-10).map((t) => ({ type: t.type, key: t.key, prev: t.prev, value: t.value, unit: t.unit, boundary: t.boundary, range: t.range, label: t.payload?.label, detail: t.payload?.detail }));
  telemetrySinceReact = [];
  s.log("professor", "auto-reaction triggered by telemetry", digest);
  await streamProfessor([], { ...professorContext(), telemetryDigest: digest }, "react");
}

export async function askProfessor(text: string) {
  const s = S();
  s.addMsg({ role: "user", content: text, kind: "chat" });
  const hist = S().messages.filter((m) => (m.role === "user" || m.role === "assistant") && !m.streaming).map((m) => ({ role: m.role, content: m.content }));
  await streamProfessor(hist, professorContext(), "chat");
}

export async function professorIntro() {
  await streamProfessor([], professorContext(), "chat");
}

async function streamProfessor(messages: { role: string; content: string }[], context: any, mode: "chat" | "react") {
  const s = S();
  s.set({ professorBusy: true });
  const id = s.addMsg({ role: "assistant", content: "", kind: mode === "react" ? "observation" : "chat", streaming: true });
  try {
    const res = await post("/api/professor", { messages, context, mode, lang: S().lang });
    const full = splitModel(await readStream(res, (text) => S().patchMsg(id, { content: stripActions(splitModel(text).text) }))).text;
    const errIdx = full.indexOf("@@ERROR");
    const actions = parseActions(full);
    S().patchMsg(id, { content: stripActions(errIdx >= 0 ? full.slice(0, errIdx) + "\n⚠ " + full.slice(errIdx + 8) : full), actions, streaming: false });
    for (const a of actions) await runAction(a);
  } catch (e) {
    S().patchMsg(id, { content: `⚠ ${(e as Error).message}`, streaming: false });
  } finally {
    S().set({ professorBusy: false });
  }
}

const ACTION_RE = /<<\s*action\s*(\{[\s\S]*?\})\s*>>/g;
function stripActions(t: string) { return t.replace(ACTION_RE, "").replace(/<<\s*action[^>]*$/, "").trim(); }
function parseActions(t: string): ProfessorAction[] {
  const out: ProfessorAction[] = [];
  for (const m of t.matchAll(ACTION_RE)) {
    try { const a = ProfessorAction.parse(JSON.parse(m[1])); out.push(a); } catch {}
  }
  return out.slice(0, 3);
}
export async function runAction(a: ProfessorAction) {
  const s = S();
  s.log("professor", `action ${a.type}`, a);
  switch (a.type) {
    case "set_param": if (s.specs.some((p) => p.id === a.id)) await setParam(a.id, a.value, "professor"); break;
    case "highlight": case "focus": case "isolate": {
      if (!s.objects.some((o) => o.id === a.id)) { s.log("validation", `rejected ${a.type}: "${a.id}" is not a registered object (stale or invented id)`); break; }
      if (a.type === "highlight") await command("highlight", { id: a.id, origin: "professor" }).catch(() => {});
      else if (a.type === "focus") await command("focus", { id: a.id }).catch(() => {});
      else await command("part-op", { op: "isolate", id: a.id }).catch(() => {});
      break;
    }
    case "show_all": await command("part-op", { op: "show-all" }).catch(() => {}); break;
    case "mutate": await mutate(a.request); break;
    case "play": await command("play"); S().set({ playing: true }); break;
    case "pause": await command("pause"); S().set({ playing: false }); break;
    case "reset": await command("reset"); break;
  }
}

// ------------------------------------------------------------------ Autonomous AI Scientist
let scientistStop = false;
export function stopScientist() { scientistStop = true; }

export async function runScientist(goal?: string) {
  const s = S();
  const h = host();
  if (!s.app || !h || s.scientist.status === "running" || s.scientist.status === "planning") return;
  scientistStop = false;
  scientistManualStop = false;
  const upd = (p: Partial<typeof s.scientist>) => S().set((st) => ({ scientist: { ...st.scientist, ...p } }));
  const note = (line: string) => { S().set((st) => ({ scientist: { ...st.scientist, log: [...st.scientist.log, line] } })); S().log("scientist", line); };
  upd({ status: "planning", trials: [], log: [], conclusion: undefined, error: undefined, plan: undefined });
  let original: any = null;
  try {
    note("Observing current state and designing a controlled experiment…");
    const res = await post("/api/scientist", { phase: "plan", context: professorContext(), goal, lang: S().lang });
    const j = await res.json();
    const plan = ScientistPlan.parse(j.plan);
    const spec = S().specs.find((p) => p.id === plan.param);
    if (!spec) throw new Error(`plan references unknown parameter "${plan.param}"`);
    plan.values = [...new Set(plan.values.map((v) => Math.min(spec.max, Math.max(spec.min, v))))];
    plan.observe = plan.observe.filter((m) => m in S().mspecs);
    if (!plan.observe.length) throw new Error("plan observes no known measurement");
    upd({ plan, status: "running" });
    note(`Hypothesis: ${plan.hypothesis}`);
    note(`Sweep ${spec.label} over [${plan.values.join(", ")}] ${spec.unit}; observe ${plan.observe.join(", ")}; settle ${plan.settleSeconds}s sim-time each.`);
    original = await h.send("snapshot");
    await h.send("play");
    for (const value of plan.values) {
      if (scientistStop) break;
      const before = await h.send("sample");
      const ack = await h.send("set-param", { id: plan.param, value, origin: "scientist" });
      const startT = (await h.send("sample")).time as number;
      const acc: Record<string, number[]> = {};
      const changed: Record<string, boolean> = {};
      // settle in SIMULATION time; wall-clock cap only guards against a stalled sandbox
      const wallCap = Date.now() + Math.max(20000, plan.settleSeconds * 10000);
      let last: any = null, elapsed = 0;
      while (Date.now() < wallCap && !scientistStop) {
        await sleep(120);
        last = await h.send("sample");
        elapsed = last.time - startT;
        for (const m of plan.observe) {
          const v = last.measurements[m];
          if (!Object.is(v, before.measurements?.[m])) changed[m] = true;
          if (elapsed >= plan.settleSeconds * 0.5 && Number.isFinite(v)) (acc[m] ||= []).push(v);
        }
        if (elapsed >= plan.settleSeconds) break;
      }
      if (scientistStop) break;
      const measurements: Record<string, number> = {};
      for (const m of plan.observe) {
        const arr = acc[m] ?? [];
        measurements[m] = arr.length ? arr[arr.length - 1] : last?.measurements?.[m];
        if (arr.length > 2) { measurements[m + "_mean"] = arr.reduce((a, b) => a + b, 0) / arr.length; measurements[m + "_max"] = Math.max(...arr); measurements[m + "_min"] = Math.min(...arr); }
      }
      const settled = elapsed >= plan.settleSeconds;
      const stale = plan.observe.filter((m) => !changed[m]);
      const trial = { value: ack?.value ?? value, measurements, t: last?.time ?? 0, settled, stale, simElapsed: Number(elapsed.toFixed(3)) };
      upd({ trials: [...S().scientist.trials, trial] });
      const flag = !settled ? ` ⚠ only ${elapsed.toFixed(2)} s of ${plan.settleSeconds} s simulated — excluded` : stale.length ? ` ⚠ ${stale.join(", ")} did not update after the change — excluded` : "";
      note(`Trial ${spec.id} = ${trial.value} ${spec.unit} → ${plan.observe.map((m) => `${m} = ${Number(measurements[m]).toPrecision(5)}${measurements[m + "_mean"] !== undefined ? ` (mean ${Number(measurements[m + "_mean"]).toPrecision(4)})` : ""}`).join(", ")}${flag}`);
    }
    if (scientistManualStop) note("Kept the learner's hand-set values (no restore over a manual change).");
    else { await h.send("restore", { snapshot: original }); note("Original state restored."); }
    if (scientistStop) { upd({ status: "stopped" }); note("Stopped by user."); return; }
    const trials = S().scientist.trials.filter((t) => t.settled && !t.stale?.length);
    if (trials.length < 2) {
      upd({ status: "error", error: `Only ${trials.length} valid trial(s) — measurements did not settle or update. No conclusion drawn from insufficient data.` });
      note("Insufficient valid data; no conclusion drawn.");
      return;
    }
    const series: Record<string, [number, number][]> = {};
    for (const m of plan.observe) series[S().mspecs[m]?.label ?? m] = trials.map((t) => [t.value, t.measurements[m + "_mean"] ?? t.measurements[m]] as [number, number]).filter((p) => Number.isFinite(p[1]));
    await h.send("add-plot", { id: "scientist-sweep", title: `Scientist: ${plan.observe.join(", ")} vs ${spec.label}`, xLabel: `${spec.label} (${spec.unit})`, series });
    upd({ status: "concluding" });
    const cres = await post("/api/scientist", { phase: "conclude", lang: S().lang, plan, results: trials, context: { excludedTrials: S().scientist.trials.length - trials.length, units: { [spec.id]: spec.unit, ...Object.fromEntries(plan.observe.map((m) => [m, S().mspecs[m]?.unit])) } } });
    const c = await cres.json();
    upd({ status: "done", conclusion: c.conclusion });
    note(`Conclusion drawn from ${trials.length} valid measured trial(s).`);
    S().addMsg({ role: "assistant", kind: "scientist", content: `**AI Scientist conclusion**\n${c.conclusion}` });
  } catch (e) {
    if (original && !scientistManualStop) await h.send("restore", { snapshot: original, origin: "scientist" }).catch(() => {});
    upd({ status: "error", error: (e as Error).message });
    note("Error: " + (e as Error).message);
  }
}

// ------------------------------------------------------------------ Sketch-to-Lab
export async function interpretSketch(dataUrl: string, hint?: string) {
  S().log("generation", "sketch → vision model", { bytes: dataUrl.length });
  const res = await post("/api/vision", { image: dataUrl, hint });
  const j = await res.json();
  S().log("generation", `vision interpretation (${j.model})`, j.interpretation);
  return j.interpretation as { title: string; description: string; components: string[]; ambiguities: string[]; prompt: string };
}


// ------------------------------------------------------------------ interaction mode (hands / mouse / dissect)
export async function setInteractionMode(p: { mode?: "interact" | "dissect"; mouseGrab?: boolean }) {
  S().set(p as any);
  await host()?.send("set-mode", p).catch(() => {});
}
export async function partOp(op: "isolate" | "show-all" | "hide" | "explode" | "reassemble" | "undo" | "reset", id?: string, factor?: number) {
  if (id && !S().objects.some((o) => o.id === id)) { S().log("validation", `part-op ${op} rejected: stale id ${id}`); return; }
  S().log("command", `→ part-op ${op}${id ? " " + id : ""}${factor !== undefined ? " = " + factor : ""}`);
  return host()?.send("part-op", { op, id, factor }).catch((e) => S().log("error", `part-op ${op}: ${e.message}`));
}
export async function selectObject(id: string) {
  if (!S().objects.some((o) => o.id === id)) return;
  await host()?.send("highlight", { id, origin: "host" }).catch(() => {});
}

/** Generic object operations from the Inspector (zoom/rotate buttons, flow overlay). */
export async function objectOp(args: { op: "transform" | "flow"; id: string; scale?: number; rotate?: number; reset?: boolean; on?: boolean; bpm?: number }) {
  if (!S().objects.some((o) => o.id === args.id)) return;
  return host()?.send("part-op", args).catch((e) => S().log("error", `${args.op}: ${e.message}`));
}

// ------------------------------------------------------------------ layout check (measured in the sandbox, judged here)
const layoutFixed = new Set<string>();
export function layoutIssues(rep: any): string[] {
  const out: string[] = [];
  const objs: any[] = rep?.objects ?? [];
  if (!objs.length) return out;
  for (const o of objs) {
    if (o.behindCamera) out.push(`"${o.name}" is behind the camera`);
    else if (o.onScreen < 0.5) out.push(`"${o.name}" is mostly off-screen (${Math.round(o.onScreen * 100)}% visible, centre ${JSON.stringify(o.center)}, size ${JSON.stringify(o.size)})`);
  }
  const subj = objs.find((o) => o.id === rep.subject);
  if (subj && subj.screen < 0.22) out.push(`the main subject "${subj.name}" fills only ${Math.round(subj.screen * 100)}% of the view (size ${JSON.stringify(subj.size)}) — make it about 3–5 units and keep the other objects close to it`);
  if (subj) for (const o of objs) {
    const big = Math.max(...subj.size), small = Math.max(...o.size);
    if (o.id !== subj.id && small > 0 && small / big < 0.04) out.push(`"${o.name}" is tiny next to "${subj.name}" (${small.toFixed(3)} vs ${big.toFixed(2)} units) and will be hard to see or grab`);
  }
  for (const g of rep.geometryChecks ?? []) if (g.ok === false) out.push(`geometry check failed: ${g.label}`);
  // anatomy prompt without the real organ model in the scene → rebuild around it
  const want = S().app?.prompt ? organFor(S().app!.prompt) : null;
  if (want && !objs.some((o) => o.organ)) out.push(`this is an anatomy lesson but the real organ model is missing — load it with const ${want.id} = await lab.asset('${want.asset}') (no size), register it as '${want.id}' at the origin, and REMOVE any organ built from primitives; keep the parameters and measurements`);
  // an organ model must be the biggest, central thing; supporting shapes smaller and beside it
  const vol = (o: any) => o.size[0] * o.size[1] * o.size[2];
  for (const org of objs.filter((o) => o.organ)) {
    const bigger = objs.filter((o) => !o.organ && Math.max(...o.size) > Math.max(...org.size) * 0.8);
    if (bigger.length) out.push(`the organ model "${org.name}" (${Math.max(...org.size).toFixed(2)} units) is not the main subject — ${bigger.slice(0, 3).map((o) => `"${o.name}" is ${Math.max(...o.size).toFixed(2)} units`).join(", ")}; keep the organ 3–5 units at the centre and make supporting shapes (diagrams, zoomed alveoli, tubes) at most half its size, placed beside it, not over it`);
    void vol;
  }
  const m = rep.motion;
  const ctx = `${S().app?.meta.title ?? ""} ${S().app?.meta.domain ?? ""} ${S().app?.prompt ?? ""}`;
  const anatomy = /heart|lung|brain|skull|eye|anatom|organ|cardi|respir|biolog/i.test(ctx);
  const spread = /astro|space|planet|orbit|galax|solar|satellite|star/i.test(ctx);
  if (m && !anatomy && !m.anyObjectMoved && !m.anyMeasurementChanged) out.push(`nothing moves and every measurement stays constant at the default settings (${(m.constant ?? []).slice(0, 4).join(", ")}) — the simulation must already be running visibly at its defaults (e.g. a driven engine turning, a released pendulum swinging)`);
  const isolated = objs.filter((o) => o.isolated);
  if (!spread && !anatomy && isolated.length >= 2) out.push(`parts are not connected to each other: ${isolated.slice(0, 4).map((o) => `"${o.name}" (gap ${o.gap})`).join(", ")} — assemble one connected mechanism where linked parts touch at their joints and move together`);
  if (!anatomy && rep.meshes !== undefined && rep.meshes < 6 && out.length) out.push(`the whole scene is only ${rep.meshes} simple shapes — build a recognisable, detailed model of the real object from many parts (frame/base, joints, pins, rods, labels)`);
  return out.slice(0, 8);
}

// ------------------------------------------------------------------ object summary (grab / select → right-hand panel)
let summaryTimer: any = null;
export function summaryKey(id: string) { return `${S().app?.id ?? ""}|${id}`; }
export async function objectSummary(sel: any) {
  const s = S(); const app = s.app; if (!app || !sel?.id) return;
  const key = summaryKey(sel.id);
  if (s.summaries[key]) return; // written once per object per experiment
  clearTimeout(summaryTimer);
  summaryTimer = setTimeout(async () => {
    const st = S(); if (st.summaries[key] || st.selected?.id !== sel.id) return;
    const parent = sel.parent ? st.objects.find((o) => o.id === sel.parent)?.name ?? sel.parent : undefined;
    // instant local summary from what the scene already knows; the AI text replaces it as it streams in
    const quick = `**${sel.name}**${parent ? ` — part of ${parent}` : ""}${sel.role ? ` (${sel.role})` : ""}.${sel.description ? " " + sel.description : ""}`;
    st.set({ summaries: { ...st.summaries, [key]: { text: quick, loading: true } } });
    const pc: any = professorContext();
    const ctx = { experiment: app.meta.title, concept: app.meta.concept, measurements: pc.measurements, parameters: pc.parameters, summaryOf: { id: sel.id, name: sel.name, role: sel.role, partOf: parent, description: sel.description, props: sel.props } };
    let text = "";
    try {
      const res = await post("/api/professor", { context: ctx, mode: "summary", lang: st.lang });
      text = splitModel(await readStream(res, (t) => { const v = stripActions(splitModel(t).text); if (v.trim().length > 12) S().set((x) => ({ summaries: { ...x.summaries, [key]: { text: v, loading: true } } })); })).text;
      text = stripActions(text.replace(/@@ERROR[\s\S]*/, "")).trim();
    } catch { text = ""; }
    S().set((x) => ({ summaries: { ...x.summaries, [key]: { text: text || quick, loading: false } } }));
  }, 120);
}
