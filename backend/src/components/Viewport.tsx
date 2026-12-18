"use client";
import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Loader2, X, Circle, RotateCcw } from "lucide-react";
import { RuntimeHost, runtimeHost } from "@/lib/runtime/host";
import { handleTelemetry, mountApp, generate } from "@/lib/orchestrator";
import { useLab, GEN_STAGES } from "@/lib/store";
import { NarrationPopup, NarrationCaption } from "./Narration";
import { HandControls, CardsBackdrop } from "./HandControls";

export function Viewport() {
  const ref = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = new RuntimeHost(ref.current!, useLab.getState().sessionId);
    runtimeHost.set(h);
    const off = h.on(handleTelemetry);
    const existing = useLab.getState().app;
    if (existing && useLab.getState().status !== "generating") void mountApp(existing); // re-entering the lab view
    return () => { off(); h.dispose(); runtimeHost.set(null); };
  }, []);
  return (
    <div ref={view} className="relative h-full w-full overflow-hidden bg-void" data-testid="viewport">
      <CardsBackdrop />
      <div ref={ref} className="absolute inset-0" />
      <HandControls viewRef={view} />
      <GenerationOverlay />
      <NarrationPopup />
      <NarrationCaption />
    </div>
  );
}

function GenerationOverlay() {
  const status = useLab((s) => s.status);
  const stages = useLab((s) => s.stages);
  const live = useLab((s) => s.liveText);
  const title = useLab((s) => s.statusText);
  const timings = useLab((s) => s.timings);
  const err = useLab((s) => s.lastError);
  const lastRequest = useLab((s) => s.lastRequest);
  const show = status === "generating" || (status === "mounting" && !timings.interactive) || (status === "error" && !timings.interactive);
  const codeTail = live.includes("@@CODE") ? live.slice(live.indexOf("@@CODE") + 6) : live;
  return (
    <AnimatePresence>
      {show && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.5 } }} className="absolute inset-0 z-10 flex items-center justify-center bg-void/92 backdrop-blur-sm nl-grid-bg">
          <div className="grid w-[min(920px,92%)] grid-cols-[300px_1fr] gap-6">
            <div className="space-y-4">
              <div>
                <div className="text-[10px] uppercase tracking-[0.25em] text-cyan">Generative compiler</div>
                <div className="mt-1 font-heading text-xl font-semibold text-ink">{title || "Composing your laboratory"}</div>
              </div>
              <ol className="space-y-2.5">
                {(stages.length ? stages : GEN_STAGES).map((s) => (
                  <li key={s.id} className="flex items-start gap-2.5 text-sm">
                    <span className="mt-0.5">
                      {s.status === "done" ? <Check className="size-4 text-cyan" /> : s.status === "active" ? <Loader2 className="size-4 animate-spin text-amber" /> : s.status === "error" ? <X className="size-4 text-red-400" /> : <Circle className="size-4 text-line" />}
                    </span>
                    <span className={s.status === "pending" ? "text-slate2/60" : "text-ink"}>
                      {s.label}
                      {s.detail && <span className="block text-[11px] text-slate2 nl-mono">{s.detail}</span>}
                    </span>
                  </li>
                ))}
              </ol>
              <div className="nl-mono space-y-0.5 text-[11px] text-slate2">
                {timings.firstToken && timings.submit && <div>first token · {((timings.firstToken - timings.submit) / 1000).toFixed(2)} s</div>}
                {timings.metaReady && timings.submit && <div>scientific model · {((timings.metaReady - timings.submit) / 1000).toFixed(2)} s</div>}
                {timings.codeComplete && timings.submit && <div>code complete · {((timings.codeComplete - timings.submit) / 1000).toFixed(2)} s</div>}
              </div>
              {status === "error" && (
                <div className="space-y-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3" data-testid="generation-error">
                  <p className="text-xs leading-relaxed text-red-700 dark:text-red-200">{err || "Something went wrong while building this experiment."}</p>
                  <div className="flex gap-2">
                    <button data-testid="retry-generation" disabled={!lastRequest} onClick={() => lastRequest && generate(lastRequest.prompt, lastRequest.opts)} className="flex items-center gap-1.5 rounded-md bg-cyan px-3 py-1.5 text-xs font-semibold text-void hover:brightness-110 disabled:opacity-40"><RotateCcw className="size-3.5" />Try again</button>
                    <button onClick={() => useLab.getState().set({ view: "home", status: "idle" })} className="rounded-md border border-line px-3 py-1.5 text-xs text-ink hover:border-cyan">New experiment</button>
                  </div>
                </div>
              )}
            </div>
            <div className="relative h-[380px] overflow-hidden rounded-lg border border-line bg-deep">
              <div className="flex items-center justify-between border-b border-line px-3 py-1.5 text-[10px] uppercase tracking-widest text-slate2">
                <span>live model stream</span>
                <span className="h-1 w-24 nl-scan rounded" />
              </div>
              <pre className="nl-mono h-full overflow-hidden whitespace-pre-wrap break-all p-3 text-[11px] leading-relaxed text-cyan/80">
                {codeTail.slice(-2600) || "awaiting first token…"}
              </pre>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
