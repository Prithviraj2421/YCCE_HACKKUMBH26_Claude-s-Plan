"use client";
// Viewport input controls: opt-in webcam Hands, Dissect mode, mouse "Move", printed-card AR.
// Cursors are drawn on a canvas from a mutable map (never React state per frame).
import { useEffect, useRef, useState } from "react";
import { Hand, Scissors, Move, CreditCard, Loader2, X, Video, VideoOff, Crosshair, Link2, Unlink, LocateFixed, HelpCircle, ScanFace } from "lucide-react";
import { useLab } from "@/lib/store";
import { setInteractionMode } from "@/lib/orchestrator";
import { cursors } from "@/lib/hands/input";
import { cameraVideo, stopCamera, acquireCamera, releaseCamera } from "@/lib/hands/camera";
import { runtimeHost } from "@/lib/runtime/host";

// loaded modules are remembered so cleanup never triggers a late, deferred stop
let handsMod: typeof import("@/lib/hands/tracker") | null = null;
let cardsMod: typeof import("@/lib/ar/cards") | null = null;
const lazyHands = async () => (handsMod ??= await import("@/lib/hands/tracker"));
const lazyCards = async () => (cardsMod ??= await import("@/lib/ar/cards"));

export function HandControls({ viewRef }: { viewRef: React.RefObject<HTMLDivElement | null> }) {
  const hands = useLab((s) => s.hands);
  const mode = useLab((s) => s.mode);
  const mouseGrab = useLab((s) => s.mouseGrab);
  const ar = useLab((s) => s.ar);
  const app = useLab((s) => s.app);
  const [preview, setPreview] = useState(true);
  const [cardsOpen, setCardsOpen] = useState(false);
  const passthrough = useLab((s) => s.passthrough);
  const [ptBusy, setPtBusy] = useState(false);
  // AR view: live camera behind the model + hand control, so you dissect it "in front of you"
  const toggleAR = async () => {
    const set = useLab.getState().set;
    if (passthrough) {
      await runtimeHost.get()?.send("set-mode", { passthrough: false }).catch(() => {});
      if (useLab.getState().ar.status !== "on") runtimeHost.get()?.setTransparent(false);
      set({ passthrough: false }); releaseCamera(); return;
    }
    setPtBusy(true);
    try {
      await acquireCamera();
      set({ passthrough: true });
      runtimeHost.get()?.setTransparent(true);
      await runtimeHost.get()?.send("set-mode", { passthrough: true });
      if (useLab.getState().hands.status !== "on") { const m = await lazyHands(); m.setViewElement(viewRef.current); void m.startHands(); }
    } catch (e) { set({ hands: { ...useLab.getState().hands, status: "error", error: (e as Error).message } }); }
    finally { setPtBusy(false); }
  };
  const [guide, setGuide] = useState<null | GuideTab>(null);
  const [legend, setLegend] = useState(true);
  const held = useLab((s) => s.handsLast);
  // leaving the lab: stop only what is actually running, synchronously (no deferred imports)
  useEffect(() => () => {
    const st = useLab.getState();
    if (st.hands.status === "on" || st.hands.status === "starting") handsMod?.stopHands("left the lab");
    if (st.ar.status === "on" || st.ar.status === "starting") void cardsMod?.stopCards();
    if (st.passthrough) { st.set({ passthrough: false }); stopCamera(); }
  }, []);
  const toggleHands = async () => {
    const m = await lazyHands();
    if (hands.status === "on" || hands.status === "starting") m.stopHands();
    else { m.setViewElement(viewRef.current); await m.startHands(); }
  };
  const toggleCards = async () => {
    const m = await lazyCards();
    if (ar.status === "on" || ar.status === "starting") { await m.stopCards(); setCardsOpen(false); }
    else if (viewRef.current) { setCardsOpen(true); await m.startCards(viewRef.current); }
  };
  const chip = "flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] backdrop-blur transition";
  const off = "border-line bg-deep/80 text-slate2 hover:border-cyan/60 hover:text-ink";
  const on = "border-cyan/70 bg-cyan/10 text-cyan";
  return (
    <>
      <HandOverlay viewRef={viewRef} />
      {hands.status === "on" && preview && !passthrough && <CameraPreview />}
      {guide && <GuidePanel tab={guide} setTab={setGuide} onClose={() => setGuide(null)} />}
      {(hands.status === "on" || mode === "dissect") && legend && !guide && (
        <div className="absolute left-1/2 top-2 z-20 flex max-w-[95%] -translate-x-1/2 items-center gap-3 overflow-x-auto whitespace-nowrap rounded-full border border-cyan/40 bg-deep/90 px-3 py-1.5 text-[12px] text-ink shadow-lg backdrop-blur" data-testid="hands-legend">
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${mode === "dissect" ? "bg-amber/20 text-amber" : "bg-cyan/15 text-cyan"}`}>{mode === "dissect" ? "Dissect · parts" : "Normal · whole object"}</span>
          {hands.status === "on" ? <>
            <span>🤏 <b>Pinch</b> = grab</span><span>✋ <b>Open</b> = drop</span><span>💨 <b>Flick + open</b> = throw / swing</span><span>🤏🤏 <b>Two hands</b> = zoom / turn</span><span>🤏 <b>empty space</b> = turn view</span>
          </> : <span>Drag a part out with the mouse — it stays out</span>}
          {held?.phase === "down" && held.ok && <span className="text-amber">holding {held.target}</span>}
          <button className="text-cyan underline" onClick={() => setGuide(mode === "dissect" ? "dissect" : "hands")}>Help</button>
          <button className="text-slate2 hover:text-ink" onClick={() => setLegend(false)} aria-label="Hide tips"><X className="size-3" /></button>
        </div>
      )}
      <div className="absolute bottom-2 right-2 z-20 flex flex-wrap items-center justify-end gap-1.5" data-testid="input-controls">
        {hands.status === "on" && (
          <span className="nl-mono rounded-md border border-line bg-deep/80 px-2 py-1 text-[10px] text-slate2" title="detections per second · inference time · hands in view" data-testid="hands-stats">
            <span className="mr-1 inline-block size-1.5 animate-pulse rounded-full bg-red-500 align-middle" />camera on · {hands.rate}/s · {hands.inferMs ?? 0} ms · {hands.count} ✋
          </span>
        )}
        {hands.status === "on" && <button className={`${chip} ${off}`} onClick={() => setPreview((p) => !p)} title="Show/hide mirrored camera preview">{preview ? <VideoOff className="size-3.5" /> : <Video className="size-3.5" />}</button>}
        <button data-testid="hands-toggle" disabled={!app} className={`${chip} ${hands.status === "on" ? on : off}`} onClick={() => void toggleHands()} title="Webcam hand control (pinch thumb + index to grab). Camera frames never leave this browser.">
          {hands.status === "starting" ? <Loader2 className="size-3.5 animate-spin" /> : <Hand className="size-3.5" />}Hands{hands.status === "on" ? ": on" : ""}
        </button>
        <button data-testid="mode-dissect" disabled={!app} className={`${chip} ${mode === "dissect" ? "border-amber/70 bg-amber/10 text-amber" : off}`} onClick={() => void setInteractionMode({ mode: mode === "dissect" ? "interact" : "dissect" })} title="Dissect: grab individual parts of segmented models and pull them apart (two hands on the model = explode)">
          <Scissors className="size-3.5" />Dissect
        </button>
        <button data-testid="mouse-grab" disabled={!app} className={`${chip} ${mouseGrab ? on : off}`} onClick={() => void setInteractionMode({ mouseGrab: !mouseGrab })} title="Mouse/touch: drag objects instead of orbiting (empty space still orbits)">
          <Move className="size-3.5" />Move
        </button>
        <button data-testid="ar-view-toggle" disabled={!app || ptBusy} className={`${chip} ${passthrough ? "border-emerald-400/70 bg-emerald-400/10 text-emerald-300" : off}`} onClick={() => void toggleAR()} title="AR view: your camera behind the model + hand control — dissect it in front of you">
          {ptBusy ? <Loader2 className="size-3.5 animate-spin" /> : <ScanFace className="size-3.5" />}AR{passthrough ? ": on" : ""}
        </button>
        <button data-testid="guide-toggle" className={`${chip} ${guide ? on : off}`} onClick={() => setGuide(guide ? null : "hands")} title="How to use hands, dissection, mouse and cards">
          <HelpCircle className="size-3.5" />Guide
        </button>
        <button data-testid="cards-toggle" disabled={!app} className={`${chip} ${ar.status === "on" ? on : off}`} onClick={() => void toggleCards()} title="Printed-card AR (two cards, see AR_CARDS.md). Off by default.">
          {ar.status === "starting" ? <Loader2 className="size-3.5 animate-spin" /> : <CreditCard className="size-3.5" />}Cards
        </button>
      </div>
      {(hands.status === "error" || ar.error) && (
        <div className="absolute bottom-11 right-2 z-20 max-w-xs rounded-md border border-amber/50 bg-deep/95 p-2 text-[11px] text-amber" data-testid="input-error">
          {hands.status === "error" ? hands.error : ar.error} <span className="text-slate2">Mouse and keyboard controls still work.</span>
          <button className="ml-1 align-middle text-slate2 hover:text-ink" onClick={() => useLab.getState().set({ hands: { ...hands, status: hands.status === "error" ? "off" : hands.status, error: null }, ar: { ...ar, error: null } })}><X className="inline size-3" /></button>
        </div>
      )}
      {cardsOpen && ar.status === "on" && <CardsPanel />}
    </>
  );
}

function CameraPreview() {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { const v = cameraVideo(); if (ref.current && v?.srcObject) { ref.current.srcObject = v.srcObject; void ref.current.play().catch(() => {}); } }, []);
  return <video ref={ref} muted playsInline className="pointer-events-none absolute bottom-11 right-2 z-20 h-24 w-32 rounded-md border border-line object-cover opacity-80 [transform:scaleX(-1)]" data-testid="camera-preview" />;
}

/** Full-viewport, unmirrored camera behind the transparent sandbox (printed-card AR only). */
export function CardsBackdrop() {
  const status = useLab((s) => s.ar.status);
  const passthrough = useLab((s) => s.passthrough);
  const show = status === "on" || passthrough;
  const mirror = status !== "on"; // AR view is a mirror (your hands line up with the cursors); cards use the true camera image
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { const v = cameraVideo(); if (show && ref.current && v?.srcObject) { ref.current.srcObject = v.srcObject; void ref.current.play().catch(() => {}); } }, [show]);
  if (!show) return null;
  return <video ref={ref} muted playsInline className={`absolute inset-0 h-full w-full object-cover ${mirror ? "[transform:scaleX(-1)]" : ""}`} data-testid="ar-backdrop" />;
}

function CardsPanel() {
  const ar = useLab((s) => s.ar);
  const objects = useLab((s) => s.objects.filter((o) => !o.isPart));
  const [cards, setCards] = useState<any>(null);
  useEffect(() => { void lazyCards().then(setCards); }, []);
  if (!cards) return null;
  return (
    <div className="absolute right-2 top-2 z-20 w-64 space-y-2 rounded-lg border border-line bg-deep/95 p-2 text-[11px] text-ink backdrop-blur" data-testid="cards-panel">
      <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-slate2">Printed cards<button onClick={() => void cards.recenterCards()} title="Re-centre the experiment on the visible cards" className="flex items-center gap-1 normal-case tracking-normal text-cyan"><LocateFixed className="size-3" />recentre</button></div>
      {([0, 1] as const).map((c) => (
        <div key={c} className="flex items-center gap-1.5">
          <span className={`size-2 rounded-full ${ar.cards[c] ? "bg-emerald-400" : "bg-slate2/40"}`} title={ar.cards[c] ? "tracked" : "not visible"} />
          <span className="w-10 text-slate2">Card {c + 1}</span>
          <select value={ar.binds[c] ?? ""} onChange={(e) => void cards.bindCard(c, e.target.value || null)} className="min-w-0 flex-1 rounded border border-line bg-void px-1 py-0.5">
            <option value="">— object —</option>
            {objects.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <button disabled={!ar.binds[c] || (!ar.cards[c] && !ar.attached[c])} onClick={() => void cards.attachCard(c, !ar.attached[c])} className={`rounded border px-1.5 py-0.5 ${ar.attached[c] ? "border-amber/60 text-amber" : "border-line text-slate2 hover:text-ink"} disabled:opacity-40`} title={ar.attached[c] ? "Release to physics" : "Attach object to card"}>
            {ar.attached[c] ? <Unlink className="size-3" /> : <Link2 className="size-3" />}
          </button>
        </div>
      ))}
      {ar.attached.some((a, i) => a && !ar.cards[i]) && <div className="text-amber">Card lost — simulation paused; show the card again.</div>}
    </div>
  );
}

function HandOverlay({ viewRef }: { viewRef: React.RefObject<HTMLDivElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const status = useLab((s) => s.hands.status);
  useEffect(() => {
    if (status !== "on" && !(window as any).__NL_SYNTH_CURSORS) return;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = canvas.current, v = viewRef.current; if (!c || !v) return;
      const r = v.getBoundingClientRect(); const dpr = Math.min(2, devicePixelRatio || 1);
      if (c.width !== Math.round(r.width * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
      const ctx = c.getContext("2d")!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, r.width, r.height);
      const hover = useLab.getState().hover;
      for (const p of cursors.values()) {
        if (!p.inView && !p.held) continue;
        const x = p.x * r.width, y = p.y * r.height;
        const held = !!p.held;
        ctx.lineWidth = 2; ctx.strokeStyle = held ? "#FFB454" : p.pinched ? "#FFB454" : "#58E5FF";
        ctx.beginPath(); ctx.arc(x, y, held ? 9 : 14, 0, Math.PI * 2); ctx.stroke();
        if (held || p.pinched) { ctx.fillStyle = "rgba(255,180,84,.35)"; ctx.fill(); }
        const name = p.held ?? hover[p.id];
        if (name) { ctx.font = "11px ui-monospace, monospace"; ctx.fillStyle = "rgba(7,9,15,.8)"; const w = ctx.measureText(name).width + 10; ctx.fillRect(x + 16, y - 9, w, 18); ctx.fillStyle = held ? "#FFB454" : "#E8EDF5"; ctx.fillText(name, x + 21, y + 4); }
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [status, viewRef]);
  return <canvas ref={canvas} className="pointer-events-none absolute inset-0 z-[15] h-full w-full" data-testid="hand-overlay" />;
}

export { Crosshair };

type GuideTab = "hands" | "dissect" | "mouse" | "cards";
const GUIDE: Record<GuideTab, { title: string; steps: string[]; rows: [string, string][]; tips: string[] }> = {
  hands: {
    title: "Control with your hands",
    steps: ["Click Hands and allow the camera.", "Hold one hand up, palm facing the screen, 40–80 cm away.", "A ring follows the point between your thumb and first finger."],
    rows: [
      ["🤏 Pinch", "Touch thumb and first finger → grab what is under the ring"],
      ["🤏 → move", "Keep pinching and move your hand → the object moves"],
      ["✋ Open", "Let go → it stays where you left it (moving bodies continue with your hand's speed)"],
      ["🤏 → flick → ✋", "Physics: grab a pendulum bob, ball or cart, move fast and let go → it swings / flies / rolls with that speed"],
      ["🤏🤏 Apart", "Pinch with both hands and pull apart → zoom in (bigger)"],
      ["🤏🤏 Together", "Push hands together → zoom out (smaller)"],
      ["🤏🤏 Turn", "Turn both hands like a steering wheel → rotate"],
      ["🤏 + 🤏", "One hand on each of two objects → move both separately"],
      ["🤏 empty space", "Pinch where there is no object and move → turn the whole view"],
      ["🤏🤏 empty space", "Both hands on empty space, apart / together → camera zoom in / out"],
      ["AR button", "Your camera appears behind the model — dissect it in front of you with your hands"],
    ],
    tips: [
      "Second hand can pinch anywhere — it joins the object your first hand is holding.",
      "If the object has a science value linked (e.g. mass), two hands change that value instead — the Inspector shows this under “Hand interactions”.",
      "Good light, one clear hand per side. Hold the pinch firmly for a moment.",
      "No camera? Inspector has − + ⟲ ⟳ buttons; with the mouse use Shift + wheel (zoom) and Alt + wheel (rotate).",
      "Heart & lungs show live blood flow automatically: arrows give the direction, the glowing part and label show where the blood is now (red = oxygen-rich, blue = oxygen-poor). Inspector → heart-rate slider or Stop.",
      "Reset (Inspector) puts every object back to its original place and size.",
      "Camera pictures never leave your computer. Click Hands again to switch the camera off.",
    ],
  },
  dissect: {
    title: "Take an organ apart",
    steps: ["Click Dissect (it turns amber).", "Pinch or mouse-drag a part and pull it out.", "Let go — the part stays separated."],
    rows: [
      ["🤏 One hand", "Pull one part out"],
      ["🤏🤏 Two hands", "Zoom and turn the part you are holding"],
      ["Part list", "Inspector tab → click any part, even hidden ones"],
      ["Isolate", "Show only that part · Show all brings the rest back"],
      ["Explode", "Slider spreads all parts apart"],
      ["Blood flow", "Heart / lungs: ▶ Show live blood flow, change the heart rate"],
      ["Undo / Reassemble / Reset", "Undo last move · put this organ back · put everything back"],
    ],
    tips: ["Switch Dissect off to move or zoom the whole organ again.", "Moving parts is for looking only — it never changes the simulation.", "You can ask the Professor: “isolate the mitral valve”."],
  },
  mouse: {
    title: "Mouse",
    steps: ["Click an object to select it.", "Drag empty space to turn the view, scroll to zoom."],
    rows: [
      ["Move button", "Drag objects with the mouse instead of turning the view"],
      ["Dissect", "Drag parts out with the mouse — they stay out"],
      ["Drag a physics body", "Pendulum bob, ball, cart… drag fast and release to swing / throw (works with Move off)"],
      ["Right-drag", "Slide the view"],
      ["Shift + wheel", "Zoom the selected object"],
      ["Alt + wheel", "Rotate the selected object"],
    ],
    tips: ["Mouse, keyboard and sliders always work, even with the camera off."],
  },
  cards: {
    title: "Printed cards (AR)",
    steps: ["Print card1.png and card2.png (public/vendor/mindar/cards), about 8–10 cm wide.", "Click Cards — your camera view appears behind the experiment.", "Pick an object for each card, show the card (dot turns green), click 🔗."],
    rows: [
      ["🔗 Link", "Moving the card moves that object"],
      ["Unlink", "Let the object go back to normal physics"],
      ["Recentre", "Put the experiment on the visible cards"],
    ],
    tips: ["If a linked card goes out of view, the simulation pauses until it comes back.", "Click Cards again to return to the normal view."],
  },
};

function GuidePanel({ tab, setTab, onClose }: { tab: GuideTab; setTab: (t: GuideTab) => void; onClose: () => void }) {
  const g = GUIDE[tab];
  return (
    <div className="absolute inset-x-4 bottom-12 top-4 z-30 mx-auto flex max-w-xl flex-col overflow-hidden rounded-xl border border-line bg-deep/97 shadow-2xl backdrop-blur" role="dialog" aria-label="Interaction guide" data-testid="guide-panel">
      <div className="flex items-center gap-1 border-b border-line px-2 py-1.5">
        {(Object.keys(GUIDE) as GuideTab[]).map((k) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-md px-2.5 py-1 text-[11px] ${tab === k ? "bg-cyan/15 text-cyan" : "text-slate2 hover:text-ink"}`}>
            {k === "hands" ? "Hands" : k === "dissect" ? "Dissect" : k === "mouse" ? "Mouse" : "Cards"}
          </button>
        ))}
        <button onClick={onClose} className="ml-auto rounded p-1 text-slate2 hover:text-ink" aria-label="Close guide"><X className="size-4" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        <div className="mb-2 font-heading text-base text-ink">{g.title}</div>
        <ol className="mb-3 space-y-1">{g.steps.map((t, i) => <li key={t} className="flex gap-2 text-[12px] text-ink"><span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-cyan/15 text-[11px] text-cyan">{i + 1}</span>{t}</li>)}</ol>
        <table className="w-full text-[12px]">
          <tbody>
            {g.rows.map(([a, b]) => (
              <tr key={a} className="border-b border-line/40 last:border-0 align-top">
                <td className="w-36 py-1.5 pr-3 text-[13px] font-medium text-amber">{a}</td>
                <td className="py-1.5 text-ink/90">{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="mt-3 list-disc space-y-1 pl-4 text-[11px] text-slate2">{g.tips.map((t) => <li key={t}>{t}</li>)}</ul>
      </div>
    </div>
  );
}
