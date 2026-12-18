// Natural multilingual narration via Gemini text-to-speech (server-side; key never leaves the server).
// Returns audio/wav. The client falls back to the browser's speech engine if this fails.
import { redact } from "@/lib/server/llm";

export const runtime = "nodejs";
export const maxDuration = 60;

const LANG_NAMES: Record<string, string> = {
  en: "English (Indian accent)", hi: "Hindi", mr: "Marathi", bn: "Bengali", te: "Telugu", ta: "Tamil",
  gu: "Gujarati", ur: "Urdu", kn: "Kannada", or: "Odia", ml: "Malayalam", pa: "Punjabi",
};

function wav(pcm: Buffer, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export async function POST(req: Request) {
  const { text, lang = "en", voice } = await req.json().catch(() => ({}));
  if (typeof text !== "string" || !text.trim() || text.length > 1500) return Response.json({ error: "bad-request" }, { status: 400 });
  const key = process.env.AI_API_KEY;
  if (!key || (process.env.AI_PROVIDER || "") !== "gemini") return Response.json({ error: "tts-unavailable" }, { status: 503 });
  const models = (process.env.AI_TTS_MODELS || "gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview,gemini-2.5-flash-preview-tts").split(",").map((s) => s.trim()).filter(Boolean);
  const voiceName = voice || process.env.AI_TTS_VOICE || "Sulafat";
  // short style cue (Gemini TTS follows "Say …:" prompts without reading the cue aloud)
  const style = process.env.AI_TTS_STYLE ?? "Say warmly and clearly, like a friendly teacher";
  void LANG_NAMES;
  let lastErr = "";
  for (const model of models) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: style ? `${style}: ${text.trim()}` : text.trim() }] }],
          generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } },
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (!r.ok) { lastErr = `${model}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`; continue; }
      const j = await r.json();
      const part = j.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
      if (!part) { lastErr = `${model}: no audio`; continue; }
      const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType ?? "")?.[1] ?? 24000);
      const audio = wav(Buffer.from(part.inlineData.data, "base64"), rate);
      return new Response(new Uint8Array(audio), { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store", "x-tts-model": model, "x-tts-voice": voiceName } });
    } catch (e) {
      lastErr = `${model}: ${(e as Error).message}`;
    }
  }
  return Response.json({ error: "tts-failed", message: redact(lastErr) }, { status: 502 });
}
