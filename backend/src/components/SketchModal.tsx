"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Loader2, ScanEye, X, Sparkles, AlertTriangle } from "lucide-react";
import "@excalidraw/excalidraw/index.css";
import { interpretSketch, generate } from "@/lib/orchestrator";

const Excalidraw = dynamic(async () => (await import("@excalidraw/excalidraw")).Excalidraw, { ssr: false, loading: () => <div className="flex h-full items-center justify-center text-slate2"><Loader2 className="size-5 animate-spin" /></div> });

/** Sketch-to-Laboratory: Excalidraw → PNG → vision model → editable interpretation → generation. */
export function SketchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [api, setApi] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [interp, setInterp] = useState<any>(null);
  const [prompt, setPrompt] = useState("");
  const [hint, setHint] = useState("");
  const [err, setErr] = useState<string | null>(null);
  if (!open) return null;

  const interpret = async () => {
    if (!api) return;
    const elements = api.getSceneElements();
    if (!elements.length) { setErr("Draw something first."); return; }
    setBusy(true); setErr(null);
    try {
      const { exportToBlob } = await import("@excalidraw/excalidraw");
      const blob = await exportToBlob({ elements, appState: { ...api.getAppState(), exportBackground: true, viewBackgroundColor: "#ffffff", exportWithDarkMode: false }, files: api.getFiles(), mimeType: "image/png", maxWidthOrHeight: 1200 } as any);
      const dataUrl: string = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result as string); fr.readAsDataURL(blob); });
      const i = await interpretSketch(dataUrl, hint);
      setInterp(i); setPrompt(i.prompt);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm">
      <div className="flex h-full max-h-[860px] w-full max-w-[1400px] flex-col overflow-hidden rounded-2xl border border-line bg-deep shadow-2xl lg:flex-row">
        <div className="relative min-h-[320px] min-w-0 flex-1 bg-white" data-testid="sketch-canvas">
          <Excalidraw excalidrawAPI={(a: any) => setApi(a)} theme="light" initialData={{ appState: { viewBackgroundColor: "#ffffff", currentItemStrokeWidth: 2 } }} />
        </div>
        <aside className="flex max-h-[45%] w-full shrink-0 flex-col border-t border-line lg:max-h-none lg:w-[360px] lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <div className="text-[10px] uppercase tracking-[0.25em] text-cyan">Sketch-to-Laboratory</div>
              <div className="font-heading text-base">Draw an apparatus, circuit or algorithm</div>
            </div>
            <button onClick={onClose} className="text-slate2 hover:text-ink"><X className="size-5" /></button>
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-auto p-4 text-xs">
            <input value={hint} onChange={(e) => setHint(e.target.value)} placeholder="Optional note (e.g. 'the zigzag is a 10 Ω resistor')" className="w-full rounded-md border border-line bg-void px-2 py-1.5 outline-none focus:border-cyan" />
            <button data-testid="sketch-interpret" onClick={interpret} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg border border-cyan/50 py-2 text-sm text-cyan hover:bg-cyan/10 disabled:opacity-50">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ScanEye className="size-4" />}Interpret with vision model
            </button>
            {err && <div className="rounded border border-red-500/40 bg-red-500/10 p-2 text-red-300">{err}</div>}
            {interp && (
              <div className="space-y-3">
                <div>
                  <div className="font-heading text-sm text-ink">{interp.title}</div>
                  <p className="mt-1 text-slate2">{interp.description}</p>
                </div>
                {interp.components?.length > 0 && <div className="flex flex-wrap gap-1">{interp.components.map((c: string, i: number) => <span key={i} className="rounded bg-panel px-1.5 py-0.5 text-[10px] text-ink">{c}</span>)}</div>}
                {interp.ambiguities?.length > 0 && (
                  <div className="rounded border border-amber/40 bg-amber/5 p-2">
                    <div className="mb-1 flex items-center gap-1 text-[10px] uppercase tracking-widest text-amber"><AlertTriangle className="size-3" />Ambiguities — correct below</div>
                    <ul className="list-disc pl-4 text-slate2">{interp.ambiguities.map((a: string, i: number) => <li key={i}>{a}</li>)}</ul>
                  </div>
                )}
                <label className="block text-[10px] uppercase tracking-widest text-slate2">Experiment instruction (editable)</label>
                <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={6} className="w-full rounded-md border border-line bg-void p-2 text-xs outline-none focus:border-cyan" />
                <button onClick={() => { onClose(); void generate(prompt, { mode: "sketch" }); }} className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan py-2 text-sm font-semibold text-void hover:brightness-110"><Sparkles className="size-4" />Generate laboratory</button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
