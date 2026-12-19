// "Situations": what-if scenarios for the running experiment. Groq only (never Gemini).
// A situation is either a pure parameter change (applied instantly on the host, no code generation)
// or a structural change that needs a real in-place mutation of the scene.
import { z } from "zod";
import { completeGroq, groqErrorResponse } from "@/lib/server/groq";
import { extractJson } from "@/lib/server/llm";
import { langInfo } from "@/lib/i18n";

export const runtime = "nodejs";
export const maxDuration = 40;

const Situation = z.object({
  title: z.string().min(3).max(90),
  effect: z.string().min(5).max(300),
  params: z.record(z.string(), z.number()).nullable().optional(),
  mutation: z.string().max(300).nullable().optional(),
});

const SYSTEM = `You design "what-if situations" for a LIVE interactive science simulation a student is exploring.
You get the experiment META (title, parameters with id/unit/min/max, measurements) and the CURRENT values.
Return STRICT JSON: {"situations":[{"title":"…","effect":"…","params":{"<paramId>":number}|null,"mutation":"…"|null}]}

Rules:
- Give exactly COUNT situations, varied: extremes, real-world scenarios (e.g. "On the Moon", "Heavy industrial load", "Very cold day"), failure/edge cases, and 1–2 that ADD something new to the scene.
- Each situation MUST visibly change the visualization (motion, size, colour, speed, particles, fields, geometry) — never just text.
- Prefer "params": set 1–3 EXISTING parameter ids to concrete values INSIDE their [min,max] that produce a clearly visible change. Then "mutation": null.
- Only when the situation needs something the parameters cannot express (a new object, force, second body, new graph), set "params": null and "mutation": a precise instruction for the code generator describing the VISIBLE change in the scene (e.g. "Add a second pendulum with half the length beside the first, swinging in a different colour").
- "title": 2–6 words, like a button label. "effect": one plain spoken sentence predicting what the student will SEE and why (physics/maths reason). No LaTeX, no markdown.
- Biology / medicine topics: include real-life cause → effect situations a student wonders about (e.g. lungs: smoking more cigarettes per day, exercise, high altitude, asthma; heart: exercise, high blood pressure, more blood flow to the left or right side). These usually need a NEW parameter, so use "mutation" naming the new parameter (name, unit, range) and HOW the model visibly changes (e.g. tar darkening the alveoli, narrower airways, less oxygen in the blood flow). Educational only — no diagnosis or treatment advice.
- Whenever a situation introduces a NEW factor (smoking, altitude, a disease, a load…), its "mutation" MUST start with "Add a new slider parameter <camelCaseId> (<unit>, <min>–<max>, default <value>)" so the learner can vary it, then say how each part of the 3D model visibly responds as the slider changes.
- Physics must be CORRECT. Never claim an effect that does not exist (e.g. a pendulum's period does NOT depend on bob mass). A surprising "nothing changes" situation is welcome if the effect says so and why.
- Never repeat a situation listed under ALREADY_SHOWN.`;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.meta !== "object") return Response.json({ error: "bad-request" }, { status: 400 });
  const count = Math.min(Math.max(Number(body.count) || 6, 2), 8);
  const lang = langInfo(String(body.lang || "en"));
  const meta = body.meta;
  const input = {
    title: meta.title, summary: meta.summary,
    parameters: (meta.parameters ?? []).map((p: any) => ({ id: p.id, label: p.label, unit: p.unit, min: p.min, max: p.max, kind: p.kind, current: body.params?.[p.id] })),
    measurements: (meta.measurements ?? []).map((m: any) => ({ id: m.id, label: m.label, unit: m.unit, current: body.measurements?.[m.id] })),
  };
  const sys = SYSTEM.replace("COUNT", String(count)) + (lang.code === "en" ? "" : `\nWrite "title" and "effect" in ${lang.name}; keep ids and "mutation" in English.`);
  const prompt = `EXPERIMENT:\n${JSON.stringify(input).slice(0, 6000)}\nALREADY_SHOWN: ${JSON.stringify((body.exclude ?? []).slice(0, 30))}`;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await completeGroq(sys, prompt, { maxOutputTokens: 1800, temperature: 0.6 });
      try {
        const j = extractJson(r.text);
        const ids = new Map<string, any>((meta.parameters ?? []).map((p: any) => [p.id, p]));
        const situations = z.array(Situation).parse(j.situations).map((s) => {
          // keep only real parameter ids, clamped to their ranges; no params left → it must be a mutation
          const params: Record<string, number> = {};
          for (const [id, v] of Object.entries(s.params ?? {})) {
            const p = ids.get(id);
            if (p && Number.isFinite(v)) params[id] = Math.min(p.max, Math.max(p.min, p.kind === "integer" ? Math.round(v) : v));
          }
          const hasParams = Object.keys(params).length > 0;
          return { title: s.title, effect: s.effect, params: hasParams ? params : null, mutation: hasParams ? null : (s.mutation || s.title) };
        });
        if (situations.length) return Response.json({ situations: situations.slice(0, count), model: r.model });
      } catch (e) {
        if (attempt === 1) throw e;
      }
    }
    return Response.json({ error: "provider-error", message: "no situations" }, { status: 502 });
  } catch (e) {
    return groqErrorResponse(e);
  }
}
