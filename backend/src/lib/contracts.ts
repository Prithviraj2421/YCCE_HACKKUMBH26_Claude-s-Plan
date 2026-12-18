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

/**
 * Declarative hand/pointer interaction binding authored by the model per experiment.
 * Generic: target = any object id passed to lab.register; local runtime code performs the motion.
 */
export const InteractionSpec = z.object({
  id: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,40}$/),
  target: z.string().min(1).max(80),
  /** drag = one pinch moves; span = two pinches on the same target spread/narrow; twist = two pinches rotate; tap = pinch+release */
  gesture: z.enum(["drag", "span", "twist", "tap"]),
  /** move = constrained drag of the object; set-param = drive a META parameter; custom = lab.interact handlers; select = inspect */
  effect: z.enum(["move", "set-param", "custom", "select"]),
  param: z.string().optional(),
  handler: z.string().optional(),
  /** drag constraint: axis, plane or "view" (camera-facing plane) */
  axis: z.enum(["x", "y", "z", "xy", "xz", "yz", "view"]).optional(),
  /** for drag → set-param: parameter units per world unit of motion */
  sensitivity: z.number().finite().optional(),
  label: z.string().max(80).optional(),
});
export type InteractionSpec = z.infer<typeof InteractionSpec>;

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
  /** optional hand/pointer bindings (validated on the host, reconciled in the sandbox after registration) */
  interactions: z.array(z.unknown()).max(16).optional(),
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
  | "narrate"
  | "objects"
  | "interaction"
  | "hover"
  | "layout";

export interface Telemetry {
  __lab: 1;
  type: TelemetryType;
  eventId: string;
  sessionId: string;
  instanceId: string;
  simId: string;
  revision: number;
  ts: number;
  origin?: "sandbox-ui" | "host" | "professor" | "scientist" | "runtime" | "scene" | "gesture" | "card";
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
  "pointer",
  "pointer-move",
  "set-mode",
  "part-op",
  "list-objects",
  "ar",
  "card-pose",
  "layout",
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
  z.object({ type: z.literal("isolate"), id: z.string() }),
  z.object({ type: z.literal("show_all") }),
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

/** Validate model-authored interaction bindings individually; unsupported ones are dropped with a reason. */
export function validateInteractions(raw: unknown, params: ParamSpec[]) {
  const ok: InteractionSpec[] = [];
  const rejected: { id?: string; reason: string }[] = [];
  const ids = new Set<string>();
  const pids = new Map(params.map((p) => [p.id, p]));
  for (const r of Array.isArray(raw) ? raw.slice(0, 16) : []) {
    const p = InteractionSpec.safeParse(r);
    if (!p.success) { rejected.push({ id: (r as any)?.id, reason: p.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ").slice(0, 160) }); continue; }
    const b = p.data;
    if (ids.has(b.id)) { rejected.push({ id: b.id, reason: "duplicate id" }); continue; }
    if (b.effect === "set-param") {
      const ps = b.param ? pids.get(b.param) : undefined;
      if (!ps) { rejected.push({ id: b.id, reason: `unknown parameter "${b.param}"` }); continue; }
      if (!(Number.isFinite(ps.min) && Number.isFinite(ps.max) && ps.max > ps.min)) { rejected.push({ id: b.id, reason: "parameter has no finite range" }); continue; }
      if (b.gesture === "tap") { rejected.push({ id: b.id, reason: "tap cannot set a continuous parameter" }); continue; }
    }
    if (b.effect === "custom" && !b.handler) { rejected.push({ id: b.id, reason: "custom effect needs a handler name (lab.interact)" }); continue; }
    ids.add(b.id);
    ok.push(b);
  }
  return { ok, rejected };
}
