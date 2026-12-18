"use client";
// Host-side pointer bus: hand cursors (and synthetic test traces) → validated sandbox commands.
// Discrete edges are ordinary acknowledged commands (in order); moves are coalesced to one
// latest-only frame per animation frame. Cursor positions live outside React state.
import { runtimeHost } from "../runtime/host";
import { useLab } from "../store";
import type { Edge, Pointer } from "./gestures";

export interface CursorState { id: string; x: number; y: number; pinched: boolean; inView: boolean; held?: string | null; hover?: string | null; handedness?: string }
export const cursors = new Map<string, CursorState>();
let seq = 0;
let latest: Pointer[] | null = null;
let raf = 0;
let edgeChain: Promise<unknown> = Promise.resolve();
const held = new Set<string>();
export let revision: number | null = null;
export function setRevision(r: number | null) { revision = r; }

function scheduleFlush() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    const h = runtimeHost.get(); const ps = latest; latest = null;
    if (!h || !ps) return;
    const pointers = ps.filter((p) => p.inView || held.has(p.id)).slice(0, 4).map((p) => ({ id: p.id, x: round(p.x), y: round(p.y), seq: ++seq }));
    h.post("pointer-move", { revision, pointers });
  });
}
const round = (v: number) => Math.round(v * 10000) / 10000;

/** Feed one frame of pointer states + edges (from the gesture engine or a test trace). */
export function feed(pointers: Pointer[], edges: Edge[]) {
  const live = new Set(pointers.map((p) => p.id));
  for (const p of pointers) { const c = cursors.get(p.id); cursors.set(p.id, { ...c, ...p }); }
  for (const id of [...cursors.keys()]) if (!live.has(id) && !held.has(id)) cursors.delete(id);
  for (const e of edges) sendEdge(e);
  latest = pointers;
  scheduleFlush();
}

function sendEdge(e: Edge) {
  const h = runtimeHost.get(); if (!h) return;
  if (e.phase === "down") held.add(e.id); else held.delete(e.id);
  const args = { phase: e.phase, id: e.id, x: e.x != null ? round(e.x) : undefined, y: e.y != null ? round(e.y) : undefined, seq: ++seq, revision, reason: e.reason, source: e.id.startsWith("card") ? "card" : e.id === "mouse" ? "mouse" : "hand" };
  edgeChain = edgeChain.then(() => h.send("pointer", args, 4000).then((r) => {
    const c = cursors.get(e.id);
    if (c) c.held = e.phase === "down" && r?.ok ? r.name ?? r.target : null;
    if (e.phase === "down" && !r?.ok) held.delete(e.id);
    useLab.getState().set({ handsLast: { phase: e.phase, id: e.id, ok: !!r?.ok, target: r?.name ?? r?.target, kind: r?.kind, reason: r?.reason } });
    return r;
  }).catch(() => { held.delete(e.id); }));
}

/** Card pointer edges with an explicit target (attach/release). */
export function cardEdge(card: 0 | 1, phase: "down" | "up" | "cancel", target?: string) {
  const h = runtimeHost.get(); if (!h) return Promise.resolve(null);
  return h.send("pointer", { phase, id: "card" + card, seq: ++seq, revision, source: "card", target }, 4000).catch((e) => ({ ok: false, reason: e.message }));
}

/** Cancel every held grab (Off, blur, tab hidden, iframe recycle, revision change). */
export function cancelAll(reason: string) {
  for (const id of [...held]) sendEdge({ phase: "cancel", id, reason });
  held.clear();
  cursors.clear();
  latest = null;
}
export function heldCount() { return held.size; }

if (typeof window !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") cancelAll("tab hidden"); });
  window.addEventListener("blur", () => { if (held.size) cancelAll("window blurred"); });
}
