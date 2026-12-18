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

const EXAMPLES = ["z=\\sin(a\\cdot x)\\cos(b\\cdot y)", "y=A e^{-\\gamma t}\\cos(\\omega t)", "y=a\\ln(b x)+c", "pH=-\\log_{10}(H)", "y=\\log_{2}(n)", "\\vec{F}=(-y,\\; x)", "r=1+\\epsilon\\cos(k\\theta)"];

/** Function keys inserted at the cursor (#0 = placeholder the cursor jumps into). */
const KEYS: [string, string][] = [
  ["log", "\\log_{10}\\left(#0\\right)"], ["ln", "\\ln\\left(#0\\right)"], ["logₐ", "\\log_{#?}\\left(#0\\right)"], ["log₂", "\\log_{2}\\left(#0\\right)"],
  ["eˣ", "e^{#0}"], ["√", "\\sqrt{#0}"], ["xⁿ", "#@^{#?}"], ["sin", "\\sin\\left(#0\\right)"], ["cos", "\\cos\\left(#0\\right)"], ["tan", "\\tan\\left(#0\\right)"], ["π", "\\pi"], ["a/b", "\\frac{#@}{#?}"],
];

/**
 * MathLive ascii → math.js. School convention: "log" = base 10, "ln" = natural log, log_b(x) = log(x, b).
 * (math.js itself uses log() for the natural log, so the names must be rewritten.)
 */
export function normalizeLogs(ascii: string): string {
  // MathLive writes "log _(10)(x)" (space before the subscript) — collapse it first
  let s = ascii.replace(/\blog\s+_/g, "log_").replace(/\bln\s+([A-Za-z0-9])/g, "ln($1)");
  s = s.replace(/\blog_\(?\{?\s*10\s*\}?\)?\s*\(/g, "log10(").replace(/\blog_\(?\{?\s*2\s*\}?\)?\s*\(/g, "log2(");
  // log_b(arg) with any other base → log((arg), b)
  for (let guard = 0; guard < 8; guard++) {
    const m = s.match(/\blog_\(?\{?\s*([A-Za-z0-9.]+)\s*\}?\)?\s*\(/);
    if (!m || m.index === undefined) break;
    const open = m.index + m[0].length - 1;
    let depth = 0, close = -1;
    for (let i = open; i < s.length; i++) { if (s[i] === "(") depth++; else if (s[i] === ")" && --depth === 0) { close = i; break; } }
    if (close < 0) break;
    s = s.slice(0, m.index) + `log((${s.slice(open + 1, close)}), ${m[1]})` + s.slice(close + 1);
  }
  return s.replace(/\bln\s*\(/g, "__LN__(").replace(/\blog\s*\((?![(])/g, "log10(").replace(/__LN__\(/g, "log(");
}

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
    const ascii: string = normalizeLogs(mf.getValue("ascii-math"));
    try {
      const rhs = ascii.includes("=") ? ascii.split("=").slice(1).join("=") : ascii;
      setSymbols(freeSymbols(rhs.replace(/\(\s*-\s*/g, "(-")));
      setParseErr(null);
    } catch (e) {
      setSymbols([]);
      setParseErr("math.js could not parse this directly — the generator will interpret the LaTeX.");
    }
  }, [latex, ready]);

  const go = () => { const mf = ref.current; if (mf) onSubmit(mf.value, normalizeLogs(mf.getValue("ascii-math")) + " [log = base 10, ln = natural log]", symbols); };
  const insert = (latex: string) => { const mf = ref.current; if (!mf) return; mf.focus(); mf.insert(latex, { selectionMode: "placeholder", format: "latex" }); setLatex(mf.value); };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 rounded-xl border border-line bg-void/80 px-4 py-3 focus-within:border-cyan">
        <Sigma className="size-5 shrink-0 text-violet" />
        {ready ? <math-field ref={ref} math-virtual-keyboard-policy="auto" data-testid="math-field" /> : <div className="nl-mono text-sm text-slate2">loading MathLive…</div>}
      </div>
      <div className="flex flex-wrap gap-1" data-testid="math-keys">
        {KEYS.map(([label, latex]) => (
          <button key={label} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(latex)} className="nl-mono min-w-9 rounded-md border border-line bg-panel/60 px-2 py-1 text-[12px] text-ink hover:border-violet hover:text-violet" title={label === "log" ? "log base 10" : label === "ln" ? "natural log (base e)" : label === "logₐ" ? "log with any base" : label}>{label}</button>
        ))}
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
