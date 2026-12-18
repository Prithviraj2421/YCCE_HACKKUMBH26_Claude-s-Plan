"use client";
import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { X, Bug, Activity, Code2, Database, Timer, GitBranch, Wrench, FlaskConical, Search, Zap, Cpu, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { useAITrace } from "@/lib/aitrace";
import { useLab, type XKind } from "@/lib/store";
import { injectCodeFault, repair } from "@/lib/orchestrator";

const KIND_COLOR: Record<XKind, string> = {
  telemetry: "text-cyan", command: "text-violet", generation: "text-sky-300", mutation: "text-fuchsia-300", repair: "text-amber",
  scientist: "text-emerald-300", professor: "text-indigo-300", error: "text-red-400", timing: "text-lime-300", validation: "text-teal-300", proof: "text-emerald-400",
};
type View = "models" | "events" | "source" | "state" | "timing" | "mutations";

const redact = (v: unknown) => JSON.stringify(v, (k, x) => (/key|token|secret|authorization/i.test(k) ? "[REDACTED]" : x), 2);

export function XRay() {
  const open = useLab((s) => s.xrayOpen);
  const set = useLab((s) => s.set);
  const [view, setView] = useState<View>("models");
  if (!open) return null;
  const views: [View, string, any][] = [["models", "Models at work", Cpu], ["events", "Event stream", Activity], ["source", "Generated source", Code2], ["state", "Scientific state", Database], ["timing", "Timing & model", Timer], ["mutations", "Mutations & repairs", GitBranch]];
  return (
    <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="absolute inset-x-3 bottom-3 top-14 z-40 flex flex-col overflow-hidden rounded-xl border border-violet/40 bg-deep/97 shadow-2xl shadow-black/60 backdrop-blur" data-testid="xray">
      <div className="flex items-center gap-1 border-b border-line px-3 py-2">
        <Bug className="mr-1 size-4 text-violet" />
        <span className="mr-3 font-heading text-sm font-semibold tracking-wide">AI X-Ray</span>
        {views.map(([id, label, Icon]) => (
          <button key={id} onClick={() => setView(id)} className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] ${view === id ? "bg-violet/20 text-ink" : "text-slate2 hover:text-ink"}`}><Icon className="size-3.5" />{label}</button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          <button onClick={() => injectCodeFault()} className="flex items-center gap-1 rounded-md border border-amber/40 px-2 py-1 text-[11px] text-amber hover:bg-amber/10" title="Corrupts the running module with a real bug so PhoenixRuntime must detect and repair it"><Zap className="size-3.5" />Chaos: inject code fault</button>
          <button onClick={() => set({ xrayOpen: false })} className="rounded p-1 text-slate2 hover:text-ink"><X className="size-4" /></button>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {view === "models" && <Models />}
        {view === "events" && <Events />}
        {view === "source" && <Source />}
        {view === "state" && <StateView />}
        {view === "timing" && <TimingView />}
        {view === "mutations" && <Mutations />}
      </div>
    </motion.div>
  );
}

const PROVIDER_COLOR: Record<string, string> = { gemini: "text-sky-300 border-sky-400/40", groq: "text-orange-300 border-orange-400/40", openrouter: "text-fuchsia-300 border-fuchsia-400/40", cerebras: "text-emerald-300 border-emerald-400/40", ollama: "text-lime-300 border-lime-400/40", mistral: "text-amber border-amber/40" };

/** Live view of which AI model is doing which task — from real responses (model ids come from the server). */
function Models() {
  const calls = useAITrace((s) => s.calls);
  const [, tick] = useState(0);
  const running = calls.filter((c) => c.status === "running");
  useEffect(() => { if (!running.length) return; const t = setInterval(() => tick((x) => x + 1), 250); return () => clearInterval(t); }, [running.length]);
  const byModel = new Map<string, { n: number; ok: number; ms: number; tasks: Set<string> }>();
  for (const c of calls) {
    if (!c.model || c.status === "running") continue;
    const r = byModel.get(c.model) ?? { n: 0, ok: 0, ms: 0, tasks: new Set<string>() };
    r.n++; if (c.status === "ok") r.ok++; r.ms += c.ms ?? 0; r.tasks.add(c.task); byModel.set(c.model, r);
  }
  const list = calls.slice(-120).reverse();
  return (
    <div className="grid h-full grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="nl-mono min-h-0 overflow-auto border-r border-line text-[11px]" data-testid="xray-models">
        {list.length === 0 && <p className="p-4 text-xs text-slate2">No AI calls yet — generate an experiment, ask the Professor, take the quiz… every model call appears here live.</p>}
        {list.map((c) => {
          const pc = PROVIDER_COLOR[c.provider ?? ""] ?? "text-slate2 border-line";
          const ms = c.ms ?? Date.now() - c.started;
          return (
            <div key={c.id} className={`flex items-start gap-2 border-b border-line/30 px-3 py-1.5 ${c.status === "running" ? "bg-violet/5" : ""}`}>
              {c.status === "running" ? <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin text-violet" /> : c.status === "ok" ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-400" /> : <XCircle className="mt-0.5 size-3.5 shrink-0 text-red-400" />}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-ink">{c.task}</span>
                  {c.model ? <span className={`rounded border px-1.5 py-px text-[10px] ${pc}`}>{c.model}</span> : c.status === "running" ? <span className="text-[10px] text-slate2">waiting for model…</span> : null}
                </div>
                {c.detail && <div className="truncate text-slate2/80">“{c.detail}”</div>}
                {c.note && <div className={c.status === "error" ? "text-amber" : "text-slate2"}>{c.note}</div>}
              </div>
              <span className={`shrink-0 ${c.status === "running" ? "text-violet" : "text-slate2"}`}>{(ms / 1000).toFixed(1)} s</span>
            </div>
          );
        })}
      </div>
      <div className="min-h-0 overflow-auto p-3 text-xs">
        <h4 className="mb-2 text-[10px] uppercase tracking-widest text-slate2">Now working</h4>
        {running.length === 0 ? <p className="mb-4 text-slate2">All models idle.</p> : running.map((c) => <div key={c.id} className="nl-mono mb-1 text-[11px] text-violet">● {c.model ?? "…"} — {c.task}</div>)}
        <h4 className="mb-2 mt-3 text-[10px] uppercase tracking-widest text-slate2">Models this session</h4>
        <table className="nl-mono w-full text-[11px]"><tbody>
          {[...byModel.entries()].map(([m, r]) => (
            <tr key={m} className="align-top"><td className={`py-1 pr-2 ${(PROVIDER_COLOR[m.split("/")[0]] ?? "text-ink").split(" ")[0]}`}>{m}</td><td className="py-1 pr-2 text-slate2">{r.n} call{r.n > 1 ? "s" : ""} · {r.ok} ok · avg {(r.ms / r.n / 1000).toFixed(1)} s<div className="text-slate2/70">{[...r.tasks].join(" · ")}</div></td></tr>
          ))}
        </tbody></table>
      </div>
    </div>
  );
}

function Events() {
  const events = useLab((s) => s.events);
  const [q, setQ] = useState("");
  const [kinds, setKinds] = useState<Set<XKind>>(new Set());
  const [sel, setSel] = useState<number | null>(null);
  const list = useMemo(() => events.filter((e) => (!kinds.size || kinds.has(e.kind)) && (!q || e.title.toLowerCase().includes(q.toLowerCase()))).slice(-400).reverse(), [events, q, kinds]);
  const selected = events.find((e) => e.id === sel);
  return (
    <div className="grid h-full grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="flex min-h-0 flex-col border-r border-line">
        <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
          <Search className="size-3.5 text-slate2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="filter…" className="w-32 bg-transparent text-[11px] outline-none" />
          {(Object.keys(KIND_COLOR) as XKind[]).map((k) => (
            <button key={k} onClick={() => setKinds((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; })} className={`rounded px-1.5 py-0.5 text-[10px] ${kinds.has(k) ? "bg-line text-ink" : KIND_COLOR[k] + " opacity-70 hover:opacity-100"}`}>{k}</button>
          ))}
          <span className="nl-mono ml-auto text-[10px] text-slate2">{events.length} events</span>
        </div>
        <div className="nl-mono min-h-0 flex-1 overflow-auto text-[11px]" data-testid="xray-events">
          {list.map((e) => (
            <button key={e.id} onClick={() => setSel(e.id)} className={`flex w-full gap-2 border-b border-line/30 px-2 py-1 text-left hover:bg-panel ${sel === e.id ? "bg-panel" : ""}`}>
              <span className="shrink-0 text-slate2/70">{new Date(e.ts).toLocaleTimeString([], { hour12: false })}.{String(e.ts % 1000).padStart(3, "0")}</span>
              <span className={`w-20 shrink-0 ${KIND_COLOR[e.kind]}`}>{e.kind}</span>
              <span className="truncate text-ink/90">{e.title}</span>
            </button>
          ))}
        </div>
      </div>
      <pre className="nl-mono min-h-0 overflow-auto whitespace-pre-wrap break-all p-3 text-[11px] text-cyan/90">{selected ? redact(selected.data ?? null) : "Select an event to inspect its exact payload (IDs, previous/current values, units, ranges, boundary flags, measurements)."}</pre>
    </div>
  );
}

function Source() {
  const app = useLab((s) => s.app);
  if (!app) return <div className="p-4 text-xs text-slate2">No generated module yet.</div>;
  return (
    <div className="grid h-full grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <pre className="nl-mono min-h-0 overflow-auto border-r border-line p-3 text-[11px] leading-relaxed text-ink/90" data-testid="xray-source">
        {app.code.split("\n").map((l, i) => <div key={i}><span className="mr-3 inline-block w-8 select-none text-right text-slate2/50">{i + 1}</span>{l}</div>)}
      </pre>
      <pre className="nl-mono min-h-0 overflow-auto p-3 text-[11px] text-violet/90">{redact(app.meta)}</pre>
    </div>
  );
}

function StateView() {
  const s = useLab();
  return (
    <div className="grid h-full grid-cols-3 divide-x divide-line">
      <pre className="nl-mono overflow-auto p-3 text-[11px] text-cyan/90">{"// parameters\n" + redact(s.params)}</pre>
      <pre className="nl-mono overflow-auto p-3 text-[11px] text-cyan/90">{"// measurements\n" + redact(s.measurements)}</pre>
      <pre className="nl-mono overflow-auto p-3 text-[11px] text-emerald-300/90">{"// validation\n" + redact(Object.values(s.proofs))}</pre>
    </div>
  );
}

function TimingView() {
  const t = useLab((s) => s.timings);
  const app = useLab((s) => s.app);
  const rt = useLab((s) => s.runtime);
  const d = (x?: number) => (x && t.submit ? `${((x - t.submit) / 1000).toFixed(2)} s` : "—");
  const rows: [string, string][] = [
    ["Model", app?.model ?? "—"], ["Revision", String(app?.revision ?? "—")], ["Sandbox instance", rt.instanceId || "—"],
    ["First token", d(t.firstToken)], ["Scientific model (META)", d(t.metaReady)], ["Code complete", d(t.codeComplete)], ["Module mounted", d(t.mounted)], ["Time-to-Interactive-Canvas", d(t.interactive)],
    ["Runtime FPS", String(rt.fps)], ["Frame cost", `${rt.frameMs.toFixed(2)} ms`], ["Last heartbeat", rt.lastBeat ? `${((Date.now() - rt.lastBeat) / 1000).toFixed(1)} s ago` : "—"],
  ];
  return (
    <table className="nl-mono m-4 text-[12px]">
      <tbody>{rows.map(([k, v]) => <tr key={k}><td className="py-1 pr-8 text-slate2">{k}</td><td className={k.startsWith("Time-to") ? "text-lime-300" : "text-ink"}>{v}</td></tr>)}</tbody>
    </table>
  );
}

function Mutations() {
  const muts = useLab((s) => s.mutations);
  const rep = useLab((s) => s.repairs);
  const err = useLab((s) => s.lastError);
  const events = useLab((s) => s.events);
  const sci = events.filter((e) => e.kind === "scientist" || e.kind === "repair").slice(-40);
  return (
    <div className="grid h-full grid-cols-2 divide-x divide-line">
      <div className="overflow-auto p-3 text-xs">
        <h4 className="mb-2 text-[10px] uppercase tracking-widest text-slate2">MorphEngine mutations</h4>
        {muts.length === 0 && <p className="text-slate2">None yet.</p>}
        {muts.map((m, i) => (
          <div key={i} className="nl-mono mb-1.5 rounded border border-line/60 p-2 text-[11px]">
            <div className="text-ink">“{m.request}”</div>
            <div className="text-slate2">mode {m.mode} · {(m.ms / 1000).toFixed(1)} s · {m.ok ? <span className="text-emerald-300">applied</span> : <span className="text-amber">error → repair</span>} · iframe {m.instanceKept ? <span className="text-emerald-300">preserved</span> : <span className="text-red-300">replaced</span>}</div>
          </div>
        ))}
        <h4 className="mb-2 mt-4 text-[10px] uppercase tracking-widest text-slate2">PhoenixRuntime</h4>
        <div className="nl-mono text-[11px] text-ink">repairs attempted {rep.attempted} · succeeded {rep.succeeded}</div>
        {err && <button onClick={() => repair({ message: err, stage: "frame" }, true)} className="mt-2 flex items-center gap-1 rounded border border-amber/40 px-2 py-1 text-[11px] text-amber"><Wrench className="size-3.5" />Repair again (manual)</button>}
      </div>
      <div className="nl-mono overflow-auto p-3 text-[11px]">
        <h4 className="mb-2 flex items-center gap-1 text-[10px] uppercase tracking-widest text-slate2"><FlaskConical className="size-3" />Repair & Scientist log</h4>
        {sci.map((e) => <div key={e.id} className={KIND_COLOR[e.kind]}>› {e.title}</div>)}
      </div>
    </div>
  );
}
