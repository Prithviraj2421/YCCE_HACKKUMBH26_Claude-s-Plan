"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Gauge, Scan, ShieldCheck, ShieldAlert, ShieldQuestion } from "lucide-react";
import { useLab } from "@/lib/store";
import { command, setParam, mutate } from "@/lib/orchestrator";
import { fmt } from "@/lib/proof";
import type { ParamSpec } from "@/lib/contracts";
import { Tex } from "./RichText";

export function ControlDeck() {
  const specs = useLab((s) => s.specs);
  const app = useLab((s) => s.app);
  return (
    <div className="flex h-full min-h-0 flex-col bg-deep" data-testid="control-deck">
      <Transport />
      <div className="grid min-h-0 flex-1 grid-cols-1 divide-line overflow-auto md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:divide-x xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,0.9fr)]">
        <section className="min-h-0 overflow-auto p-3">
          <div className="mb-2 flex items-center gap-2"><h3 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate2">Parameters</h3>{app && <AddParam />}</div>
          {specs.length === 0 && <p className="text-xs text-slate2">Parameters appear as soon as the scientific model is generated.</p>}
          <div className="grid grid-cols-1 gap-x-5 gap-y-2.5 xl:grid-cols-2">
            {specs.map((p) => <ParamControl key={p.id} spec={p} />)}
          </div>
        </section>
        <section className="min-h-0 overflow-auto p-3">
          <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate2">Measurements</h3>
          <Measurements />
        </section>
        <section className="min-h-0 overflow-auto p-3">
          <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate2">Model equations</h3>
          <div className="space-y-2">
            {app?.meta.equations.map((e, i) => (
              <div key={i} className="rounded-md border border-line/60 bg-panel/60 px-2 py-1.5">
                {e.label && <div className="text-[10px] text-slate2">{e.label}</div>}
                <div className="overflow-x-auto text-[13px] text-ink"><Tex latex={e.latex} /></div>
              </div>
            ))}
          </div>
          <ProofSummary />
        </section>
      </div>
    </div>
  );
}

function Transport() {
  const playing = useLab((s) => s.playing);
  const speed = useLab((s) => s.speed);
  const rt = useLab((s) => s.runtime);
  const set = useLab((s) => s.set);
  const has = useLab((s) => !!s.app);
  return (
    <div className="flex items-center gap-2 border-b border-line px-3 py-1.5">
      <button disabled={!has} data-testid="play-toggle" onClick={async () => { await command(playing ? "pause" : "play"); set({ playing: !playing }); }} className="flex size-7 items-center justify-center rounded-md border border-line text-cyan hover:border-cyan disabled:opacity-40" title={playing ? "Pause" : "Play"}>
        {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
      </button>
      <button disabled={!has} onClick={() => command("reset")} className="flex size-7 items-center justify-center rounded-md border border-line text-slate2 hover:border-cyan hover:text-cyan disabled:opacity-40" title="Reset simulation">
        <RotateCcw className="size-3.5" />
      </button>
      <button disabled={!has} onClick={() => command("fit")} className="flex size-7 items-center justify-center rounded-md border border-line text-slate2 hover:border-cyan hover:text-cyan disabled:opacity-40" title="Fit view to the experiment" data-testid="fit-view">
        <Scan className="size-3.5" />
      </button>
      <div className="ml-1 flex items-center gap-1 text-[11px] text-slate2">
        <Gauge className="size-3.5" />
        {[0.25, 0.5, 1, 2, 4].map((v) => (
          <button key={v} disabled={!has} onClick={async () => { await command("speed", { speed: v }); set({ speed: v }); }} className={`nl-mono rounded px-1.5 py-0.5 ${speed === v ? "bg-cyan/15 text-cyan" : "hover:text-ink"}`}>{v}×</button>
        ))}
      </div>
      <div className="nl-mono ml-auto flex items-center gap-4 text-[11px] text-slate2">
        <span>t = <span className="text-ink">{rt.simTime.toFixed(2)}</span> s</span>
        <span>{rt.fps} fps</span>
        <span>frame {rt.frameMs.toFixed(1)} ms</span>
      </div>
    </div>
  );
}

function ParamControl({ spec }: { spec: ParamSpec }) {
  const value = useLab((s) => s.params[spec.id] ?? spec.default);
  const explaining = useLab((s) => s.narration.currentParam === spec.id);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (explaining) boxRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [explaining]);
  const [local, setLocal] = useState<number>(value);
  const [text, setText] = useState(String(value));
  const dragging = useRef(false);
  useEffect(() => { if (!dragging.current) { setLocal(value); setText(String(Number(value.toPrecision(8)))); } }, [value]);
  const step = spec.step ?? (spec.kind === "integer" ? 1 : (spec.max - spec.min) / 200);
  const pct = ((local - spec.min) / (spec.max - spec.min)) * 100;
  const atBound = local <= spec.min || local >= spec.max;
  const commit = (v: number) => { if (Number.isFinite(v)) void setParam(spec.id, v); };
  if (spec.kind === "toggle") {
    return (
      <label className="flex items-center justify-between gap-2 text-xs">
        <span className="text-ink">{spec.label}</span>
        <button onClick={() => commit(value ? 0 : 1)} className={`rounded-md border px-2 py-0.5 nl-mono text-[11px] ${value ? "border-amber text-amber" : "border-line text-slate2"}`}>{value ? "ON" : "OFF"}</button>
      </label>
    );
  }
  return (
    <div ref={boxRef} data-explaining={explaining || undefined} className={`group relative origin-left rounded-lg px-1.5 py-1 transition-all duration-500 ${explaining ? "z-10 scale-[1.12] bg-amber/10 ring-2 ring-amber/70 shadow-[0_0_24px_-4px_rgba(255,180,84,0.6)]" : "scale-100"}`} title={spec.description}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <span className="min-w-0 flex-1 text-xs font-medium leading-tight text-ink">{spec.label}</span>
        <span className="flex shrink-0 items-center gap-1">
          <input
            data-testid={`param-input-${spec.id}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") commit(Number(text)); }}
            onBlur={() => commit(Number(text))}
            className={`nl-mono w-20 rounded border bg-void px-1.5 py-0.5 text-right text-[11px] outline-none focus:border-cyan ${atBound ? "border-amber/70 text-amber" : "border-line text-cyan"}`}
          />
          <span className="nl-mono w-10 truncate text-[10px] text-slate2">{spec.unit}</span>
        </span>
      </div>
      <input
        type="range"
        data-testid={`param-${spec.id}`}
        aria-label={spec.label}
        className={`nl-range ${atBound ? "at-bound" : ""}`}
        style={{ ["--pct" as any]: `${pct}%` }}
        min={spec.min}
        max={spec.max}
        step={step}
        value={local}
        onPointerDown={() => (dragging.current = true)}
        onPointerUp={() => (dragging.current = false)}
        onChange={(e) => { const v = Number(e.target.value); setLocal(v); setText(String(v)); commit(v); }}
      />
      <div className="nl-mono flex justify-between text-[9px] text-slate2/70"><span>{fmt(spec.min)}</span><span>{fmt(spec.max)}</span></div>
    </div>
  );
}

function Measurements() {
  const mspecs = useLab((s) => s.mspecs);
  const values = useLab((s) => s.measurements);
  const proofs = useLab((s) => s.proofs);
  const list = Object.values(mspecs);
  if (!list.length) return <p className="text-xs text-slate2">Live computed outputs stream here.</p>;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] gap-2">
      {list.map((m) => {
        const v = values[m.id];
        // null = not measured yet (neutral); red only when the runtime NaN/Infinity guard flagged it
        const bad = proofs[`invariant:__finite_${m.id}`]?.ok === false;
        return (
          <div key={m.id} className={`rounded-md border px-2 py-1.5 ${bad ? "border-red-500/50 bg-red-500/10" : "border-line/70 bg-panel/60"}`} title={m.description} data-testid={`measure-${m.id}`}>
            <div className="line-clamp-2 text-[10px] leading-tight text-slate2">{m.label}</div>
            <div className="nl-mono mt-0.5 break-all text-sm leading-tight text-ink">
              <span className={bad ? "text-red-300" : "text-cyan"}>{fmt(v)}</span> <span className="text-[10px] text-slate2">{m.unit}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ProofSummary() {
  const proofs = useLab((s) => s.proofs);
  const list = Object.values(proofs);
  if (!list.length) return null;
  return (
    <div className="mt-3">
      <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate2">ProofEngine</h3>
      <ul className="space-y-1">
        {list.slice(0, 6).map((p) => (
          <li key={p.id} className="flex items-start gap-1.5 text-[11px]" title={p.source}>
            {p.ok === null ? <ShieldQuestion className="mt-0.5 size-3.5 shrink-0 text-slate2" /> : p.ok ? <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-400" /> : <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-amber" />}
            <span className={p.ok === false ? "text-amber" : "text-ink/90"}>{p.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Learner-defined parameter: the AI wires it into the real science of the running model (in-place mutation).
 * If it genuinely affects the system, the computation AND the 3D model change; if not, it says so honestly.
 */
function AddParam() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", unit: "", min: "0", max: "10", def: "" });
  const busy = useLab((s) => s.status === "mutating" || s.status === "generating" || s.status === "repairing");
  const go = () => {
    const name = f.name.trim();
    if (!name) return;
    const min = Number(f.min), max = Number(f.max);
    const range = Number.isFinite(min) && Number.isFinite(max) && max > min ? `${min} to ${max}` : "a sensible range";
    setOpen(false); setF({ name: "", unit: "", min: "0", max: "10", def: "" });
    void mutate(`Add a new learner-defined parameter "${name}"${f.unit.trim() ? ` in ${f.unit.trim()}` : ""} with range ${range}${f.def.trim() ? `, default ${f.def.trim()}` : ""}. Wire it into the REAL science of this model: if it genuinely affects this system, make it change the computation AND visibly change the 3D model (shape, colour, motion, flow, particles), and add a measurement or plot that shows its effect. If it has no real scientific effect on this system, still add the control but keep it inert and use lab.say to explain honestly why it does not matter here. Never invent an effect.`);
  };
  const inp = "rounded border border-line bg-void px-1.5 py-1 text-[11px] outline-none focus:border-cyan";
  return (
    <div className="relative">
      <button disabled={busy} onClick={() => setOpen((o) => !o)} className="rounded-full border border-line px-2 py-0.5 text-[10px] text-cyan hover:border-cyan disabled:opacity-40" data-testid="add-param" title="Add your own parameter — the AI wires it into the model">+ Add parameter</button>
      {open && (
        <div className="absolute left-0 top-6 z-30 w-64 space-y-1.5 rounded-lg border border-line bg-deep p-2.5 shadow-2xl">
          <input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && go()} placeholder="Name, e.g. Cigarettes per day" className={`${inp} w-full`} />
          <div className="grid grid-cols-4 gap-1">
            <input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="unit" className={inp} />
            <input value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} placeholder="min" className={inp} />
            <input value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} placeholder="max" className={inp} />
            <input value={f.def} onChange={(e) => setF({ ...f, def: e.target.value })} placeholder="start" className={inp} />
          </div>
          <p className="text-[10px] text-slate2">The AI adds it to the running model. If it really matters here, the 3D model and numbers change; if not, it tells you why.</p>
          <button onClick={go} disabled={!f.name.trim()} className="w-full rounded bg-cyan/15 py-1 text-[11px] text-cyan hover:bg-cyan/25 disabled:opacity-40">Add &amp; wire into the model</button>
        </div>
      )}
    </div>
  );
}
