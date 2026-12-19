"use client";
import { useEffect, useRef, useState } from "react";
import { Tags, Hand, Camera, CameraOff, Undo2, RotateCcw, X, Scissors, Move3d, ScanEye, Orbit, Loader2, GraduationCap, Focus, FlipHorizontal } from "lucide-react";
import { useLab } from "@/lib/store";
import { askProfessor } from "@/lib/orchestrator";
import { useHolo, setMode, startCamera, stopCamera, closeHolo, holoCmd, cursors, landmarksRef, getVideo, type HoloMode } from "@/lib/holo/engine";

const MODES: [HoloMode, string, any, string][] = [
  ["explore", "Explore", Orbit, "Pinch + move to rotate · two-hand pinch to zoom · point & hold to select"],
  ["dissect", "Dissect", Scissors, "Pinch + move to slide the cutting plane through the model"],
  ["separate", "Separate", Move3d, "Point at a part (it glows) · pinch to grab it · move · open fingers to drop"],
  ["xray", "X-Ray", ScanEye, "Everything turns see-through · point & hold to select a part — it stays solid"],
];
const HAND_EDGES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

/** Gesture-controlled inspection of the CURRENT 3D experiment (any generated scene). Overlays the viewport. */
export function HoloLab() {
  const ui = useHolo();
  const selected = useLab((s) => s.selected);
  const appId = useLab((s) => s.app?.id);
  const overlay = useRef<HTMLCanvasElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [tips, setTips] = useState(true);

  // refresh capabilities when the experiment changes
  // new experiment while open → re-label its parts (labels on by default)
  useEffect(() => { const s = useHolo.getState().scene; if (ui.open) void holoCmd("labels", { on: s?.labels !== false, mode: s?.labelMode ?? "focus" }); }, [ui.open, appId]);
  // release the camera when the component unmounts
  useEffect(() => () => stopCamera(), []);

  // cursor + camera preview drawing loop (refs only, no React re-renders)
  useEffect(() => {
    if (!ui.open) return;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = overlay.current;
      if (c) {
        const r = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio);
        if (c.width !== Math.round(r.width * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
        const g = c.getContext("2d")!;
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
        for (const k of cursors) {
          const x = k.x * r.width, y = k.y * r.height;
          const col = k.pinch ? "#FFB454" : k.gesture === "point" ? "#58E5FF" : "rgba(232,237,245,0.85)";
          g.lineWidth = 2; g.strokeStyle = col; g.beginPath(); g.arc(x, y, k.pinch ? 9 : 14, 0, Math.PI * 2); g.stroke();
          g.fillStyle = col; g.beginPath(); g.arc(x, y, k.pinch ? 5 : 2.5, 0, Math.PI * 2); g.fill();
          g.font = "10px ui-monospace, monospace"; g.fillText(k.pinch ? "grab" : k.gesture === "point" ? "point" : k.gesture === "open" ? "open" : "", x + 16, y + 4);
        }
      }
      const p = preview.current, v = getVideo();
      if (p && v && v.readyState >= 2) {
        const g = p.getContext("2d")!;
        g.save(); g.translate(p.width, 0); g.scale(-1, 1); g.drawImage(v, 0, 0, p.width, p.height); g.restore();
        g.strokeStyle = "#58E5FF"; g.fillStyle = "#FFB454"; g.lineWidth = 1.5;
        for (const h of landmarksRef.hands) {
          g.beginPath();
          for (const [a, b] of HAND_EDGES) { g.moveTo(h[a].x * p.width, h[a].y * p.height); g.lineTo(h[b].x * p.width, h[b].y * p.height); }
          g.stroke();
          for (const q of h) { g.beginPath(); g.arc(q.x * p.width, q.y * p.height, 1.8, 0, 7); g.fill(); }
        }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [ui.open]);

  if (!ui.open) return null;
  const sc = ui.scene;
  const modeInfo = MODES.find((m) => m[0] === ui.mode)!;
  const single = sc && sc.scene3d && sc.parts < 2;

  return (
    <>
      <canvas ref={overlay} className="pointer-events-none absolute inset-0 z-20 h-full w-full" data-testid="holo-cursor" />
      {/* camera preview + tracking status */}
      <div className="absolute left-3 top-3 z-30 w-[200px] overflow-hidden rounded-xl border border-line bg-deep/85 shadow-xl backdrop-blur" data-testid="holo-status">
        {ui.camera === "on" && ui.showVideo && <canvas ref={preview} width={200} height={150} className="block h-[150px] w-[200px] bg-black" />}
        <div className="space-y-0.5 px-2.5 py-1.5 text-[10px] text-slate2">
          <div className="flex items-center gap-1.5">
            <span className={`size-1.5 rounded-full ${ui.camera === "on" ? (ui.hands ? "bg-emerald-400" : "bg-amber") : ui.camera === "loading" ? "bg-cyan animate-pulse" : "bg-slate2/50"}`} />
            {ui.camera === "on" ? (ui.hands ? `${ui.hands} hand${ui.hands > 1 ? "s" : ""} tracked` : "Show your hand to the camera") : ui.camera === "loading" ? "Loading hand tracker…" : "Camera off — mouse works"}
          </div>
          {ui.camera === "on" && <div className="nl-mono">{ui.fps} Hz · {ui.delegate} · {ui.gesture}</div>}
          {ui.error && <div className="text-amber">{ui.error}</div>}
        </div>
      </div>

      {/* selected / hovered part */}
      {(selected || ui.hover) && (
        <div className="absolute right-3 top-3 z-30 max-w-[260px] rounded-xl border border-line bg-deep/85 p-2.5 text-xs shadow-xl backdrop-blur">
          {ui.hover && <div className="text-[10px] uppercase tracking-widest text-amber">Pointing at · {ui.hover}</div>}
          {selected && (
            <>
              <div className="mt-0.5 font-heading text-sm text-ink">{selected.name}</div>
              {selected.description && <div className="mt-0.5 text-[11px] text-slate2">{selected.description}</div>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button onClick={() => void askProfessor(`Explain the "${selected.name}" in this model: what it is, what it does and how it connects to the neighbouring parts. Only describe what this model actually shows; say so if something is simplified.`)} className="flex items-center gap-1 rounded-md bg-cyan/15 px-2 py-1 text-[11px] text-cyan hover:bg-cyan/25"><GraduationCap className="size-3.5" />Ask tutor</button>
                <button onClick={() => void holoCmd("isolate", { on: !sc?.isolated })} className="flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] hover:border-violet"><Focus className="size-3.5" />{sc?.isolated ? "Show all" : "Isolate"}</button>
              </div>
            </>
          )}
        </div>
      )}

      {/* step-by-step guide for separating parts */}
      {ui.mode === "separate" && (
        <Draggable className="absolute bottom-[132px] left-3 z-30 w-[250px] rounded-xl border border-violet/40 bg-deep/90 p-3 text-[11px] text-slate2 shadow-xl backdrop-blur" testId="holo-separate-guide" title="How to separate a part">
          {single ? (
            <p>This model is one solid piece, so it has no parts to pull out. Try <b className="text-ink">Dissect</b> to cut it open, or regenerate it — new models are built from named parts.</p>
          ) : (
            <ol className="list-decimal space-y-1 pl-4">
              <li><b className="text-ink">Point ☝️</b> your index finger at a part — it glows <span className="text-amber">orange</span> and its name appears.</li>
              <li><b className="text-ink">Pinch 🤏</b> thumb + index together to grab it.</li>
              <li><b className="text-ink">Move your hand</b> to pull the part out of the model.</li>
              <li><b className="text-ink">Open your fingers 🖐️</b> to drop it there.</li>
              <li>Use the <b className="text-ink">Explode</b> slider to pull all parts apart at once; <b className="text-ink">Undo</b> or <b className="text-ink">Restore</b> puts them back.</li>
            </ol>
          )}
          <div className="mt-1.5 text-slate2/80">Mouse: just drag a part. <b className="text-ink">Reassemble</b> flies every part back into place.</div>
        </Draggable>
      )}

      {/* onboarding */}
      {tips && (
        <Draggable className="absolute left-[30%] top-3 z-30 w-[min(420px,60%)] rounded-xl border border-cyan/30 bg-deep/90 p-3 text-[11px] text-slate2 shadow-xl backdrop-blur" title="How to use your hands" onClose={() => setTips(false)}>
          <ul className="space-y-0.5">
            <li>🤏 <b className="text-ink">Pinch</b> (thumb + index) and move = grab: rotate, drag a part or slide the cut</li>
            <li>🤏🤏 <b className="text-ink">Pinch with both hands</b> and pull apart / together = zoom</li>
            <li>☝️ <b className="text-ink">Point</b> = highlight a part · hold still ~1 s = select it</li>
            <li>🖐️ <b className="text-ink">Open your fingers</b> = drop / release. Losing your hand releases safely.</li>
          </ul>
          <div className="mt-1 text-slate2/80">Mouse works too: drag to rotate (Explore), drag parts (Separate), drag to cut (Dissect).</div>
        </Draggable>
      )}

      {/* control bar */}
      <div className="absolute bottom-3 left-1/2 z-30 w-[min(760px,96%)] -translate-x-1/2 rounded-2xl border border-line bg-deep/90 p-2 shadow-2xl backdrop-blur" data-testid="holo-bar">
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 flex items-center gap-1 px-1 font-heading text-xs text-ink"><Hand className="size-4 text-cyan" />HoloLab</span>
          {MODES.map(([id, label, Icon]) => (
            <button key={id} data-testid={`holo-mode-${id}`} onClick={() => void setMode(id)} className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] ${ui.mode === id ? "bg-cyan/15 text-cyan" : "text-slate2 hover:text-ink"}`}><Icon className="size-3.5" />{label}</button>
          ))}
          <div className="ml-auto flex items-center gap-1">
            <button title={ui.camera === "on" ? "Turn camera off" : "Turn camera on (hand tracking)"} onClick={() => (ui.camera === "on" ? stopCamera() : void startCamera())} className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] ${ui.camera === "on" ? "bg-emerald-400/15 text-emerald-300" : "border border-cyan/50 text-cyan"}`} data-testid="holo-camera">
              {ui.camera === "loading" ? <Loader2 className="size-3.5 animate-spin" /> : ui.camera === "on" ? <Camera className="size-3.5" /> : <CameraOff className="size-3.5" />}{ui.camera === "on" ? "Camera on" : "Start camera"}
            </button>
            <button title="Part names: only the selected/pointed part → all parts (overlaps hidden) → off" onClick={() => void holoCmd("labels", !sc?.labels ? { on: true, mode: "focus" } : sc.labelMode === "focus" ? { on: true, mode: "all" } : { on: false })} className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] ${sc?.labels ? "bg-violet/15 text-violet" : "text-slate2 hover:text-ink"}`} data-testid="holo-labels"><Tags className="size-3.5" />{!sc?.labels ? "Labels off" : sc.labelMode === "all" ? "All labels" : "Label: selected"}</button>
            <button title="Undo" onClick={() => void holoCmd("undo")} disabled={!sc?.undo} className="rounded-lg p-1.5 text-slate2 hover:text-ink disabled:opacity-40"><Undo2 className="size-4" /></button>
            <button title="Restore the whole model" onClick={() => void holoCmd("restore")} className="flex items-center gap-1 rounded-lg border border-line px-2 py-1.5 text-[11px] hover:border-amber hover:text-amber" data-testid="holo-restore"><RotateCcw className="size-3.5" />Restore</button>
            <button title="Close HoloLab" onClick={closeHolo} className="rounded-lg p-1.5 text-slate2 hover:text-ink"><X className="size-4" /></button>
          </div>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 px-1 text-[11px] text-slate2">
          <span className="text-slate2/90">{modeInfo[3]}</span>
          {ui.mode === "dissect" && (
            <span className="flex items-center gap-1.5">
              {(["x", "y", "z"] as const).map((a) => <button key={a} onClick={() => void holoCmd("clip", { axis: a, on: true })} className={`rounded px-1.5 py-0.5 uppercase ${sc?.clip && sc.clipAxis === a ? "bg-cyan/15 text-cyan" : "border border-line"}`}>{a}</button>)}
              <input type="range" min={0} max={1} step={0.01} value={sc?.clipPos ?? 0.5} onChange={(e) => void holoCmd("clip", { pos: Number(e.target.value), on: true })} className="w-28 accent-cyan" data-testid="holo-clip" />
              <button title="Flip which side is cut away" onClick={() => void holoCmd("clip", { flip: !sc?.clipFlip, on: true })} className="rounded border border-line p-0.5"><FlipHorizontal className="size-3.5" /></button>
              {sc?.clip && <button onClick={() => void holoCmd("clip", { on: false })} className="rounded border border-line px-1.5 py-0.5">Uncut</button>}
            </span>
          )}
          {ui.mode === "separate" && (
            <span className="flex items-center gap-1.5">
              <button onClick={() => void holoCmd("reassemble")} disabled={!!single} className="flex items-center gap-1 rounded border border-violet/50 px-1.5 py-0.5 text-violet hover:bg-violet/10 disabled:opacity-40" data-testid="holo-reassemble"><RotateCcw className="size-3" />Reassemble</button>
              Explode <input type="range" min={0} max={1} step={0.05} defaultValue={sc?.explode ?? 0} onChange={(e) => void holoCmd("explode", { amount: Number(e.target.value) })} className="w-28 accent-violet" disabled={!!single} data-testid="holo-explode" />
            </span>
          )}
          {ui.mode === "xray" && (
            <span className="flex items-center gap-1.5">
              Opacity <input type="range" min={0.05} max={0.8} step={0.05} defaultValue={0.22} onChange={(e) => void holoCmd("xray", { on: true, opacity: Number(e.target.value) })} className="w-24 accent-cyan" />
            </span>
          )}
          <span className="ml-auto flex items-center gap-1.5">
            Sensitivity <input type="range" min={0.4} max={2} step={0.1} value={ui.sensitivity} onChange={(e) => useHolo.setState({ sensitivity: Number(e.target.value) })} className="w-20 accent-cyan" />
          </span>
        </div>
        {sc && (
          <div className="mt-1 px-1 text-[10px] text-slate2/80">
            {!sc.scene3d ? "This experiment is 2D — HoloLab needs a 3D scene." : single ? "This model is a single piece: rotate, zoom, cut and X-ray work, but there are no separate components to pull apart." : `${sc.parts} separable components${sc.named ? ` (${sc.named} named)` : ""} · inspection only — moving or cutting parts never changes the simulation's numbers.`}
          </div>
        )}
        {ui.note && <div className="mt-1 rounded bg-panel px-2 py-1 text-[11px] text-amber">{ui.note}</div>}
      </div>
    </>
  );
}

/** A floating card that can be moved by dragging its title bar (pointer events; stays inside the viewport). */
function Draggable({ title, className, children, onClose, testId }: { title: string; className: string; children: React.ReactNode; onClose?: () => void; testId?: string }) {
  const [off, setOff] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  return (
    <div className={className} style={{ transform: `translate(${off.x}px, ${off.y}px)` }} data-testid={testId}>
      <div
        className="-mx-1 -mt-1 mb-1.5 flex cursor-grab select-none items-center justify-between rounded px-1 py-0.5 font-heading text-sm text-ink active:cursor-grabbing"
        title="Drag to move"
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y }; }}
        onPointerMove={(e) => { const d = drag.current; if (d) setOff({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y }); }}
        onPointerUp={() => { drag.current = null; }}
      >
        <span className="flex items-center gap-1.5"><span className="text-slate2/60">⠿</span>{title}</span>
        {onClose && <button onPointerDown={(e) => e.stopPropagation()} onClick={onClose} className="text-slate2 hover:text-ink"><X className="size-4" /></button>}
      </div>
      {children}
    </div>
  );
}
