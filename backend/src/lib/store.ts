"use client";
import { create } from "zustand";
import type { AppMeta, GeneratedApp, ParamSpec, MeasurementSpec, ProfessorAction } from "./contracts";

export type XKind = "telemetry" | "command" | "generation" | "mutation" | "repair" | "scientist" | "professor" | "error" | "timing" | "validation" | "proof";
export interface XEvent { id: number; ts: number; kind: XKind; title: string; data?: unknown }
export type StageStatus = "pending" | "active" | "done" | "error";
export interface Stage { id: string; label: string; status: StageStatus; ts?: number; detail?: string }
export interface Msg { id: number; role: "user" | "assistant" | "system"; content: string; kind?: "chat" | "observation" | "scientist" | "system"; actions?: ProfessorAction[]; streaming?: boolean }
export interface Timings { submit?: number; firstToken?: number; metaReady?: number; codeComplete?: number; mounted?: number; interactive?: number }
export interface Proof { id: string; label: string; ok: boolean | null; detail?: string; kind: "invariant" | "check" | "verify" | "numeric"; simulated?: number; reference?: number; relError?: number; source: string }
export interface ScientistTrial { value: number; measurements: Record<string, number>; t: number; settled?: boolean; stale?: string[]; simElapsed?: number }
export interface ScientistRun { status: "idle" | "planning" | "running" | "concluding" | "done" | "stopped" | "error"; plan?: any; trials: ScientistTrial[]; conclusion?: string; log: string[]; error?: string }
export interface Narration { phase: "off" | "intro" | "params" | "live" | "done"; text: string; currentParam: string | null; spokenChar: number; title?: string; pending?: boolean }
const pref = (k: string, d: string) => { try { return (typeof localStorage !== "undefined" && localStorage.getItem(k)) || d; } catch { return d; } };
/** Apply saved voice/theme preferences on the client after hydration. */
export function savedPreferences() {
  return { voiceOn: pref("nl-voice", "on") === "on", theme: (pref("nl-theme", "dark") === "light" ? "light" : "dark") as "dark" | "light", lang: pref("nl-lang", "en") };
}
export interface HandsState { status: "off" | "starting" | "on" | "error"; error: string | null; rate: number; count: number; inferMs?: number }
export interface LabObject { id: string; name: string; role?: string; parent?: string; isPart?: boolean; visible?: boolean; detached?: boolean; moved?: boolean; parts?: number; flows?: number; flowOn?: boolean }
export interface ARState { status: "off" | "starting" | "on" | "error"; error: string | null; cards: [boolean, boolean]; binds: Record<number, string | null>; attached: [boolean, boolean] }
export type Status = "idle" | "generating" | "mounting" | "ready" | "mutating" | "repairing" | "error";

interface LabState {
  sessionId: string;
  view: "home" | "lab";
  app: GeneratedApp | null;
  specs: ParamSpec[];
  params: Record<string, number>;
  mspecs: Record<string, MeasurementSpec>;
  measurements: Record<string, number>;
  proofs: Record<string, Proof>;
  selected: any;
  status: Status;
  statusText: string;
  stages: Stage[];
  liveText: string;
  timings: Timings;
  events: XEvent[];
  messages: Msg[];
  history: { id: string; title: string; prompt: string; meta: AppMeta; code: string; ts: number }[];
  playing: boolean;
  speed: number;
  runtime: { fps: number; frameMs: number; instanceId: string; lastBeat: number; simTime: number };
  repairs: { attempted: number; succeeded: number };
  mutations: { request: string; mode: string; ok: boolean; ms: number; instanceKept: boolean }[];
  scientist: ScientistRun;
  professorBusy: boolean;
  lastError: string | null;
  xrayOpen: boolean;
  inputMode: "text" | "sketch" | "equation";
  narration: Narration;
  voiceOn: boolean;
  theme: "dark" | "light";
  lang: string;
  lastRequest: { prompt: string; opts: any } | null;
  hands: HandsState;
  handsLast: { phase: string; id: string; ok: boolean; target?: string; kind?: string; reason?: string } | null;
  hover: Record<string, string | null>;
  mode: "interact" | "dissect";
  mouseGrab: boolean;
  objects: LabObject[];
  explode: Record<string, number>;
  undoDepth: number;
  bindings: { active: any[]; unresolved: any[] };
  ar: ARState;
  passthrough: boolean;
  layout: any;
  summaries: Record<string, { text: string; loading: boolean }>;
  inspectPing: number;
  set: (p: Partial<LabState> | ((s: LabState) => Partial<LabState>)) => void;
  log: (kind: XKind, title: string, data?: unknown) => void;
  setStage: (id: string, status: StageStatus, detail?: string) => void;
  addMsg: (m: Omit<Msg, "id">) => number;
  patchMsg: (id: number, p: Partial<Msg>) => void;
}

let evId = 0, msgId = 0;
const rid = () => Math.random().toString(36).slice(2, 10);

export const useLab = create<LabState>((set, get) => ({
  sessionId: "s-" + rid(),
  view: "home",
  app: null,
  specs: [],
  params: {},
  mspecs: {},
  measurements: {},
  proofs: {},
  selected: null,
  status: "idle",
  statusText: "",
  stages: [],
  liveText: "",
  timings: {},
  events: [],
  messages: [],
  history: [],
  playing: true,
  speed: 1,
  runtime: { fps: 0, frameMs: 0, instanceId: "", lastBeat: 0, simTime: 0 },
  repairs: { attempted: 0, succeeded: 0 },
  mutations: [],
  scientist: { status: "idle", trials: [], log: [] },
  professorBusy: false,
  lastError: null,
  xrayOpen: false,
  inputMode: "text",
  narration: { phase: "off", text: "", currentParam: null, spokenChar: 0 },
  // SSR-safe defaults; saved preferences are applied after mount (see restorePreferences)
  voiceOn: true,
  theme: "dark",
  lang: "en",
  lastRequest: null,
  hands: { status: "off", error: null, rate: 0, count: 0 },
  handsLast: null,
  hover: {},
  mode: "interact",
  mouseGrab: false,
  objects: [],
  explode: {},
  undoDepth: 0,
  bindings: { active: [], unresolved: [] },
  ar: { status: "off", error: null, cards: [false, false], binds: {}, attached: [false, false] },
  passthrough: false,
  layout: null,
  summaries: {},
  inspectPing: 0,
  set: (p) => set(p as any),
  log: (kind, title, data) => {
    const e: XEvent = { id: ++evId, ts: Date.now(), kind, title, data };
    set((s) => ({ events: s.events.length > 1500 ? [...s.events.slice(-1200), e] : [...s.events, e] }));
  },
  setStage: (id, status, detail) =>
    set((s) => ({ stages: s.stages.map((st) => (st.id === id ? { ...st, status, ts: Date.now(), detail: detail ?? st.detail } : st)) })),
  addMsg: (m) => {
    const id = ++msgId;
    set((s) => ({ messages: [...s.messages.slice(-80), { ...m, id }] }));
    return id;
  },
  patchMsg: (id, p) => set((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, ...p } : m)) })),
}));

export const GEN_STAGES: Stage[] = [
  { id: "interpret", label: "Interpreting concept", status: "pending" },
  { id: "model", label: "Authoring scientific model", status: "pending" },
  { id: "code", label: "Compiling visualization code", status: "pending" },
  { id: "validate", label: "Validating artifact", status: "pending" },
  { id: "mount", label: "Mounting sandbox runtime", status: "pending" },
  { id: "interactive", label: "Interactive & verified", status: "pending" },
];
