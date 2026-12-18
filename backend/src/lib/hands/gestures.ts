// Pure gesture logic (no DOM): landmarks → stable hand tracks → pinch edges + cursor positions.
// Raw landmarks never leave the host; only normalized viewport coordinates of the cursor do.

export interface Landmark { x: number; y: number; z?: number }
export interface HandInput { landmarks: Landmark[]; handedness?: string; score?: number }
export interface Fit { videoW: number; videoH: number; viewW: number; viewH: number; mirror: boolean }
export interface Pointer { id: string; x: number; y: number; pinched: boolean; inView: boolean; handedness?: string }
export interface Edge { phase: "down" | "up" | "cancel"; id: string; x?: number; y?: number; reason?: string }

export const GESTURE_DEFAULTS = { close: 0.25, open: 0.4, stableFrames: 2, minCutoff: 1.2, beta: 8, lostMs: 300, crossDist: 0.045, matchDist: 0.22 };

/** One Euro filter — adapted from HandCam-Control src/js/recognition/filters/SmoothingFilter.js (MIT, © 2025 Fikri Armia Fahmi). Timestamps in seconds. */
export class OneEuroFilter {
  x: number | null = null; dx = 0; last: number | null = null;
  constructor(public minCutoff = 1.0, public beta = 0.007, public dCutoff = 1.0) {}
  private alpha(cutoff: number, dt: number) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(value: number, t: number) {
    if (this.x === null || this.last === null) { this.x = value; this.last = t; return value; }
    const dt = t - this.last; if (dt <= 0) return this.x;
    const edx = (value - this.x) / dt;
    const ad = this.alpha(this.dCutoff, dt); this.dx = ad * edx + (1 - ad) * this.dx;
    const ax = this.alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt);
    this.x = ax * value + (1 - ax) * this.x; this.last = t;
    return this.x;
  }
}

/** Map a camera-normalized point to viewport-normalized coordinates (object-fit: cover, mirrored once). */
export function videoToView(x: number, y: number, f: Fit) {
  let u = f.mirror ? 1 - x : x;
  let v = y;
  const va = f.videoW / Math.max(1, f.videoH), pa = f.viewW / Math.max(1, f.viewH);
  if (va > pa) { const fw = pa / va; u = (u - (1 - fw) / 2) / fw; }
  else if (va < pa) { const fh = va / pa; v = (v - (1 - fh) / 2) / fh; }
  return { u, v, inView: u >= 0 && u <= 1 && v >= 0 && v <= 1 };
}

/** Thumb tip (4) – index tip (8) distance normalized by palm width (index MCP 5 – pinky MCP 17). */
export function pinchRatio(lm: Landmark[]) {
  if (!lm || lm.length < 21) return NaN;
  const d = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y);
  const palm = d(lm[5], lm[17]);
  if (!(palm > 1e-4)) return NaN; // degenerate / edge-on palm
  return d(lm[4], lm[8]) / palm;
}

interface Track { tid: number; hand?: string; wx: number; wy: number; cx: number; cy: number; pinched: boolean; streak: number; lastSeen: number; fresh: boolean; fx: OneEuroFilter; fy: OneEuroFilter }

export class GestureEngine {
  private tracks: Track[] = [];
  private nextId = 1;
  constructor(public opt = { ...GESTURE_DEFAULTS }) {}

  reset(): Edge[] {
    const edges = this.tracks.filter((t) => t.pinched).map((t) => ({ phase: "cancel" as const, id: "h" + t.tid, reason: "reset" }));
    this.tracks = [];
    return edges;
  }

  /** One detection result. Returns pointer states (for the cursor + coalesced moves) and ordered edges. */
  update(hands: HandInput[], tMs: number, fit: Fit): { pointers: Pointer[]; edges: Edge[] } {
    const o = this.opt;
    const edges: Edge[] = [];
    const obs = hands.filter((h) => h.landmarks?.length >= 21).slice(0, 2).map((h) => {
      const lm = h.landmarks;
      return { hand: h.handedness, wx: lm[0].x, wy: lm[0].y, px: (lm[4].x + lm[8].x) / 2, py: (lm[4].y + lm[8].y) / 2, ratio: pinchRatio(lm) };
    });
    // match observations to tracks by spatial continuity (+ handedness), never by array order
    const used = new Set<number>();
    for (const t of this.tracks) t.fresh = false;
    const pairs: [number, Track, number][] = [];
    obs.forEach((ob, i) => this.tracks.forEach((t) => {
      const d = Math.hypot(ob.wx - t.wx, ob.wy - t.wy) + (ob.hand && t.hand && ob.hand !== t.hand ? 0.08 : 0);
      if (d < o.matchDist) pairs.push([d, t, i]);
    }));
    pairs.sort((a, b) => a[0] - b[0]);
    const assigned = new Map<number, Track>();
    for (const [, t, i] of pairs) if (!used.has(t.tid) && !assigned.has(i)) { used.add(t.tid); assigned.set(i, t); }
    obs.forEach((ob, i) => {
      let t = assigned.get(i);
      if (!t) { t = { tid: this.nextId++, hand: ob.hand, wx: ob.wx, wy: ob.wy, cx: ob.px, cy: ob.py, pinched: false, streak: 0, lastSeen: tMs, fresh: true, fx: new OneEuroFilter(o.minCutoff, o.beta), fy: new OneEuroFilter(o.minCutoff, o.beta) }; this.tracks.push(t); }
      t.cx = t.fx.filter(ob.px, tMs / 1000);
      t.cy = t.fy.filter(ob.py, tMs / 1000);
      t.wx = ob.wx; t.wy = ob.wy; t.hand = ob.hand ?? t.hand; t.lastSeen = tMs; t.fresh = true;
      // hysteresis + stability: close below `close`, open above `open`, for `stableFrames` consecutive frames
      const r = ob.ratio;
      const want = !Number.isFinite(r) ? t.pinched : t.pinched ? !(r > o.open) : r < o.close;
      if (want !== t.pinched) { t.streak++; if (t.streak >= o.stableFrames) { t.pinched = want; t.streak = 0; const p = videoToView(t.cx, t.cy, fit); edges.push(want ? { phase: "down", id: "h" + t.tid, x: p.u, y: p.v } : { phase: "up", id: "h" + t.tid, x: p.u, y: p.v }); } }
      else t.streak = 0;
    });
    // ambiguous crossing: two hands on top of each other → cancel held grabs safely
    if (this.tracks.length === 2) {
      const [a, b] = this.tracks;
      if (a.fresh && b.fresh && Math.hypot(a.wx - b.wx, a.wy - b.wy) < o.crossDist) for (const t of [a, b]) if (t.pinched) { t.pinched = false; t.streak = 0; edges.push({ phase: "cancel", id: "h" + t.tid, reason: "hands crossed" }); }
    }
    // lost tracks → cancel
    this.tracks = this.tracks.filter((t) => {
      if (t.fresh || tMs - t.lastSeen < o.lostMs) return true;
      if (t.pinched) edges.push({ phase: "cancel", id: "h" + t.tid, reason: "tracking lost" });
      return false;
    });
    // a pinch that begins outside the viewport is not a grab
    for (let i = edges.length - 1; i >= 0; i--) {
      const e = edges[i]; if (e.phase !== "down") continue;
      if (!(e.x! >= 0 && e.x! <= 1 && e.y! >= 0 && e.y! <= 1)) { edges.splice(i, 1); const t = this.tracks.find((x) => "h" + x.tid === e.id); if (t) t.pinched = false; }
    }
    const pointers: Pointer[] = this.tracks.filter((t) => t.fresh).map((t) => {
      const p = videoToView(t.cx, t.cy, fit);
      return { id: "h" + t.tid, x: p.u, y: p.v, pinched: t.pinched, inView: p.inView, handedness: t.hand };
    });
    return { pointers, edges };
  }
}
