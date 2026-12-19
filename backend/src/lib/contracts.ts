// NeuroLab OS — shared scientific state contract (host ⇄ orchestrator ⇄ sandbox)
import { z } from "zod";

export const ParamSpec = z.object({
  id: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
  label: z.string(),
  unit: z.string().default(""),
  min: z.number(),
  max: z.number(),
  step: z.number().positive().optional(),
  default: z.number(),
  kind: z.enum(["number", "integer", "toggle"]).default("number"),
  description: z.string().optional(),
  /** optional id of an object registered with lab.register that this parameter physically controls */
  target: z.string().optional(),
});
export type ParamSpec = z.infer<typeof ParamSpec>;

export const MeasurementSpec = z.object({
  id: z.string(),
  label: z.string(),
  unit: z.string().default(""),
  description: z.string().optional(),
});
export type MeasurementSpec = z.infer<typeof MeasurementSpec>;

export const EquationSpec = z.object({
  id: z.string().optional(),
  label: z.string().optional(),
  latex: z.string(),
});

/** Closed-form cross-check evaluated by the host ProofEngine with Math.js. */
export const VerifySpec = z.object({
  id: z.string(),
  measurement: z.string(),
  expr: z.string(),
  tolerance: z.number().default(0.05),
  condition: z.string().optional(),
});
export type VerifySpec = z.infer<typeof VerifySpec>;

export const AppMeta = z.object({
  title: z.string(),
  concept: z.string().default(""),
  summary: z.string().default(""),
  domain: z.string().default("general"),
  render: z.string().default("three"),
  parameters: z.array(ParamSpec).default([]),
  measurements: z.array(MeasurementSpec).default([]),
  equations: z.array(EquationSpec).default([]),
  assumptions: z.array(z.string()).default([]),
  verify: z.array(VerifySpec).default([]),
  suggestions: z.array(z.string()).default([]),
  /** spoken walkthrough: plain text (no LaTeX), generated per concept */
  narration: z
    .object({
      intro: z.string().default(""),
      parameters: z.record(z.string(), z.string()).default({}),
    })
    .optional(),
});
export type AppMeta = z.infer<typeof AppMeta>;

export interface GeneratedApp {
  id: string;
  revision: number;
  meta: AppMeta;
  code: string;
  model: string;
  prompt: string;
}

// ---------- Telemetry (sandbox → host) ----------
export type TelemetryType =
  | "holo"
  | "runtime-ready"
  | "interactive"
  | "state-changed"
  | "object-selected"
  | "measurement-updated"
  | "boundary-reached"
  | "invariant"
  | "check"
  | "dom-event"
  | "runtime-error"
  | "snapshot"
  | "ack"
  | "heartbeat"
  | "module-mounted"
  | "log"
  | "asset-request"
  | "narrate";

export interface Telemetry {
  __lab: 1;
  type: TelemetryType;
  eventId: string;
  sessionId: string;
  instanceId: string;
  simId: string;
  revision: number;
  ts: number;
  origin?: "sandbox-ui" | "host" | "professor" | "scientist" | "runtime" | "scene";
  key?: string;
  prev?: unknown;
  value?: unknown;
  unit?: string;
  range?: [number, number];
  boundary?: "min" | "max" | null;
  measurements?: Record<string, number>;
  payload?: any;
}

// ---------- Commands (host → sandbox) ----------
export const COMMANDS = [
  "mount",
  "narrating",
  "set-param",
  "play",
  "pause",
  "reset",
  "speed",
  "snapshot",
  "restore",
  "highlight",
  "focus",
  "add-plot",
  "sample",
  "camera",
  "theme",
  "emphasize",
  "asset-data",
  "fit",
  "holo",
] as const;
export type CommandType = (typeof COMMANDS)[number];

export interface Command {
  __lab: 1;
  cmd: CommandType;
  cmdId: string;
  sessionId: string;
  args?: any;
}

export interface Snapshot {
  params: Record<string, number>;
  store: Record<string, unknown>;
  time: number;
  playing: boolean;
  speed: number;
  camera?: { position: number[]; target: number[] } | null;
  selected?: string | null;
  history: Record<string, [number, number][]>;
}

export interface RuntimeError {
  message: string;
  stack?: string;
  line?: number;
  col?: number;
  stage: "compile" | "init" | "frame" | "event" | "async" | "heartbeat";
  moduleId?: string;
}

/** Professor/Scientist action allowlist (validated on the host). */
export const ProfessorAction = z.discriminatedUnion("type", [
  z.object({ type: z.literal("set_param"), id: z.string(), value: z.number() }),
  z.object({ type: z.literal("highlight"), id: z.string() }),
  z.object({ type: z.literal("focus"), id: z.string() }),
  z.object({ type: z.literal("mutate"), request: z.string() }),
  z.object({ type: z.literal("play") }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("reset") }),
]);
export type ProfessorAction = z.infer<typeof ProfessorAction>;

export const ScientistPlan = z.object({
  hypothesis: z.string(),
  param: z.string(),
  values: z.array(z.number()).min(2).max(6),
  observe: z.array(z.string()).min(1).max(4),
  settleSeconds: z.number().min(0.2).max(15).default(3),
  rationale: z.string().optional(),
});
export type ScientistPlan = z.infer<typeof ScientistPlan>;

export const SketchInterpretation = z.object({
  title: z.string(),
  description: z.string(),
  components: z.array(z.string()).default([]),
  ambiguities: z.array(z.string()).default([]),
  prompt: z.string(),
});
export type SketchInterpretation = z.infer<typeof SketchInterpretation>;
