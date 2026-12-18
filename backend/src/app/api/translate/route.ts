// Batch translation of narration lines when the learner switches language mid-experiment.
// Groq first (fast, saves Gemini quota); Gemini only as a fallback if Groq is missing/failing.
import { completeModel, configErrorResponse } from "@/lib/server/stream";
import { extractJson } from "@/lib/server/llm";
import { completeGroq, groqAvailable } from "@/lib/server/groq";
import { langInfo } from "@/lib/i18n";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const { texts, lang } = await req.json().catch(() => ({}));
  if (!Array.isArray(texts) || !texts.length || texts.length > 40) return Response.json({ error: "bad-request" }, { status: 400 });
  const l = langInfo(lang);
  if (l.code === "en") return Response.json({ texts });
  const system = `Translate each string into ${l.name} (${l.native}, native script) for a school science narration that will be read aloud. Natural, simple, spoken style. Keep numbers, units and symbols. Return ONLY JSON: {"texts": [...]} with the same order and count.`;
  const input = JSON.stringify({ texts: texts.map((t: unknown) => String(t).slice(0, 800)) });
  const parse = (text: string) => {
    const out = extractJson(text).texts;
    if (!Array.isArray(out) || out.length !== texts.length) throw new Error("translation count mismatch");
    return out.map(String);
  };
  if (groqAvailable()) {
    try {
      const r = await completeGroq(system, input, { maxOutputTokens: 3000, temperature: 0.2, timeoutMs: 20000 });
      return Response.json({ texts: parse(r.text), model: r.model });
    } catch (e) {
      console.error("[neurolab] groq translation failed, falling back:", (e as Error).message.slice(0, 200));
    }
  }
  try {
    const r = await completeModel("reasoning", system, input, { maxOutputTokens: 2500, temperature: 0.2 });
    return Response.json({ texts: parse(r.text), model: r.model });
  } catch (e) {
    return configErrorResponse(e);
  }
}
