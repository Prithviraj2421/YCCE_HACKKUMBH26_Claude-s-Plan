"use client";
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Send, Sparkles, Wand2, FlaskConical, Square, Crosshair, Eye, Lightbulb, ShieldCheck, ShieldAlert, ShieldQuestion, GraduationCap, Box, Atom } from "lucide-react";
import { useLab } from "@/lib/store";
import { askProfessor, mutate, runScientist, stopScientist, command, runAction, professorIntro, partOp, selectObject, setInteractionMode, objectOp, summaryKey } from "@/lib/orchestrator";
import { fmt } from "@/lib/proof";
import { RichText } from "./RichText";
import { readAloud } from "@/lib/narrator";
import { Volume2, Square as StopIcon, ListChecks } from "lucide-react";
import { useQuiz, prepareQuiz } from "@/lib/quiz";
import { QuizPanel } from "./QuizPanel";
import { MicButton } from "./MicButton";
import { useSituations, syncFromMeta, moreSituations, applySituation } from "@/lib/situations";
import { Zap, Loader2, Plus, Hand } from "lucide-react";

type Tab = "professor" | "inspector" | "scientist" | "proof" | "quiz";

export function SidePanel() {
  const [tab, setTab] = useState<Tab>("professor");
  const selected = useLab((s) => s.selected);
  const sci = useLab((s) => s.scientist.status);
  const appId = useLab((s) => s.app?.id);
  const status = useLab((s) => s.status);
  const narr = useLab((s) => s.narration.phase);
  const quizPhase = useQuiz((s) => s.phase);
  const quizApp = useQuiz((s) => s.appId);
  const quizSeen = useQuiz((s) => s.seen);
  useEffect(() => { if (selected) setTab("inspector"); }, [selected]);
  const inspectPing = useLab((s) => s.inspectPing);
  useEffect(() => { if (inspectPing) setTab("inspector"); }, [inspectPing]);
  useEffect(() => { if (sci === "planning") setTab("scientist"); }, [sci]);
  // Once the visualization has been explained, prepare the quiz in the background (Groq only).
  useEffect(() => { if (appId && status === "ready" && narr === "done") void prepareQuiz(); }, [appId, status, narr]);
  const quizNew = quizPhase === "ready" && quizApp === appId && !quizSeen;
  const tabs: [Tab, string, any][] = [["professor", "Professor", GraduationCap], ["inspector", "Inspector", Box], ["scientist", "Scientist", FlaskConical], ["proof", "Proof", ShieldCheck], ["quiz", "Quiz", ListChecks]];
  return (
    <div className="flex h-full min-h-0 flex-col bg-deep">
      <div className="flex border-b border-line">
        {tabs.map(([id, label, Icon]) => (
          <button key={id} data-testid={`tab-${id}`} onClick={() => setTab(id)} className={`relative flex flex-1 items-center justify-center gap-1.5 py-2.5 text-[11px] font-medium ${tab === id ? "text-cyan" : "text-slate2 hover:text-ink"}`}>
            <Icon className="size-3.5" />{label}
            {id === "quiz" && quizNew && <span className="absolute right-2 top-2 size-1.5 animate-pulse rounded-full bg-amber" />}
            {tab === id && <motion.span layoutId="tabline" className="absolute inset-x-3 -bottom-px h-px bg-cyan" />}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {tab === "professor" && <Professor />}
        {tab === "inspector" && <Inspector />}
        {tab === "scientist" && <Scientist />}
        {tab === "proof" && <ProofView />}
        {tab === "quiz" && <QuizPanel />}
      </div>
    </div>
  );
}

function Professor() {
  const messages = useLab((s) => s.messages);
  const busy = useLab((s) => s.professorBusy);
  const app = useLab((s) => s.app);
  const status = useLab((s) => s.status);
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"ask" | "mutate" | "predict">("ask");
  const end = useRef<HTMLDivElement>(null);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const toggleRead = (id: number, text: string) => {
    if (speakingId === id) { stopRef.current?.(); setSpeakingId(null); return; }
    stopRef.current?.();
    setSpeakingId(id);
    stopRef.current = readAloud(text.replace(/<<[^>]*>>/g, ""), () => setSpeakingId((cur) => (cur === id ? null : cur)));
  };
  const introduced = useRef<string | null>(null);
  const narr = useLab((s) => s.narration.phase);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);
  useEffect(() => {
    if (app && status === "ready" && (narr === "done" || narr === "off") && introduced.current !== app.id) { introduced.current = app.id; void professorIntro(); }
  }, [app, status, narr]);
  const submit = () => {
    const t = text.trim();
    if (!t || !app) return;
    setText("");
    if (mode === "mutate") void mutate(t);
    else if (mode === "predict") void askProfessor(`My prediction: ${t}\n(Please test it against the live simulation and tell me whether the observed numbers support it.)`);
    else void askProfessor(t);
  };
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3" data-testid="professor-log">
        {!messages.length && (
          <div className="rounded-lg border border-line/70 bg-panel/50 p-3 text-xs text-slate2">
            Your AI Professor follows everything you change in the experiment and explains what the numbers mean. Ask a question, make a prediction, or ask it to change the experiment.
          </div>
        )}
        {messages.map((m) => (
          <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={m.role === "user" ? "ml-8 rounded-lg rounded-tr-sm bg-violet/15 px-3 py-2 text-[13px] text-ink" : m.role === "system" ? "rounded-md border border-line/60 bg-void/60 px-3 py-2 text-[11px] text-slate2 nl-mono" : `rounded-lg border px-3 py-2 text-[13px] leading-relaxed text-ink/95 ${m.kind === "observation" ? "border-amber/30 bg-amber/5" : m.kind === "scientist" ? "border-emerald-400/30 bg-emerald-400/5" : "border-line/70 bg-panel/60"}`}>
            {m.kind === "observation" && <div className="mb-1 flex items-center gap-1 text-[10px] uppercase tracking-widest text-amber"><Eye className="size-3" /> live observation</div>}
            <RichText text={m.content || (m.streaming ? "…" : "")} />
            {m.role === "assistant" && !m.streaming && m.content && (
              <button onClick={() => toggleRead(m.id, m.content)} className="mt-1.5 flex items-center gap-1 text-[10px] text-slate2 hover:text-cyan" title="Read aloud">
                {speakingId === m.id ? <><StopIcon className="size-3" />Stop</> : <><Volume2 className="size-3" />Read aloud</>}
              </button>
            )}
            {m.actions && m.actions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {m.actions.map((a, i) => (
                  <button key={i} onClick={() => runAction(a)} className="nl-mono rounded border border-cyan/40 px-1.5 py-0.5 text-[10px] text-cyan hover:bg-cyan/10">
                    ↻ {a.type}{"id" in a ? ` ${a.id}` : ""}{"value" in a ? ` = ${a.value}` : ""}
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        ))}
        <div ref={end} />
      </div>
      {app && <Situations />}
      <div className="p-3">
        <div className="mb-1.5 flex gap-1 text-[10px]">
          {(["ask", "mutate", "predict"] as const).map((m) => (
            <button key={m} data-testid={`pmode-${m}`} onClick={() => setMode(m)} className={`rounded px-2 py-0.5 uppercase tracking-wider ${mode === m ? (m === "mutate" ? "bg-violet/20 text-violet" : m === "predict" ? "bg-amber/15 text-amber" : "bg-cyan/15 text-cyan") : "text-slate2 hover:text-ink"}`}>
              {m === "ask" ? "Ask" : m === "mutate" ? "Mutate world" : "Predict"}
            </button>
          ))}
        </div>
        <div className={`flex items-end gap-2 rounded-lg border bg-void p-2 ${mode === "mutate" ? "border-violet/50" : "border-line"} focus-within:border-cyan`}>
          <textarea
            data-testid="professor-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
            rows={2}
            placeholder={!app ? "Generate an experiment first" : mode === "mutate" ? "e.g. add air friction and plot total energy" : mode === "predict" ? "e.g. doubling the length doubles the period" : "Why does the output change like that?"}
            className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent text-[13px] text-ink outline-none placeholder:text-slate2/60"
          />
          <MicButton size="sm" onText={(t) => setText((p) => (p.trim() ? p.trim() + " " : "") + t)} />
          <button data-testid="professor-send" onClick={submit} disabled={!app || busy} className="flex size-8 items-center justify-center rounded-md bg-cyan/15 text-cyan hover:bg-cyan/25 disabled:opacity-40">
            {mode === "mutate" ? <Wand2 className="size-4" /> : <Send className="size-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}

function Inspector() {
  const sel = useLab((s) => s.selected);
  const app = useLab((s) => s.app);
  const objects = useLab((s) => s.objects);
  const mode = useLab((s) => s.mode);
  const explode = useLab((s) => s.explode);
  const undoDepth = useLab((s) => s.undoDepth);
  const bindings = useLab((s) => s.bindings);
  const [filter, setFilter] = useState("");
  const tops = objects.filter((o) => !o.isPart);
  const assemblyId = sel ? (sel.isPart ? sel.parent : objects.find((o) => o.id === sel.id)?.parts ? sel.id : null) : tops.find((o) => o.parts)?.id ?? null;
  const parts = assemblyId ? objects.filter((o) => o.parent === assemblyId && o.isPart) : [];
  const shownParts = parts.filter((p) => p.name.toLowerCase().includes(filter.toLowerCase()));
  const parentName = sel?.parent ? objects.find((o) => o.id === sel.parent)?.name ?? sel.parent : null;
  const row = (o: { id: string; name: string; visible?: boolean; detached?: boolean }, indent = false) => (
    <li key={o.id}>
      <button onClick={() => void selectObject(o.id)} className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[11px] focus:outline-none focus-visible:ring-1 focus-visible:ring-cyan ${sel?.id === o.id ? "bg-cyan/15 text-cyan" : "text-ink hover:bg-panel"} ${indent ? "pl-4" : ""}`} data-testid={`obj-${o.id}`} aria-pressed={sel?.id === o.id}>
        <span className={`size-1.5 shrink-0 rounded-full ${o.visible === false ? "bg-slate2/30" : o.detached ? "bg-amber" : "bg-cyan/60"}`} />
        <span className="truncate">{o.name}</span>
        {o.visible === false && <span className="ml-auto text-[9px] text-slate2">hidden</span>}
        {o.detached && <span className="ml-auto text-[9px] text-amber">moved</span>}
      </button>
    </li>
  );
  return (
    <div className="h-full space-y-3 overflow-auto p-3" data-testid="inspector">
      {!sel ? (
        <div className="text-xs text-slate2"><Crosshair className="mb-2 size-5 text-cyan" />Click, pinch or pick an object from the list to inspect its scientific role and live properties.</div>
      ) : (
        <>
          <div className="rounded-lg border border-cyan/30 bg-panel/60 p-3">
            <div className="text-[10px] uppercase tracking-widest text-cyan">{sel.isPart ? "Selected part" : "Selected object"}</div>
            <div className="mt-0.5 font-heading text-lg text-ink" data-testid="selected-name">{sel.name}</div>
            {parentName && <button onClick={() => void selectObject(sel.parent)} className="text-[11px] text-slate2 hover:text-cyan">part of {parentName} ↑</button>}
            {sel.role && !sel.isPart && <div className="text-xs text-amber">{sel.role}</div>}
            {sel.description && <p className="mt-2 text-xs text-slate2">{sel.description}</p>}
            <div className="nl-mono mt-1 text-[9px] text-slate2/70" data-testid="selected-id">{sel.id}</div>
          </div>
          <ObjectSummary id={sel.id} />
          <div className="rounded-lg border border-line bg-panel/40">
            <div className="border-b border-line px-3 py-1.5 text-[10px] uppercase tracking-widest text-slate2">Live properties</div>
            <table className="nl-mono w-full text-[11px]">
              <tbody>
                {Object.entries(sel.props ?? {}).map(([k, v]) => (
                  <tr key={k} className="border-b border-line/40 last:border-0"><td className="px-3 py-1 text-slate2">{k}</td><td className="px-3 py-1 text-right text-cyan">{typeof v === "number" ? fmt(v) : String(v)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => command("focus", { id: sel.id })} className="rounded-md border border-line py-1.5 text-xs text-ink hover:border-cyan"><Crosshair className="mr-1 inline size-3.5" />Focus</button>
            <button onClick={() => askProfessor(`Explain the role of the selected ${sel.isPart ? "part" : "object"} "${sel.name}" (id ${sel.id}${parentName ? `, part of ${parentName}` : ""}) in this experiment using its current properties ${JSON.stringify(sel.props)}.`)} disabled={!app} className="rounded-md border border-line py-1.5 text-xs text-ink hover:border-violet"><Sparkles className="mr-1 inline size-3.5 text-violet" />Explain</button>
            <button onClick={() => void partOp("isolate", sel.id)} className="rounded-md border border-line py-1.5 text-xs text-ink hover:border-cyan" data-testid="isolate"><Eye className="mr-1 inline size-3.5" />Isolate</button>
            <button onClick={() => void partOp("show-all")} className="rounded-md border border-line py-1.5 text-xs text-ink hover:border-cyan" data-testid="show-all">Show all</button>
          </div>
          {(() => {
            const tid = sel.isPart && mode !== "dissect" ? sel.parent : sel.id;
            const b = "flex-1 rounded-md border border-line py-1.5 text-sm text-ink hover:border-cyan";
            return (
              <div className="rounded-lg border border-line bg-panel/40 p-2" data-testid="transform-buttons">
                <div className="mb-1 text-[10px] uppercase tracking-widest text-slate2">Zoom & rotate {sel.isPart && mode !== "dissect" ? "the whole organ" : "this " + (sel.isPart ? "part" : "object")}</div>
                <div className="flex gap-1.5">
                  <button className={b} title="Smaller" onClick={() => void objectOp({ op: "transform", id: tid, scale: 1 / 1.2 })}>−</button>
                  <button className={b} title="Bigger" onClick={() => void objectOp({ op: "transform", id: tid, scale: 1.2 })}>+</button>
                  <button className={b} title="Rotate left" onClick={() => void objectOp({ op: "transform", id: tid, rotate: 0.35 })}>⟲</button>
                  <button className={b} title="Rotate right" onClick={() => void objectOp({ op: "transform", id: tid, rotate: -0.35 })}>⟳</button>
                  <button className={`${b} text-xs`} title="Original size and place" onClick={() => void objectOp({ op: "transform", id: tid, reset: true })}>Reset</button>
                </div>
                <div className="mt-1 text-[10px] text-slate2">Mouse: Shift + wheel = zoom · Alt + wheel = rotate</div>
              </div>
            );
          })()}
        </>
      )}
      {assemblyId && (
        <div className="space-y-2 rounded-lg border border-line bg-panel/40 p-2" data-testid="dissect-panel">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-slate2">
            <span>{objects.find((o) => o.id === assemblyId)?.name} · {parts.length} parts</span>
            <button onClick={() => void setInteractionMode({ mode: mode === "dissect" ? "interact" : "dissect" })} className={`rounded px-1.5 py-0.5 normal-case tracking-normal ${mode === "dissect" ? "bg-amber/15 text-amber" : "text-cyan hover:bg-cyan/10"}`}>{mode === "dissect" ? "Dissect on" : "Dissect"}</button>
          </div>
          {objects.find((o) => o.id === assemblyId)?.flows ? <FlowControls id={assemblyId} on={!!objects.find((o) => o.id === assemblyId)?.flowOn} /> : null}
          <label className="flex items-center gap-2 text-[11px] text-slate2">Explode
            <input type="range" min={0} max={3} step={0.05} value={explode[assemblyId] ?? 0} onChange={(e) => void partOp("explode", assemblyId, Number(e.target.value))} className="flex-1 accent-cyan" data-testid="explode" aria-label="Explode distance" />
            <span className="nl-mono w-8 text-right text-cyan">{(explode[assemblyId] ?? 0).toFixed(2)}</span>
          </label>
          <div className="flex gap-1.5">
            <button onClick={() => void partOp("reassemble", assemblyId)} className="flex-1 rounded border border-line py-1 text-[11px] hover:border-cyan" data-testid="reassemble">Reassemble</button>
            <button onClick={() => void partOp("undo")} disabled={!undoDepth} className="flex-1 rounded border border-line py-1 text-[11px] hover:border-cyan disabled:opacity-40" data-testid="undo">Undo ({undoDepth})</button>
            <button onClick={() => void partOp("reset")} className="flex-1 rounded border border-line py-1 text-[11px] hover:border-amber" data-testid="reset-parts">Reset</button>
          </div>
          {parts.length > 8 && <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a part…" className="w-full rounded border border-line bg-void px-2 py-1 text-[11px] outline-none focus:border-cyan" aria-label="Filter parts" />}
          <ul className="max-h-56 space-y-0.5 overflow-auto" data-testid="part-list">{shownParts.map((p) => row(p, true))}</ul>
          <p className="text-[10px] text-slate2">Inspection only: moving or hiding a part never changes simulated physiology.</p>
        </div>
      )}
      {tops.length > 0 && (
        <div className="rounded-lg border border-line bg-panel/40 p-2">
          <div className="mb-1 text-[10px] uppercase tracking-widest text-slate2">Objects ({tops.length})</div>
          <ul className="max-h-40 space-y-0.5 overflow-auto" data-testid="object-list">{tops.map((o) => row(o))}</ul>
        </div>
      )}
      {(bindings.active.length > 0 || bindings.unresolved.length > 0) && (
        <div className="rounded-lg border border-line bg-panel/40 p-2 text-[11px]" data-testid="bindings">
          <div className="mb-1 text-[10px] uppercase tracking-widest text-slate2">Hand interactions</div>
          {bindings.active.map((b: any) => <div key={b.id} className="text-ink"><Hand className="mr-1 inline size-3 text-cyan" />{b.gesture} <b>{b.target}</b> → {b.effect === "set-param" ? `parameter ${b.param}` : b.effect}</div>)}
          {bindings.unresolved.map((b: any) => <div key={b.id} className="text-amber">✕ {b.id}: {b.reason}</div>)}
        </div>
      )}
    </div>
  );
}

function Scientist() {
  const sc = useLab((s) => s.scientist);
  const app = useLab((s) => s.app);
  const mspecs = useLab((s) => s.mspecs);
  const [goal, setGoal] = useState("");
  const busy = sc.status === "planning" || sc.status === "running" || sc.status === "concluding";
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-line p-3">
        <div className="flex items-center gap-2 text-xs text-slate2"><Atom className="size-4 text-emerald-400" />Autonomous, bounded experiment loop — every number below is sampled from the running simulation.</div>
        <input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Optional goal (e.g. how does period depend on length?)" className="w-full rounded-md border border-line bg-void px-2 py-1.5 text-xs outline-none focus:border-cyan" />
        <div className="flex gap-2">
          <button data-testid="scientist-run" disabled={!app || busy} onClick={() => runScientist(goal || undefined)} className="flex-1 rounded-md bg-emerald-400/15 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-400/25 disabled:opacity-40"><FlaskConical className="mr-1 inline size-3.5" />Run experiment</button>
          <button disabled={!busy} onClick={stopScientist} className="rounded-md border border-line px-3 text-xs text-slate2 hover:border-red-400 hover:text-red-300 disabled:opacity-40"><Square className="mr-1 inline size-3" />Stop</button>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
        {sc.plan && (
          <div className="rounded-lg border border-emerald-400/30 bg-emerald-400/5 p-3 text-xs">
            <div className="text-[10px] uppercase tracking-widest text-emerald-300">Hypothesis</div>
            <div className="mt-1 text-ink">{sc.plan.hypothesis}</div>
            {sc.plan.rationale && <div className="mt-1 text-slate2">{sc.plan.rationale}</div>}
          </div>
        )}
        {sc.trials.length > 0 && (
          <table className="nl-mono w-full text-[11px]">
            <thead><tr className="text-slate2"><th className="py-1 text-left">{sc.plan?.param}</th>{sc.plan?.observe.map((m: string) => <th key={m} className="py-1 text-right">{mspecs[m]?.label ?? m}</th>)}</tr></thead>
            <tbody>
              {sc.trials.map((t, i) => (
                <tr key={i} className={`border-t border-line/50 ${t.settled === false || t.stale?.length ? "opacity-45 line-through decoration-amber/60" : ""}`} title={t.settled === false ? `excluded: only ${t.simElapsed}s simulated` : t.stale?.length ? `excluded: ${t.stale.join(", ")} did not update` : `sampled after ${t.simElapsed}s of simulation`}><td className="py-1 text-amber">{fmt(t.value)}</td>{sc.plan?.observe.map((m: string) => <td key={m} className="py-1 text-right text-cyan">{fmt(t.measurements[m + "_mean"] ?? t.measurements[m])}</td>)}</tr>
              ))}
            </tbody>
          </table>
        )}
        <ol className="space-y-1 text-[11px] text-slate2">
          {sc.log.map((l, i) => <li key={i} className="nl-mono">› {l}</li>)}
        </ol>
        {sc.conclusion && <div className="rounded-lg border border-line bg-panel/60 p-3 text-[13px]"><RichText text={sc.conclusion} /></div>}
        {sc.error && <div className="text-xs text-red-300">{sc.error}</div>}
      </div>
    </div>
  );
}

function ProofView() {
  const proofs = useLab((s) => s.proofs);
  const app = useLab((s) => s.app);
  const list = Object.values(proofs);
  return (
    <div className="h-full space-y-3 overflow-auto p-3">
      <p className="text-[11px] text-slate2">Validation is kept separate from rendering. Each row states <b className="text-ink">who computed it</b>: host closed-form checks (Math.js), sandbox analytic checks, model-authored invariants, or numeric guards.</p>
      {list.length === 0 && <p className="text-xs text-slate2">No checks reported yet.</p>}
      {list.map((p) => (
        <div key={p.id} className={`rounded-md border p-2 text-xs ${p.ok === false ? "border-amber/50 bg-amber/5" : "border-line bg-panel/50"}`}>
          <div className="flex items-center gap-1.5">
            {p.ok === null ? <ShieldQuestion className="size-3.5 text-slate2" /> : p.ok ? <ShieldCheck className="size-3.5 text-emerald-400" /> : <ShieldAlert className="size-3.5 text-amber" />}
            <span className="text-ink">{p.label}</span>
          </div>
          {p.detail && <div className="nl-mono mt-1 text-[10px] text-slate2">{p.detail}</div>}
          <div className="mt-1 text-[10px] text-violet/80">{p.source}</div>
        </div>
      ))}
      {app && app.meta.assumptions.length > 0 && (
        <div>
          <h4 className="mb-1 flex items-center gap-1 text-[10px] uppercase tracking-widest text-slate2"><Lightbulb className="size-3" />Model assumptions</h4>
          <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-slate2">{app.meta.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

/** What-if situations: ⚡ = instant parameter change in the running scene, 🪄 = in-place rebuild of the scene. */
function Situations() {
  const appId = useLab((s) => s.app?.id);
  const status = useLab((s) => s.status);
  const { items, loading, error, active } = useSituations();
  const [all, setAll] = useState(false);
  useEffect(() => { syncFromMeta(); }, [appId]);
  const busy = status === "mutating" || status === "generating" || status === "repairing";
  const shown = all ? items : items.slice(0, 6);
  return (
    <div className="border-t border-line/60 px-3 pt-2" data-testid="situations">
      <div className="mb-1 flex items-center gap-2 text-[10px] uppercase tracking-widest text-slate2">
        Situations
        <span className="normal-case tracking-normal text-slate2/60"><Zap className="inline size-2.5 text-amber" /> instant · <Wand2 className="inline size-2.5 text-violet" /> rebuilds scene</span>
        <button onClick={() => void moreSituations()} disabled={loading} className="ml-auto flex items-center gap-1 rounded-full border border-line px-2 py-0.5 normal-case tracking-normal text-cyan hover:border-cyan disabled:opacity-50" data-testid="more-situations">
          {loading ? <Loader2 className="size-3 animate-spin" /> : <Plus className="size-3" />}More situations
        </button>
      </div>
      <div className="flex max-h-28 flex-wrap gap-1.5 overflow-auto pb-1">
        {shown.map((s, i) => (
          <button key={i} disabled={busy} onClick={() => void applySituation(s)} title={s.effect + (s.params ? `\n→ sets ${Object.entries(s.params).map(([k, v]) => `${k} = ${v}`).join(", ")}` : "\n→ rebuilds the running scene in place")}
            className={`rounded-full border px-2.5 py-1 text-left text-[11px] transition disabled:opacity-50 ${active === s.title ? "border-cyan bg-cyan/10 text-ink" : "border-line bg-panel/60 text-slate2 hover:border-violet hover:text-ink"}`}>
            {s.params ? <Zap className="mr-1 inline size-3 text-amber" /> : <Wand2 className="mr-1 inline size-3 text-violet" />}{s.title}
          </button>
        ))}
        {items.length > 6 && <button onClick={() => setAll((x) => !x)} className="px-1 text-[11px] text-cyan">{all ? "less" : `+${items.length - 6} more`}</button>}
      </div>
      {error && <div className="pb-1 text-[11px] text-amber">{error}</div>}
    </div>
  );
}

function FlowControls({ id, on }: { id: string; on: boolean }) {
  const [bpm, setBpm] = useState(72);
  return (
    <div className="space-y-1 rounded-md border border-red-400/30 bg-red-500/5 p-2" data-testid="flow-controls">
      <button onClick={() => void objectOp({ op: "flow", id, on: !on, bpm })} className={`w-full rounded py-1.5 text-xs font-medium ${on ? "bg-red-500/20 text-red-300" : "border border-line text-ink hover:border-red-400"}`} data-testid="flow-toggle">
        {on ? "■ Stop blood flow" : "▶ Show live blood flow"}
      </button>
      {on && (
        <label className="flex items-center gap-2 text-[11px] text-slate2">Heart rate
          <input type="range" min={30} max={180} step={1} value={bpm} onChange={(e) => { const v = Number(e.target.value); setBpm(v); void objectOp({ op: "flow", id, on: true, bpm: v }); }} className="flex-1 accent-red-400" aria-label="Heart rate" />
          <span className="nl-mono w-14 text-right text-red-300">{bpm} bpm</span>
        </label>
      )}
      <p className="text-[10px] text-slate2"><span className="text-[#ff5b5b]">●</span> oxygen-rich · <span className="text-[#5b84ff]">●</span> oxygen-poor · schematic path through the real parts</p>
    </div>
  );
}

function ObjectSummary({ id }: { id: string }) {
  const sum = useLab((s) => s.summaries[summaryKey(id)]);
  if (!sum) return null;
  return (
    <div className="rounded-lg border border-violet/40 bg-violet/5 p-3" data-testid="object-summary">
      <div className="mb-1 flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-violet"><Lightbulb className="size-3" />What is this?{sum.loading && <Loader2 className="size-3 animate-spin" />}</div>
      {sum.text ? <div className="text-[13px] leading-relaxed text-ink"><RichText text={sum.text} /></div> : <div className="h-10 animate-pulse rounded bg-panel/60" />}
    </div>
  );
}
