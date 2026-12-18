"use client";
import { useEffect, useRef, useState } from "react";
import { Sigma, Sparkles, AlertTriangle } from "lucide-react";
import { freeSymbols } from "@/lib/proof";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "math-field": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & { "math-virtual-keyboard-policy"?: string };
    }
  }
}

const EXAMPLES = ["z=\\sin(a\\cdot x)\\cos(b\\cdot y)", "y=A e^{-\\gamma t}\\cos(\\omega t)", "\\vec{F}=(-y,\\; x)", "r=1+\\epsilon\\cos(k\\theta)"];

/** Equation-to-Universe input: MathLive editor + math.js symbol analysis. */
export function EquationInput({ onSubmit, compact }: { onSubmit: (latex: string, ascii: string, symbols: string[]) => void; compact?: boolean }) {
  const ref = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [latex, setLatex] = useState(EXAMPLES[0]);
  const [symbols, setSymbols] = useState<string[]>([]);
  const [parseErr, setParseErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    import("mathlive").then(({ MathfieldElement }) => {
      MathfieldElement.fontsDirectory = "/mathlive/fonts";
      MathfieldElement.soundsDirectory = null;
      if (alive) setReady(true);
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const mf = ref.current;
    if (!ready || !mf) return;
    mf.value = latex;
    const onInput = () => setLatex(mf.value);
    mf.addEventListener("input", onInput);
    return () => mf.removeEventListener("input", onInput);
  }, [ready]); // eslint-disable-line

  useEffect(() => {
    const mf = ref.current;
    if (!mf?.getValue) return;
    const ascii: string = mf.getValue("ascii-math");
    try {
      const rhs = ascii.includes("=") ? ascii.split("=").slice(1).join("=") : ascii;
      setSymbols(freeSymbols(rhs.replace(/\(\s*-\s*/g, "(-")));
      setParseErr(null);
    } catch (e) {
      setSymbols([]);
      setParseErr("math.js could not parse this directly — the generator will interpret the LaTeX.");
    }
  }, [latex, ready]);

  const go = () => { const mf = ref.current; if (mf) onSubmit(mf.value, mf.getValue("ascii-math"), symbols); };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 rounded-xl border border-line bg-void/80 px-4 py-3 focus-within:border-cyan">
        <Sigma className="size-5 shrink-0 text-violet" />
        {ready ? <math-field ref={ref} math-virtual-keyboard-policy="auto" data-testid="math-field" /> : <div className="nl-mono text-sm text-slate2">loading MathLive…</div>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="text-slate2">Symbols (math.js):</span>
        {symbols.map((s) => <span key={s} className="nl-mono rounded bg-violet/15 px-1.5 py-0.5 text-violet">{s}</span>)}
        {parseErr && <span className="flex items-center gap-1 text-amber"><AlertTriangle className="size-3" />{parseErr}</span>}
      </div>
      {!compact && (
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((e) => (
            <button key={e} onClick={() => { if (ref.current) { ref.current.value = e; setLatex(e); } }} className="nl-mono rounded-full border border-line px-2.5 py-1 text-[11px] text-slate2 hover:border-violet hover:text-ink">{e}</button>
          ))}
        </div>
      )}
      <button data-testid="equation-go" onClick={go} className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet/80 to-cyan/80 py-2.5 text-sm font-semibold text-void hover:brightness-110">
        <Sparkles className="size-4" />Build this universe
      </button>
    </div>
  );
}
