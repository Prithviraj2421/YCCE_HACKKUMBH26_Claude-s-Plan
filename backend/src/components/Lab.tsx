"use client";
import { useEffect, useState } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { AnimatePresence, motion } from "motion/react";
import { Plus, PenTool, Sigma, FlaskConical, Bug, Maximize2, Command, History, Settings, Loader2, CircleDot, AlertTriangle, Wrench, Wand2, Home as HomeIcon, X, Sparkles } from "lucide-react";
import { useLab } from "@/lib/store";
import { generate, runScientist, mutate, command, injectCodeFault } from "@/lib/orchestrator";
import { Viewport } from "./Viewport";
import { ControlDeck } from "./ControlDeck";
import { SidePanel } from "./SidePanel";
import { XRay } from "./XRay";
import { SketchModal } from "./SketchModal";
import { EquationInput } from "./EquationInput";
import { useConfigStatus } from "./Home";
import { ThemeToggle } from "./ThemeToggle";
import { LanguagePicker } from "./LanguagePicker";
import { runNarration } from "@/lib/narrator";
import { Volume2, VolumeX, Megaphone } from "lucide-react";
import { toggleVoice } from "./Narration";
import { HoloLab } from "./HoloLab";
import { Hand } from "lucide-react";
import { useHolo, openHolo, closeHolo } from "@/lib/holo/engine";

export function Lab() {
  const [sketch, setSketch] = useState(false);
  const [composer, setComposer] = useState<null | "text" | "equation">(null);
  const [palette, setPalette] = useState(false);
  const [drawer, setDrawer] = useState<null | "history" | "settings">(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
      if (e.key === "Escape") { setPalette(false); setComposer(null); setDrawer(null); }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);
  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-void">
      <TopBar onNew={() => setComposer("text")} onSketch={() => setSketch(true)} onEquation={() => setComposer("equation")} onPalette={() => setPalette(true)} />
      <div className="relative flex min-h-0 flex-1">
        <Rail onNew={() => setComposer("text")} onSketch={() => setSketch(true)} onEquation={() => setComposer("equation")} drawer={drawer} setDrawer={setDrawer} />
        <Group orientation="horizontal" className="min-h-0 flex-1">
          <Panel defaultSize="72%" minSize="45%">
            <Group orientation="vertical">
              <Panel defaultSize="68%" minSize="30%">
                <div id="nl-viewport" className="relative h-full w-full"><Viewport /><HoloLab /></div>
              </Panel>
              <Separator className="h-1 bg-line/60 transition-colors hover:bg-cyan/60 data-[resize-handle-active]:bg-cyan" />
              <Panel defaultSize="32%" minSize="14%"><ControlDeck /></Panel>
            </Group>
          </Panel>
          <Separator className="w-1 bg-line/60 transition-colors hover:bg-cyan/60" />
          <Panel defaultSize="28%" minSize="20%"><SidePanel /></Panel>
        </Group>
        <XRay />
        <AnimatePresence>{drawer && <Drawer kind={drawer} onClose={() => setDrawer(null)} />}</AnimatePresence>
      </div>
      <SketchModal open={sketch} onClose={() => setSketch(false)} />
      <AnimatePresence>{composer && <ComposerDialog mode={composer} setMode={setComposer} onClose={() => setComposer(null)} />}</AnimatePresence>
      <AnimatePresence>{palette && <Palette onClose={() => setPalette(false)} openSketch={() => setSketch(true)} openComposer={setComposer} />}</AnimatePresence>
    </div>
  );
}

function TopBar({ onNew, onSketch, onEquation, onPalette }: { onNew: () => void; onSketch: () => void; onEquation: () => void; onPalette: () => void }) {
  const app = useLab((s) => s.app);
  const status = useLab((s) => s.status);
  const statusText = useLab((s) => s.statusText);
  const timings = useLab((s) => s.timings);
  const xray = useLab((s) => s.xrayOpen);
  const sci = useLab((s) => s.scientist.status);
  const set = useLab((s) => s.set);
  const tti = timings.interactive && timings.submit ? ((timings.interactive - timings.submit) / 1000).toFixed(1) : null;
  const pill: Record<string, [string, any]> = {
    idle: ["text-slate2 border-line", CircleDot], generating: ["text-amber border-amber/40", Loader2], mounting: ["text-amber border-amber/40", Loader2], ready: ["text-emerald-300 border-emerald-400/40", CircleDot],
    mutating: ["text-violet border-violet/50", Wand2], repairing: ["text-amber border-amber/50", Wrench], error: ["text-red-300 border-red-400/50", AlertTriangle],
  };
  const [cls, Icon] = pill[status] ?? pill.idle;
  const btn = "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line px-2 py-1 text-[11px] text-slate2 hover:border-cyan/60 hover:text-ink";
  return (
    <header className="flex h-11 min-w-0 shrink-0 items-center gap-3 overflow-hidden border-b border-line bg-deep px-3">
      <button onClick={() => set({ view: "home" })} className="flex items-center gap-2" title="Home">
        <div className="relative size-6 rounded-md border border-cyan/50"><div className="absolute inset-1 rounded-full border border-violet/70" /><div className="absolute left-1/2 top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber" /></div>
        <span className="font-heading text-sm font-semibold">DrishyaOS</span>
      </button>
      <div className="h-5 w-px bg-line" />
      <div className="min-w-0 max-w-[34vw] truncate font-heading text-sm text-ink" data-testid="experiment-title">{app?.meta.title ?? statusText ?? "New experiment"}</div>
      <span className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider ${cls}`} data-testid="status-pill">
        <Icon className={`size-3 ${["generating", "mounting", "mutating", "repairing"].includes(status) ? "animate-spin" : ""}`} />{status === "ready" ? "live" : status}
      </span>
      {tti && <span className="nl-mono text-[10px] text-emerald-600 dark:text-lime-300/80" title="Time-to-Interactive-Canvas (prompt submit → interactive)">TTI {tti}s</span>}
      <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1.5">
        <button className={btn} onClick={onNew}><Plus className="size-3.5" /><span className="hidden xl:inline">New</span></button>
        <button className={btn} onClick={onSketch}><PenTool className="size-3.5" /><span className="hidden xl:inline">Sketch</span></button>
        <button className={btn} onClick={onEquation}><Sigma className="size-3.5" /><span className="hidden xl:inline">Equation</span></button>
        <button className={`${btn} ${sci === "running" ? "border-emerald-400/60 text-emerald-300" : ""}`} disabled={!app} onClick={() => runScientist()} data-testid="topbar-scientist"><FlaskConical className="size-3.5" /><span className="hidden xl:inline">AI Scientist</span></button>
        <HoloButton btn={btn} disabled={!app} />
        <button className={`${btn} ${xray ? "border-violet/70 text-violet" : ""}`} onClick={() => set({ xrayOpen: !xray })} data-testid="topbar-xray"><Bug className="size-3.5" /><span className="hidden lg:inline">X-Ray</span></button>
        <button className={btn} disabled={!app} onClick={() => app && runNarration(app.meta, { replay: true })} title="Explain this experiment again (voice + text walkthrough)" data-testid="explain-again"><Megaphone className="size-3.5" /><span className="hidden 2xl:inline">Explain</span></button>
        <LanguagePicker />
        <VoiceButton className={btn} />
        <ThemeToggle />
        <button className={btn} onClick={() => document.getElementById("nl-viewport")?.requestFullscreen()} title="Fullscreen viewport"><Maximize2 className="size-3.5" /></button>
        <button className={btn} onClick={onPalette} title="Command palette (Ctrl+K)"><Command className="size-3.5" /><span className="nl-mono text-[10px]">K</span></button>
      </div>
    </header>
  );
}

function VoiceButton({ className }: { className: string }) {
  const on = useLab((s) => s.voiceOn);
  return <button className={className} onClick={toggleVoice} title={on ? "Mute narration voice" : "Enable narration voice"} data-testid="voice-toggle">{on ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}</button>;
}

function Rail({ onNew, onSketch, onEquation, drawer, setDrawer }: { onNew: () => void; onSketch: () => void; onEquation: () => void; drawer: string | null; setDrawer: (d: any) => void }) {
  const set = useLab((s) => s.set);
  const item = "flex size-9 items-center justify-center rounded-lg text-slate2 hover:bg-panel hover:text-cyan";
  return (
    <nav className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-line bg-deep py-2">
      <button className={item} onClick={() => set({ view: "home" })} title="Home"><HomeIcon className="size-4" /></button>
      <button className={item} onClick={onNew} title="New experiment"><Plus className="size-4" /></button>
      <button className={`${item} ${drawer === "history" ? "bg-panel text-cyan" : ""}`} onClick={() => setDrawer(drawer === "history" ? null : "history")} title="Experiment history"><History className="size-4" /></button>
      <div className="my-1 h-px w-6 bg-line" />
      <button className={item} onClick={onSketch} title="Sketch-to-Laboratory"><PenTool className="size-4" /></button>
      <button className={item} onClick={onEquation} title="Equation-to-Universe"><Sigma className="size-4" /></button>
      <button className={item} onClick={() => runScientist()} title="Autonomous AI Scientist"><FlaskConical className="size-4" /></button>
      <button className={item} onClick={() => set((s) => ({ xrayOpen: !s.xrayOpen }))} title="AI X-Ray"><Bug className="size-4" /></button>
      <button className={`${item} mt-auto ${drawer === "settings" ? "bg-panel text-cyan" : ""}`} onClick={() => setDrawer(drawer === "settings" ? null : "settings")} title="Preferences"><Settings className="size-4" /></button>
    </nav>
  );
}

function Drawer({ kind, onClose }: { kind: "history" | "settings"; onClose: () => void }) {
  const history = useLab((s) => s.history);
  const cfg = useConfigStatus();
  return (
    <motion.aside initial={{ x: -20, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -20, opacity: 0 }} className="absolute bottom-2 left-14 top-2 z-30 w-80 overflow-auto rounded-xl border border-line bg-deep/97 p-3 shadow-2xl backdrop-blur">
      <div className="mb-2 flex items-center justify-between"><span className="font-heading text-sm">{kind === "history" ? "Experiment history" : "Preferences"}</span><button onClick={onClose} className="text-slate2 hover:text-ink"><X className="size-4" /></button></div>
      {kind === "history" ? (
        history.length === 0 ? <p className="text-xs text-slate2">Generated experiments appear here (this session).</p> :
          history.map((h) => (
            <button key={h.id} onClick={() => { onClose(); void generate(h.prompt); }} className="mb-1.5 w-full rounded-lg border border-line/70 bg-panel/50 p-2 text-left hover:border-cyan/50" title="Regenerate from this prompt">
              <div className="truncate text-xs text-ink">{h.title}</div>
              <div className="truncate text-[10px] text-slate2">{h.prompt}</div>
            </button>
          ))
      ) : (
        <div className="space-y-3 text-xs">
          <div><div className="mb-1 text-[10px] uppercase tracking-widest text-slate2">Language (text + voice)</div><LanguagePicker /></div>
          <div><div className="mb-1 text-[10px] uppercase tracking-widest text-slate2">Narration voice</div><VoiceButton className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1 text-[11px] text-slate2 hover:text-ink" /></div>
          <div><div className="mb-1 text-[10px] uppercase tracking-widest text-slate2">Appearance</div><ThemeToggle /></div>
          <p className="text-[11px] text-slate2">{cfg && !cfg.status?.generation?.ok ? "The AI service is not available on this server." : "AI service connected."}</p>
        </div>
      )}
    </motion.aside>
  );
}

function ComposerDialog({ mode, setMode, onClose }: { mode: "text" | "equation"; setMode: (m: "text" | "equation") => void; onClose: () => void }) {
  const [text, setText] = useState("");
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-[14vh] backdrop-blur-sm" onClick={onClose}>
      <motion.div initial={{ y: 10, scale: 0.98 }} animate={{ y: 0, scale: 1 }} className="w-[min(720px,92vw)] rounded-2xl border border-line bg-deep p-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex gap-1">
          {(["text", "equation"] as const).map((m) => <button key={m} onClick={() => setMode(m)} className={`rounded-md px-3 py-1 text-xs ${mode === m ? "bg-panel text-cyan" : "text-slate2"}`}>{m === "text" ? "Describe a concept" : "Equation-to-Universe"}</button>)}
        </div>
        {mode === "text" ? (
          <div className="flex items-end gap-2">
            <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && text.trim()) { e.preventDefault(); onClose(); void generate(text.trim()); } }} rows={3} placeholder="Any STEM / CS concept…" className="flex-1 resize-none rounded-lg border border-line bg-void p-2 text-sm outline-none focus:border-cyan" />
            <button onClick={() => { if (text.trim()) { onClose(); void generate(text.trim()); } }} className="rounded-lg bg-cyan px-4 py-2 text-sm font-semibold text-void"><Sparkles className="mr-1 inline size-4" />Generate</button>
          </div>
        ) : (
          <EquationInput onSubmit={(latex, ascii, symbols) => { onClose(); void generate(`Equation-to-Universe: visualize and let me explore ${latex} (ascii: ${ascii})`, { mode: "equation", equation: latex, variables: symbols }); }} />
        )}
      </motion.div>
    </motion.div>
  );
}

function Palette({ onClose, openSketch, openComposer }: { onClose: () => void; openSketch: () => void; openComposer: (m: "text" | "equation") => void }) {
  const [q, setQ] = useState("");
  const app = useLab((s) => s.app);
  const set = useLab((s) => s.set);
  const items: [string, () => void][] = [
    ["New experiment", () => openComposer("text")], ["Equation-to-Universe", () => openComposer("equation")], ["Sketch-to-Laboratory", openSketch],
    ["Run AI Scientist", () => runScientist()], ["Toggle AI X-Ray", () => set((s) => ({ xrayOpen: !s.xrayOpen }))],
    ["Play", () => command("play")], ["Pause", () => command("pause")], ["Reset simulation", () => command("reset")],
    ["Chaos test: inject code fault (self-repair demo)", () => injectCodeFault()],
    ...(app?.meta.suggestions ?? []).map((s) => [`Mutate: ${s}`, () => mutate(s)] as [string, () => void]),
    ...(q.length > 3 ? [[`Mutate world: “${q}”`, () => mutate(q)], [`Generate new experiment: “${q}”`, () => generate(q)]] as [string, () => void][] : []),
  ];
  const list = items.filter(([l]) => l.toLowerCase().includes(q.toLowerCase()) || l.includes("“"));
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-[18vh]" onClick={onClose}>
      <div className="w-[min(560px,92vw)] overflow-hidden rounded-xl border border-line bg-deep shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && list[0]) { onClose(); list[0][1](); } }} placeholder="Type a command or a mutation…" className="w-full border-b border-line bg-transparent px-4 py-3 text-sm outline-none" />
        <div className="max-h-80 overflow-auto py-1">
          {list.map(([l, fn]) => <button key={l} onClick={() => { onClose(); fn(); }} className="block w-full px-4 py-2 text-left text-xs text-ink hover:bg-panel">{l}</button>)}
        </div>
      </div>
    </motion.div>
  );
}

function HoloButton({ btn, disabled }: { btn: string; disabled: boolean }) {
  const open = useHolo((s) => s.open);
  return (
    <button className={`${btn} ${open ? "border-cyan/70 text-cyan" : ""}`} disabled={disabled} onClick={() => (open ? closeHolo() : void openHolo())} title="HoloLab — inspect, cut and take apart the 3D model with your hands (webcam) or mouse" data-testid="topbar-holo">
      <Hand className="size-3.5" /><span className="hidden lg:inline">HoloLab</span>
    </button>
  );
}
