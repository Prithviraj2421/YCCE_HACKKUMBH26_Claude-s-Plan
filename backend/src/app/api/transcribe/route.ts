// Voice input → text with Groq Whisper (never Gemini). Audio stays server-side → Groq only.
import { redact } from "@/lib/server/llm";

export const runtime = "nodejs";
export const maxDuration = 40;

// Whisper language hints for the app's languages (unknown ones are auto-detected)
const WHISPER = new Set(["en", "hi", "mr", "ta", "te", "bn", "gu", "kn", "ml", "pa", "ur"]);

export async function POST(req: Request) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return Response.json({ error: "missing-config", missing: ["GROQ_API_KEY"], message: "Voice input uses Groq Whisper" }, { status: 503 });
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size < 800 || audio.size > 20_000_000) return Response.json({ error: "bad-request", message: "audio missing or too short" }, { status: 400 });
  const lang = String(form?.get("lang") ?? "en");
  const models = (process.env.GROQ_STT_MODELS || "whisper-large-v3-turbo,whisper-large-v3").split(",").map((s) => s.trim()).filter(Boolean);
  let last = "";
  for (const model of models) {
    const fd = new FormData();
    fd.append("file", audio, (audio as File).name || "speech.webm");
    fd.append("model", model);
    fd.append("response_format", "json");
    fd.append("temperature", "0");
    if (WHISPER.has(lang)) fd.append("language", lang);
    try {
      const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: fd, signal: AbortSignal.timeout(25000) });
      if (!r.ok) { last = `${model}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`; continue; }
      const j = await r.json();
      return Response.json({ text: String(j.text ?? "").trim(), model: `groq/${model}` });
    } catch (e: any) {
      last = `${model}: ${e?.message ?? e}`;
    }
  }
  console.error("[neurolab] transcribe failed:", redact(last).slice(0, 300));
  return Response.json({ error: "provider-error", message: redact(last).slice(0, 300) }, { status: 502 });
}
