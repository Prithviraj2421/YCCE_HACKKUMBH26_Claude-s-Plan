import { completeModel, configErrorResponse } from "@/lib/server/stream";
import { SCIENTIST_PLAN, SCIENTIST_CONCLUDE } from "@/lib/server/prompts";
import { extractJson } from "@/lib/server/llm";
import { languageInstruction } from "@/lib/i18n";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const { phase, context, plan, results, goal, lang } = await req.json().catch(() => ({}));
  try {
    if (phase === "plan") {
      const r = await completeModel("reasoning", SCIENTIST_PLAN, `${goal ? `LEARNER GOAL: ${String(goal).slice(0, 500)}\n` : ""}EXPERIMENT CONTEXT:\n${JSON.stringify(context).slice(0, 12000)}`, { maxOutputTokens: 700 });
      return Response.json({ plan: extractJson(r.text), model: r.model });
    }
    if (phase === "conclude") {
      const r = await completeModel("reasoning", SCIENTIST_CONCLUDE + languageInstruction(lang), `PLAN: ${JSON.stringify(plan)}\nRECORDED RESULTS (real samples):\n${JSON.stringify(results).slice(0, 8000)}\nUNITS/CONTEXT: ${JSON.stringify(context).slice(0, 4000)}`, { maxOutputTokens: 600 });
      return Response.json({ conclusion: r.text, model: r.model });
    }
    return Response.json({ error: "bad-request" }, { status: 400 });
  } catch (e) {
    return configErrorResponse(e);
  }
}
