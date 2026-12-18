// Groq-only text completion (quiz, report, translation). Deliberately separate from the Gemini
// chain so these features never spend Gemini quota. Models are tried in order on overload/limits.
import { generateText } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { redact } from "./llm";
import { describeError } from "./stream";

export class GroqMissing extends Error {
  constructor() { super("Missing GROQ_API_KEY (quiz, report and translation run on Groq only)"); }
}

const models = () =>
  (process.env.GROQ_MODELS || "openai/gpt-oss-120b,llama-3.3-70b-versatile").split(",").map((s) => s.trim()).filter(Boolean);

export const groqAvailable = () => !!process.env.GROQ_API_KEY;

export async function completeGroq(system: string, prompt: string, opts: { maxOutputTokens?: number; temperature?: number; timeoutMs?: number } = {}) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new GroqMissing();
  const p = createOpenAICompatible({ name: "groq", baseURL: "https://api.groq.com/openai/v1", apiKey: key });
  let last: unknown;
  for (const id of models()) {
    try {
      const r = await generateText({
        model: p.chatModel(id),
        system,
        prompt,
        maxOutputTokens: opts.maxOutputTokens ?? 2500,
        temperature: opts.temperature ?? 0.3,
        maxRetries: 1,
        // gpt-oss reasons before answering; "low" keeps it fast without hurting short JSON tasks
        providerOptions: (/gpt-oss|qwen3/.test(id) ? { groq: { reasoningEffort: "low" } } : undefined) as any,
        abortSignal: AbortSignal.timeout(opts.timeoutMs ?? 30000),
      });
      if (!r.text.trim()) throw new Error("empty response");
      return { text: r.text, model: `groq/${id}` };
    } catch (e) {
      last = e;
      console.error(`[neurolab] groq/${id} failed:`, redact(describeError(e)).slice(0, 300));
    }
  }
  throw new Error(redact(describeError(last)).slice(0, 400));
}

export function groqErrorResponse(e: unknown) {
  if (e instanceof GroqMissing) return Response.json({ error: "missing-config", missing: ["GROQ_API_KEY"], message: e.message }, { status: 503 });
  return Response.json({ error: "provider-error", message: redact(e instanceof Error ? e.message : String(e)) }, { status: 502 });
}
