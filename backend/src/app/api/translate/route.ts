// Batch translation of narration lines when the learner switches language mid-experiment.
import { completeModel, configErrorResponse } from "@/lib/server/stream";
import { extractJson } from "@/lib/server/llm";
import { langInfo } from "@/lib/i18n";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const { texts, lang } = await req.json().catch(() => ({}));
  if (!Array.isArray(texts) || !texts.length || texts.length > 40) return Response.json({ error: "bad-request" }, { status: 400 });
  const l = langInfo(lang);
  if (l.code === "en") return Response.json({ texts });
  try {
    const r = await completeModel(
      "reasoning",
      `Translate each string into ${l.name} (${l.native}, native script) for a school science narration that will be read aloud. Natural, simple, spoken style. Keep numbers, units and symbols. Return ONLY JSON: {"texts": [...]} with the same order and count.`,
      JSON.stringify({ texts: texts.map((t: unknown) => String(t).slice(0, 800)) }),
      { maxOutputTokens: 2500, temperature: 0.2 },
    );
    const out = extractJson(r.text).texts;
    if (!Array.isArray(out) || out.length !== texts.length) throw new Error("translation count mismatch");
    return Response.json({ texts: out.map(String) });
  } catch (e) {
    return configErrorResponse(e);
  }
}
