"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, ScanEye, X, Sparkles, AlertTriangle, ImagePlus, Camera } from "lucide-react";
import { interpretSketch, generate } from "@/lib/orchestrator";

/** Downscale any image to ≤1280 px JPEG so it stays small for the vision model (Groq limit ~4 MB). */
export async function fileToDataUrl(file: Blob, max = 1280): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("That file isn't an image the browser can open.")); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height); // transparent PNGs → white
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.86);
  } finally { URL.revokeObjectURL(url); }
}

/** Image-to-Laboratory: photo / screenshot / textbook figure → vision model → editable interpretation → generation. */
export function ImageModal({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: Blob | null }) {
  const [img, setImg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [interp, setInterp] = useState<any>(null);
  const [prompt, setPrompt] = useState("");
  const [hint, setHint] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async (f: Blob | null | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { setErr("Please choose an image file (PNG, JPG, WebP…)."); return; }
    setErr(null); setInterp(null);
    try { setImg(await fileToDataUrl(f)); } catch (e) { setErr((e as Error).message); }
  }, []);

  useEffect(() => { if (open && initial) void load(initial); }, [open, initial, load]);
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); void load(f); } };
    addEventListener("paste", onPaste);
    return () => removeEventListener("paste", onPaste);
  }, [open, load]);
  if (!open) return null;

  const interpret = async () => {
    if (!img) { setErr("Add an image first."); return; }
    setBusy(true); setErr(null);
    try {
      const i = await interpretSketch(img, hint ? `${hint} (this is an uploaded photo/diagram, not a drawing)` : "This is an uploaded photo / screenshot / textbook diagram, not a drawing.");
      setInterp(i); setPrompt(i.prompt);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm" data-testid="image-modal">
      <div className="flex h-full max-h-[760px] w-full max-w-[1200px] flex-col overflow-hidden rounded-2xl border border-line bg-deep shadow-2xl lg:flex-row">
        <div
          className={`relative flex min-h-[280px] min-w-0 flex-1 items-center justify-center bg-void ${drag ? "ring-2 ring-inset ring-cyan" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); void load(e.dataTransfer.files?.[0]); }}
        >
          {img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img} alt="uploaded" className="max-h-full max-w-full object-contain p-4" />
          ) : (
            <div className="space-y-3 p-8 text-center text-sm text-slate2">
              <ImagePlus className="mx-auto size-10 text-cyan/70" />
              <div className="font-heading text-base text-ink">Drop an image, paste it (Ctrl+V), or choose a file</div>
              <div className="text-xs">A photo of an apparatus or a real object, a textbook figure, a whiteboard, a handwritten equation or a screenshot of a question.</div>
              <div className="flex justify-center gap-2">
                <button onClick={() => fileRef.current?.click()} className="rounded-lg border border-cyan/50 px-3 py-1.5 text-xs text-cyan hover:bg-cyan/10">Choose image</button>
                <button onClick={() => camRef.current?.click()} className="flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs hover:border-cyan hover:text-cyan"><Camera className="size-3.5" />Camera</button>
              </div>
            </div>
          )}
          {img && <button onClick={() => { setImg(null); setInterp(null); }} className="absolute right-3 top-3 rounded-md bg-deep/80 px-2 py-1 text-[11px] text-slate2 hover:text-ink">Change image</button>}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        <aside className="flex max-h-[50%] w-full shrink-0 flex-col border-t border-line lg:max-h-none lg:w-[360px] lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <div className="text-[10px] uppercase tracking-[0.25em] text-cyan">Image-to-Laboratory</div>
              <div className="font-heading text-base">Turn a picture into a live lab</div>
            </div>
            <button onClick={onClose} className="text-slate2 hover:text-ink"><X className="size-5" /></button>
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-auto p-4 text-xs">
            <input value={hint} onChange={(e) => setHint(e.target.value)} placeholder="Optional: what should I focus on? (e.g. 'explain the lens')" className="w-full rounded-md border border-line bg-void px-2 py-1.5 outline-none focus:border-cyan" />
            <button data-testid="image-interpret" onClick={interpret} disabled={busy || !img} className="flex w-full items-center justify-center gap-2 rounded-lg border border-cyan/50 py-2 text-sm text-cyan hover:bg-cyan/10 disabled:opacity-50">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ScanEye className="size-4" />}Understand this image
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
                    <div className="mb-1 flex items-center gap-1 text-[10px] uppercase tracking-widest text-amber"><AlertTriangle className="size-3" />Assumptions — correct below</div>
                    <ul className="list-disc pl-4 text-slate2">{interp.ambiguities.map((a: string, i: number) => <li key={i}>{a}</li>)}</ul>
                  </div>
                )}
                <label className="block text-[10px] uppercase tracking-widest text-slate2">Experiment instruction (editable)</label>
                <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={6} className="w-full rounded-md border border-line bg-void p-2 text-xs outline-none focus:border-cyan" />
                <button data-testid="image-generate" onClick={() => { onClose(); void generate(prompt, { mode: "sketch" }); }} className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan py-2 text-sm font-semibold text-void hover:brightness-110"><Sparkles className="size-4" />Generate laboratory</button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
