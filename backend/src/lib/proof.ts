// ProofEngine (host side): independent closed-form cross-checks with a restricted Math.js.
import { create, all } from "mathjs";
import type { VerifySpec } from "./contracts";

const math = create(all, {});
const evaluate = math.evaluate.bind(math);
const parse = math.parse.bind(math);
const blocked = () => { throw new Error("function disabled in ProofEngine"); };
math.import({ import: blocked, createUnit: blocked, evaluate: blocked, parse: blocked, simplify: blocked, derivative: blocked, resolve: blocked, reviver: blocked }, { override: true });

export interface VerifyResult { id: string; measurement: string; ok: boolean | null; simulated?: number; reference?: number; relError?: number; detail: string; condition?: string }

const compiled = new Map<string, any>();

export function runVerify(specs: VerifySpec[], params: Record<string, number>, measurements: Record<string, number>): VerifyResult[] {
  const scope: Record<string, number> = { ...params, ...measurements };
  return specs.map((v) => {
    const sim = measurements[v.measurement];
    if (sim === undefined || sim === null || Number.isNaN(sim)) return { id: v.id, measurement: v.measurement, ok: null, detail: "not measured yet", condition: v.condition };
    try {
      // a closed form only applies under its stated condition (e.g. "angle < 0.2"): evaluate it when possible
      if (v.condition) {
        try {
          const cond = parse(v.condition.replace(/\bwhen\b|\bif\b/gi, "").trim()).compile().evaluate({ ...scope });
          if (cond === false) return { id: v.id, measurement: v.measurement, ok: null, detail: `not applicable now — closed form holds only when ${v.condition}`, condition: v.condition };
        } catch { /* free-text condition: evaluate the check anyway */ }
      }
      let c = compiled.get(v.expr);
      if (!c) { c = parse(v.expr).compile(); compiled.set(v.expr, c); }
      const raw = c.evaluate({ ...scope });
      if (typeof raw === "boolean") {
        // boolean expression = constraint check (e.g. thrust >= 0) evaluated independently by the host
        return { id: v.id, measurement: v.measurement, ok: raw, simulated: sim, detail: `${v.expr} → ${raw} (${v.measurement} = ${fmt(sim)})`, condition: v.condition };
      }
      const ref = Number(raw);
      if (!Number.isFinite(ref)) return { id: v.id, measurement: v.measurement, ok: false, simulated: sim, reference: ref, detail: `closed form is ${ref} here (outside its valid domain)`, condition: v.condition };
      const rel = Math.abs(sim - ref) / Math.max(Math.abs(ref), 1e-9);
      return { id: v.id, measurement: v.measurement, ok: rel <= (v.tolerance ?? 0.05), simulated: sim, reference: ref, relError: rel, detail: `${v.measurement} = ${fmt(sim)} vs ${v.expr} = ${fmt(ref)} (rel. err ${(rel * 100).toFixed(2)}%)`, condition: v.condition };
    } catch (e) {
      return { id: v.id, measurement: v.measurement, ok: null, detail: `expression error: ${(e as Error).message}`, condition: v.condition };
    }
  });
}

const CONSTANTS = new Set(["pi", "e", "i", "Infinity", "NaN", "tau", "phi", "true", "false", "null", "E", "PI"]);

/** Free symbols in an expression (variables + adjustable constants) → candidate parameters. */
export function freeSymbols(expr: string): string[] {
  const node = parse(expr);
  const out = new Set<string>();
  node.traverse((n: any, _path: string, parent: any) => {
    // function names in call position are excluded structurally; only true constants are dropped
    if (n.isSymbolNode && !(parent?.isFunctionNode && parent.fn === n) && !CONSTANTS.has(n.name)) out.add(n.name);
  });
  return [...out];
}

export function safeEval(expr: string, scope: Record<string, number>) {
  return evaluate(expr, { ...scope });
}

export const fmt = (v: number | undefined | null) =>
  v === undefined || v === null ? "—" : !Number.isFinite(v) ? String(v) : Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(3) : Number(v.toPrecision(5)).toString();
