import { streamText, generateText, type ModelMessage } from "ai";
import { getModelChain, configErrorResponse, redact, type Role } from "./llm";
import { withCatalog } from "./assets";

const FIRST_TOKEN_MS = Number(process.env.AI_FIRST_TOKEN_TIMEOUT_MS || 20000);

/** Reasoning ("thinking") effort per role — the biggest latency lever on Gemini 3.x. */
function providerOptions(m: { provider: string; id?: string; offload?: boolean }, role: Role) {
  if (m.provider === "anthropic" || m.provider === "ollama") return undefined;
  // offload providers: only gpt-oss understands reasoningEffort reliably; others get their defaults
  if (m.offload) return m.provider === "groq" && /gpt-oss/.test(m.id ?? "") ? { groq: { reasoningEffort: "low" } } : undefined;
  const effort = process.env[`AI_EFFORT_${role.toUpperCase()}`] || process.env.AI_REASONING_EFFORT || "low";
  return effort === "default" ? undefined : { [m.provider]: { reasoningEffort: effort } };
}

/** Errors worth falling back on: overload, rate limit, retired/unknown model, network. */
function isFallbackable(e: any): boolean {
  const s = describeError(e);
  return /HTTP (404|408|429|500|502|503|504)|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|high demand|timed? ?out|abort|ECONNRESET|fetch failed/i.test(s);
}

/**
 * Stream raw model text. The first line is `@@MODEL <id>` naming the model that actually
 * answered (fallback chain: primary → AI_FALLBACK_MODELS, switching only before the first
 * token). Errors are appended as an `@@ERROR` frame.
 */
export function streamModel(role: Role, system: string, messages: ModelMessage[] | string, opts: { maxOutputTokens?: number; temperature?: number } = {}) {
  let chain;
  try { chain = getModelChain(role); } catch (e) { return configErrorResponse(e); }
  system = withCatalog(system);
  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(c) {
      const failures: string[] = [];
      for (const m of chain) {
        let streamErr: unknown = null;
        let emitted = false;
        // first-token deadline: an overloaded model must not stall the demo — abort and fall back
        const ac = new AbortController();
        const deadline = setTimeout(() => ac.abort(new Error(`first token timed out after ${FIRST_TOKEN_MS} ms`)), FIRST_TOKEN_MS);
        const result = streamText({
          abortSignal: ac.signal,
          model: m.model,
          system,
          ...(typeof messages === "string" ? { prompt: messages } : { messages }),
          maxOutputTokens: opts.maxOutputTokens ?? 8000,
          temperature: opts.temperature ?? 0.4,
          maxRetries: 1,
          providerOptions: providerOptions(m, role) as any,
          onError: ({ error }) => { streamErr = error; },
        });
        try {
          for await (const t of result.textStream) {
            if (!emitted) { clearTimeout(deadline); c.enqueue(enc.encode(`@@MODEL ${m.id}${failures.length ? ` (fallback after: ${failures.join("; ").slice(0, 200)})` : ""}\n`)); emitted = true; }
            c.enqueue(enc.encode(t));
          }
        } catch (e) { streamErr = streamErr ?? e; }
        clearTimeout(deadline);
        if (!streamErr && ac.signal.aborted && !emitted) streamErr = ac.signal.reason;
        if (!streamErr) { if (!emitted) c.enqueue(enc.encode(`@@MODEL ${m.id}\n@@ERROR model returned an empty response\n`)); break; }
        const msg = redact(describeError(streamErr));
        console.error(`[neurolab] ${m.id} failed:`, msg.slice(0, 300));
        if (!emitted && (isFallbackable(streamErr) || m.offload) && m !== chain[chain.length - 1]) {
          failures.push(`${m.id}: ${msg.match(/HTTP \d+/)?.[0] ?? "error"}`);
          continue;
        }
        if (!emitted) c.enqueue(enc.encode(`@@MODEL ${m.id}\n`));
        c.enqueue(enc.encode(`\n@@ERROR ${msg.slice(0, 500)}\n`));
        break;
      }
      c.close();
    },
  });
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "x-neurolab-model": chain[0].id },
  });
}

export async function completeModel(role: Role, system: string, messages: ModelMessage[] | string, opts: { maxOutputTokens?: number; temperature?: number } = {}) {
  const chain = getModelChain(role);
  let last: unknown;
  for (const m of chain) {
    try {
      const r = await generateText({
        model: m.model,
        system,
        ...(typeof messages === "string" ? { prompt: messages } : { messages }),
        maxOutputTokens: opts.maxOutputTokens ?? 2000,
        temperature: opts.temperature ?? 0.3,
        maxRetries: 1,
        providerOptions: providerOptions(m, role) as any,
        // per-model deadline (vision / scientist): an overloaded model falls back instead of hanging
        abortSignal: AbortSignal.timeout(Number(process.env.AI_COMPLETE_TIMEOUT_MS || 35000)),
      });
      return { text: r.text, model: m.id };
    } catch (e) {
      last = e;
      console.error(`[neurolab] ${m.id} failed:`, redact(describeError(e)).slice(0, 300));
      if (!isFallbackable(e) && !m.offload) break;
    }
  }
  throw new Error(redact(describeError(last)).slice(0, 500));
}

export { configErrorResponse };

/** Flatten provider/network errors (AI SDK wraps them; causes carry the useful part). */
export function describeError(e: any, depth = 0): string {
  if (!e || depth > 3) return "";
  const parts = [e.name && e.name !== "Error" ? e.name : "", e.message ?? "", e.statusCode ? `HTTP ${e.statusCode}` : "", typeof e.responseBody === "string" ? e.responseBody.slice(0, 300) : "", e.code ?? ""].filter(Boolean);
  const own = parts.join(" — ") || (typeof e === "string" ? e : "");
  const cause = e.cause ? describeError(e.cause, depth + 1) : e.lastError ? describeError(e.lastError, depth + 1) : "";
  return [own, cause].filter(Boolean).join(" ← ");
}
