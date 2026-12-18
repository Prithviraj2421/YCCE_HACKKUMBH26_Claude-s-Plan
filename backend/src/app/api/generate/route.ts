import { streamModel } from "@/lib/server/stream";
import { GENERATION_SYSTEM } from "@/lib/server/prompts";
import { langInfo } from "@/lib/i18n";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  const { prompt, mode, equation, variables, lang } = await req.json().catch(() => ({}));
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 4000) {
    return Response.json({ error: "bad-request", message: "prompt required (≤4000 chars)" }, { status: 400 });
  }
  let user = `Build an interactive scientific micro-application for:\n"""${prompt.trim()}"""`;
  if (mode === "equation" && typeof equation === "string") {
    user += `\n\nEQUATION-TO-UNIVERSE: the learner entered the equation (LaTeX) ${equation}` +
      (Array.isArray(variables) && variables.length ? `\nDetected symbols: ${variables.join(", ")}.` : "") +
      `\nPreserve the exact expression. Treat free constants as adjustable parameters (sliders). Visualize it faithfully (3D surface via lab.surface for z=f(x,y), animated curve/transform for 1-D functions, vector field arrows for vector fields, particles following the field when meaningful). Handle invalid domains (NaN/Infinity, division by zero, sqrt/log of negatives) explicitly and report the number of invalid sample points as a measurement. Explain the math in META.equations.`;
  }
  if (mode === "sketch") user += `\n\nThis came from a learner's hand-drawn sketch. Use the sketch ONLY to know WHICH apparatus/concept, its components, labels and any values written on it. Do NOT copy the drawing's rough proportions or positions: build the standard, physically correct, properly assembled textbook version of that apparatus (e.g. a pendulum = stand + arm + pivot at the arm tip + string from pivot to bob, swinging clear of the post), with correct physics.`;
  const L = langInfo(lang);
  if (L.code !== "en") user += `\n\nNARRATION LANGUAGE: write META.narration.intro and every META.narration.parameters value in ${L.name} (${L.native}, native script), simple spoken style. Everything else (ids, labels, equations, code) stays in English.`;
  return streamModel("generation", GENERATION_SYSTEM, user, { maxOutputTokens: 9000, temperature: 0.35 });
}
