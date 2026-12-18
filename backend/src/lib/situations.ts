"use client";
// What-if situations for the running experiment (Groq via /api/suggest).
// Parameter-only situations are applied instantly through the sandbox (no code generation);
// structural ones run a real in-place mutation, which changes the 3D scene itself.
import { create } from "zustand";
import { useLab } from "./store";
import { setParam, mutate } from "./orchestrator";
import { liveNarrate } from "./narrator";

export interface Situation { title: string; effect: string; params: Record<string, number> | null; mutation: string | null; fromMeta?: boolean }

interface St { appId: string | null; items: Situation[]; loading: boolean; error: string | null; active: string | null }
export const useSituations = create<St>(() => ({ appId: null, items: [], loading: false, error: null, active: null }));

const S = () => useSituations.getState();

/** Situations for the current app: the generator's own suggestions first, then Groq-made ones. */
export function syncFromMeta() {
  const app = useLab.getState().app;
  if (!app || S().appId === app.id) return;
  useSituations.setState({
    appId: app.id, error: null, active: null, loading: false,
    items: (app.meta.suggestions ?? []).map((s) => ({ title: s, effect: s, params: null, mutation: s, fromMeta: true })),
  });
}

export async function moreSituations() {
  const s = useLab.getState();
  const app = s.app;
  if (!app || S().loading) return;
  syncFromMeta();
  useSituations.setState({ loading: true, error: null });
  try {
    const r = await fetch("/api/suggest", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ meta: app.meta, params: s.params, measurements: s.measurements, lang: s.lang, count: 6, exclude: S().items.map((i) => i.title) }),
      signal: AbortSignal.timeout(45000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error === "missing-config" ? "Add GROQ_API_KEY to generate situations." : "Couldn't think of new situations right now — try again.");
    if (useLab.getState().app?.id !== app.id) return;
    useSituations.setState((st) => ({ items: [...st.items, ...j.situations], loading: false }));
    s.log("professor", `${j.situations.length} new situations (${j.model})`, j.situations);
  } catch (e: any) {
    useSituations.setState({ loading: false, error: e?.message ?? "failed" });
  }
}

export async function applySituation(sit: Situation) {
  const lab = useLab.getState();
  if (!lab.app || lab.status === "mutating" || lab.status === "generating") return;
  useSituations.setState({ active: sit.title });
  try {
    if (sit.params) {
      // instant: real parameter changes inside the running simulation (the scene reacts immediately)
      lab.addMsg({ role: "system", content: `Situation: ${sit.title}. ${sit.effect}` });
      lab.log("command", `situation "${sit.title}" → set ${Object.keys(sit.params).join(", ")}`, sit.params);
      for (const [id, v] of Object.entries(sit.params)) if (lab.specs.some((p) => p.id === id)) await setParam(id, v, "professor");
      liveNarrate(sit.effect);
    } else {
      // structural: rebuild the running module in place so the change is visible in the scene
      const req = sit.fromMeta
        ? sit.title
        : `${sit.mutation ?? sit.title}. (Situation "${sit.title}": ${sit.effect})`;
      await mutate(`${req} — make the change clearly VISIBLE in the scene itself (geometry, motion, colour, particles or fields), not only as text.`);
    }
  } finally {
    setTimeout(() => { if (S().active === sit.title) useSituations.setState({ active: null }); }, 1500);
  }
}
