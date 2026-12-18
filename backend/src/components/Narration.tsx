"use client";
import { AnimatePresence, motion } from "motion/react";
import { Volume2, VolumeX, SkipForward, Loader2, Mic } from "lucide-react";
import { useLab } from "@/lib/store";
import { stopNarration, silence } from "@/lib/narrator";
import { langInfo } from "@/lib/i18n";

/** Text with word-level reading highlight: spoken words solid, current word marked, upcoming dimmed. */
export function SpokenText({ text, upto, className = "" }: { text: string; upto: number; className?: string }) {
  const L = langInfo(useLab((s) => s.lang));
  const words = [...text.matchAll(/\S+\s*/g)];
  // the word being spoken = first word whose end lies beyond the spoken position
  let active = words.findIndex((w) => (w.index ?? 0) + w[0].trimEnd().length > upto);
  if (active < 0) active = words.length;
  if (upto <= 0) active = -1;
  return (
    <p lang={L.bcp47} dir={L.code === "ur" ? "rtl" : "ltr"} className={className}>
      {words.map((w, i) => (
        <span key={i} className={i < active ? "text-ink transition-colors" : i === active ? "rounded bg-amber/25 text-ink underline decoration-amber decoration-2 underline-offset-4 transition-colors" : "text-ink/45 transition-colors"}>{w[0]}</span>
      ))}
    </p>
  );
}

export function toggleVoice() {
  const on = !useLab.getState().voiceOn;
  useLab.getState().set({ voiceOn: on });
  try { localStorage.setItem("nl-voice", on ? "on" : "off"); } catch {}
  if (!on) silence();
}

/** Intro pop-up: spoken + written topic introduction shown while the lab is being built. */
export function NarrationPopup() {
  const n = useLab((s) => s.narration);
  const voiceOn = useLab((s) => s.voiceOn);
  const stages = useLab((s) => s.stages);
  const active = stages.find((s) => s.status === "active");
  const show = n.phase === "intro";
  return (
    <AnimatePresence>
      {show && (
        <motion.div key="intro" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.6 } }} className="absolute inset-0 z-20 flex items-center justify-center bg-void/80 backdrop-blur-md" data-testid="narration-popup">
          <motion.div initial={{ y: 18, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: -12, scale: 0.98 }} className="w-[min(640px,90%)] rounded-2xl border border-cyan/40 bg-deep/95 p-6 shadow-2xl nl-glow">
            <div className="mb-3 flex items-center gap-3">
              <div className="relative flex size-10 items-center justify-center rounded-full bg-cyan/15">
                <Mic className="size-5 text-cyan" />
                {voiceOn && n.text && <span className="absolute inset-0 animate-ping rounded-full border border-cyan/50" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] uppercase tracking-[0.25em] text-cyan">AI Professor · introduction</div>
                <div className="truncate font-heading text-lg text-ink">{n.title}</div>
              </div>
              <button onClick={toggleVoice} className="rounded-md border border-line p-1.5 text-slate2 hover:text-ink" title={voiceOn ? "Mute voice" : "Unmute voice"}>{voiceOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}</button>
              <button onClick={stopNarration} className="flex items-center gap-1 rounded-md border border-line px-2 py-1.5 text-[11px] text-slate2 hover:text-ink" title="Skip introduction"><SkipForward className="size-3.5" />Skip</button>
            </div>
            <div className="min-h-[4.5rem]" aria-live="polite">
              {n.text ? <SpokenText text={n.text} upto={n.spokenChar} className="text-[18px] leading-relaxed" /> : <span className="flex items-center gap-2 text-[15px] text-slate2"><Loader2 className="size-4 animate-spin" />Understanding your question…</span>}
            </div>
            <div className="mt-4 flex items-center gap-2 border-t border-line/60 pt-3 text-[11px] text-slate2">
              <Loader2 className={`size-3.5 ${active ? "animate-spin text-amber" : "text-emerald-400"}`} />
              <span className="nl-mono">{active ? `${active.label}…` : "Laboratory ready — revealing"}</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Caption bar shown during the per-parameter walkthrough. */
export function NarrationCaption() {
  const n = useLab((s) => s.narration);
  const specs = useLab((s) => s.specs);
  const voiceOn = useLab((s) => s.voiceOn);
  const p = specs.find((s) => s.id === n.currentParam);
  const idx = p ? specs.indexOf(p) + 1 : 0;
  return (
    <AnimatePresence>
      {n.phase === "params" && p && (
        <motion.div key={p.id} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} className="pointer-events-auto absolute bottom-3 left-1/2 z-20 w-[min(620px,92%)] -translate-x-1/2 rounded-xl border border-amber/50 bg-deep/95 px-4 py-3 shadow-xl backdrop-blur" data-testid="narration-caption">
          <div className="mb-1 flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-amber">
            <span>Parameter {idx}/{specs.length} · {p.label}</span>
            <span className="ml-auto flex gap-1">
              <button onClick={toggleVoice} className="rounded p-1 text-slate2 hover:text-ink">{voiceOn ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}</button>
              <button onClick={stopNarration} className="rounded p-1 text-slate2 hover:text-ink" title="Skip walkthrough"><SkipForward className="size-3.5" /></button>
            </span>
          </div>
          <SpokenText text={n.text} upto={n.spokenChar} className="text-[15px] leading-snug" />
        </motion.div>
      )}
      {n.phase === "live" && n.text && (
        <motion.div key={"live-" + n.text.slice(0, 24)} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} className="pointer-events-auto absolute bottom-3 left-1/2 z-20 w-[min(620px,92%)] -translate-x-1/2 rounded-xl border border-cyan/50 bg-deep/95 px-4 py-3 shadow-xl backdrop-blur" data-testid="live-caption">
          <div className="mb-1 flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-cyan">
            <span>Live explanation · step by step</span>
            <span className="ml-auto flex gap-1">
              <button onClick={toggleVoice} className="rounded p-1 text-slate2 hover:text-ink">{voiceOn ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}</button>
              <button onClick={stopNarration} className="rounded p-1 text-slate2 hover:text-ink" title="Stop explanation"><SkipForward className="size-3.5" /></button>
            </span>
          </div>
          <SpokenText text={n.text} upto={n.spokenChar} className="text-[15px] leading-snug" />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
