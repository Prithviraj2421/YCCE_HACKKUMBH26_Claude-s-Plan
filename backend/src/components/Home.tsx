"use client";
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, Type, PenTool, Sigma, Sparkles, AlertTriangle, ImagePlus } from "lucide-react";
import { generate } from "@/lib/orchestrator";
import { useLab } from "@/lib/store";
import { EquationInput } from "./EquationInput";
import { SketchModal } from "./SketchModal";
import { ThemeToggle } from "./ThemeToggle";
import { LanguagePicker } from "./LanguagePicker";
import { MicButton } from "./MicButton";
import { ImageModal } from "./ImageModal";

const EXAMPLES = [
  "Explain electromagnetic induction with a magnet moving through a copper coil",
  "Visualize Dijkstra's shortest path on a weighted graph I can edit",
  "Tune a PID controller balancing an inverted pendulum on a cart",
  "Show how an RLC circuit resonates as I sweep the drive frequency",
  "Projectile motion with air drag compared to the ideal parabola",
  "Riemann sums converging to the integral of a curve",
];

/** Ambient background: particles advected along an analytic divergence-free flow field. */
function FieldBackground() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!; const ctx = c.getContext("2d")!;
    let w = 0, h = 0, raf = 0;
    const N = 900;
    const P = Array.from({ length: N }, () => ({ x: Math.random(), y: Math.random(), a: Math.random() }));
    const isLight = () => document.documentElement.classList.contains("light");
    const fit = () => { const d = Math.min(devicePixelRatio, 2); w = c.clientWidth; h = c.clientHeight; c.width = w * d; c.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0); ctx.fillStyle = isLight() ? "#F3F6FA" : "#07090F"; ctx.fillRect(0, 0, w, h); };
    fit(); addEventListener("resize", fit);
    const step = (t: number) => {
      const L = isLight();
      ctx.fillStyle = L ? "rgba(243,246,250,0.1)" : "rgba(7,9,15,0.08)"; ctx.fillRect(0, 0, w, h);
      const tt = t * 0.00006;
      for (const p of P) {
        const X = p.x * 6, Y = p.y * 4;
        // stream function ψ = sin(X+t)·cos(Y−t) → u = ∂ψ/∂y, v = −∂ψ/∂x (divergence-free)
        const u = -Math.sin(X + tt) * Math.sin(Y - tt) * 0.0009;
        const v = -Math.cos(X + tt) * Math.cos(Y - tt) * 0.0009 * 1.5;
        const nx = p.x + u, ny = p.y + v;
        ctx.strokeStyle = L ? (p.a > 0.85 ? "rgba(199,119,0,0.35)" : p.a > 0.55 ? "rgba(109,74,255,0.3)" : "rgba(8,145,178,0.32)") : (p.a > 0.85 ? "rgba(255,180,84,0.35)" : p.a > 0.55 ? "rgba(146,117,255,0.28)" : "rgba(88,229,255,0.28)");
        ctx.beginPath(); ctx.moveTo(p.x * w, p.y * h); ctx.lineTo(nx * w, ny * h); ctx.stroke();
        p.x = nx; p.y = ny;
        if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 || Math.random() < 0.002) { p.x = Math.random(); p.y = Math.random(); }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", fit); };
  }, []);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" />;
}

export function useConfigStatus() {
  const [cfg, setCfg] = useState<any>(null);
  useEffect(() => { fetch("/api/config").then((r) => r.json()).then(setCfg).catch(() => {}); }, []);
  return cfg;
}

export function Home() {
  const [mode, setMode] = useState<"text" | "sketch" | "equation">("text");
  const [text, setText] = useState("");
  const [sketch, setSketch] = useState(false);
  const [image, setImage] = useState<{ open: boolean; blob: Blob | null }>({ open: false, blob: null });
  const cfg = useConfigStatus();
  const missing = cfg && !cfg.status?.generation?.ok ? cfg.status.generation.missing : null;
  const go = (p: string) => { if (p.trim()) void generate(p.trim(), { mode: "text" }); };
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden">
      <FieldBackground />
      <div className="absolute right-4 top-4 z-20 flex items-center gap-2">
        <LanguagePicker className="bg-deep/70 backdrop-blur" />
        <ThemeToggle className="bg-deep/70 backdrop-blur" />
      </div>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_20%,var(--nl-void)_75%)]" />
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }} className="relative z-10 w-[min(860px,92vw)]">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <div className="relative size-9 rounded-lg border border-cyan/50 bg-deep nl-glow">
            <div className="absolute inset-1.5 rounded-full border border-violet/70" />
            <div className="absolute left-1/2 top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber shadow-[0_0_10px_#FFB454]" />
          </div>
          <span className="font-heading text-lg font-semibold tracking-wide">DrishyaOS</span>
        </div>
        <h1 className="text-center font-heading text-4xl font-semibold leading-tight tracking-tight md:text-5xl">
          Don&apos;t just learn the universe.<br /><span className="bg-gradient-to-r from-cyan via-violet to-amber bg-clip-text text-transparent">Interact with it.</span>
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-center text-sm text-slate2">Describe any STEM or CS concept. An AI compiles a live, sandboxed scientific simulation for it — then explains, mutates, verifies and experiments on it with you.</p>

        <div className="mt-8 rounded-2xl border border-line bg-deep/85 p-2 shadow-2xl shadow-black/50 backdrop-blur">
          <div className="flex gap-1 p-1">
            {([["text", "Describe", Type], ["sketch", "Sketch", PenTool], ["image", "Image", ImagePlus], ["equation", "Equation", Sigma]] as const).map(([id, label, Icon]) => (
              <button key={id} data-testid={`mode-${id}`} onClick={() => (id === "sketch" ? setSketch(true) : id === "image" ? setImage({ open: true, blob: null }) : setMode(id))} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs ${mode === id ? "bg-panel text-cyan" : "text-slate2 hover:text-ink"}`}>
                <Icon className="size-3.5" />{label}
              </button>
            ))}
          </div>
          {mode === "text" ? (
            <div className="flex items-end gap-2 p-2">
              <textarea
                data-testid="prompt"
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); go(text); } }}
                onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); setImage({ open: true, blob: f }); } }}
                rows={2}
                placeholder="e.g. How does a heat engine's efficiency depend on its reservoir temperatures?  (or tap the mic and speak · paste an image)"
                className="min-h-[52px] flex-1 resize-none bg-transparent px-2 text-[15px] text-ink outline-none placeholder:text-slate2/50"
              />
              <MicButton onText={(t) => setText((p) => (p.trim() ? p.trim() + " " : "") + t)} />
              <button data-testid="generate" onClick={() => go(text)} className="flex items-center gap-1.5 rounded-xl bg-cyan px-4 py-2.5 text-sm font-semibold text-void transition hover:brightness-110">
                <Sparkles className="size-4" />Generate
              </button>
            </div>
          ) : (
            <div className="p-3">
              <EquationInput onSubmit={(latex, ascii, symbols) => generate(`Equation-to-Universe: visualize and let me explore ${latex} (ascii: ${ascii})`, { mode: "equation", equation: latex, variables: symbols })} />
            </div>
          )}
        </div>

        {missing && (
          <div className="mx-auto mt-3 flex max-w-2xl items-center gap-2 rounded-lg border border-amber/40 bg-amber/10 px-3 py-2 text-xs text-amber">
            <AlertTriangle className="size-4 shrink-0" />The AI service isn&apos;t available on this server right now, so new experiments can&apos;t be generated.
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {EXAMPLES.map((e) => (
            <button key={e} onClick={() => go(e)} className="group flex items-center gap-1 rounded-full border border-line bg-deep/70 px-3 py-1.5 text-xs text-slate2 backdrop-blur transition hover:border-cyan/60 hover:text-ink">
              {e}<ArrowUpRight className="size-3 opacity-0 transition group-hover:opacity-100" />
            </button>
          ))}
        </div>
        <div className="nl-mono mt-8 text-center text-[10px] uppercase tracking-[0.3em] text-slate2/60">Speak, sketch or write an equation · 12 Indian languages</div>
      </motion.div>
      <SketchModal open={sketch} onClose={() => setSketch(false)} />
      <ImageModal open={image.open} initial={image.blob} onClose={() => setImage({ open: false, blob: null })} />
    </div>
  );
}
