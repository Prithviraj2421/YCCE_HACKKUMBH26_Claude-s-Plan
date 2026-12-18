import { streamText, generateText, type ModelMessage } from "ai";
import { getModelChain, configErrorResponse, redact, type Role } from "./llm";
import { withCatalog } from "./assets";

const FIRST_TOKEN_MS = Number(process.env.AI_FIRST_TOKEN_TIMEOUT_MS || 20000);
// Generation must be interactive in ≤ 15 s: a slow-starting model gets a parallel "hedge" on the next model in the chain
const HEDGE_MS = Number(process.env.AI_HEDGE_MS || 3500);
const GEN_FIRST_TOKEN_MS = Number(process.env.AI_GENERATION_FIRST_TOKEN_MS || 7000);

/** Reasoning ("thinking") effort per role — the biggest latency lever on Gemini 3.x. */
function providerOptions(m: { provider: string; id?: string; offload?: boolean }, role: Role) {
  if (m.provider === "anthropic" || m.provider === "ollama") return undefined;
  // offload providers: only gpt-oss understands reasoningEffort reliably; others get their defaults
  if (m.offload) return m.provider === "groq" && /gpt-oss/.test(m.id ?? "") ? { groq: { reasoningEffort: "low" } } : undefined;
  // generation thinks as little as possible (biggest latency cost); models that reject "minimal" are remembered and get "low"
  let effort = process.env[`AI_EFFORT_${role.toUpperCase()}`] || (role === "generation" ? "minimal" : process.env.AI_REASONING_EFFORT || "low");
  if (effort === "minimal" && NO_MINIMAL.has(m.id ?? "")) effort = "low";
  return effort === "default" ? undefined : { [m.provider]: { reasoningEffort: effort } };
}
const NO_MINIMAL = new Set<string>();
const rejectsEffort = (e: unknown) => /reasoning_effort|reasoningEffort|thinking_level/i.test(describeError(e));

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
  const firstTokenMs = role === "generation" ? Math.min(FIRST_TOKEN_MS, GEN_FIRST_TOKEN_MS) : FIRST_TOKEN_MS;
  const open = (m: (typeof chain)[number]) => {
    const ac = new AbortController();
    let err: unknown = null;
    const result = streamText({
      abortSignal: ac.signal, model: m.model, system,
      ...(typeof messages === "string" ? { prompt: messages } : { messages }),
      maxOutputTokens: opts.maxOutputTokens ?? 8000, temperature: opts.temperature ?? 0.4, maxRetries: 0,
      providerOptions: providerOptions(m, role) as any,
      onError: ({ error }) => { err = error; },
    });
    const it = result.textStream[Symbol.asyncIterator]();
    const first = it.next().then((r) => { if (r.done) throw err ?? new Error("empty response"); return r.value; });
    first.catch(() => {}); // a cancelled hedge must never surface as an unhandled rejection
    const finish = Promise.resolve(result.finishReason).catch(() => undefined);
    return { m, ac, it, first, finish, error: () => err };
  };
  const body = new ReadableStream({
    async start(c) {
      const failures: string[] = [];
      let tried = 0;
      // hedged start (generation, or any role with a fallback): primary, plus the next model if no token within HEDGE_MS
      if (chain.length > 1 && (role === "generation" || role === "repair")) {
        const runs = [open(chain[0])];
        let hedgeTimer: any;
        const hedge = new Promise<void>((res) => { hedgeTimer = setTimeout(() => { runs.push(open(chain[1])); res(); }, HEDGE_MS); });
        const winner = await new Promise<{ run: ReturnType<typeof open>; value: string } | null>((resolve) => {
          let pending = 1, done = false;
          const watch = (run: ReturnType<typeof open>): void => void run.first.then((value) => { if (!done) { done = true; resolve({ run, value }); } }).catch((e) => {
            if (!done && rejectsEffort(e) && !NO_MINIMAL.has(run.m.id)) { NO_MINIMAL.add(run.m.id); const again = open(run.m); runs.push(again); watch(again); return; }
            failures.push(`${run.m.id}: ${redact(describeError(e)).match(/HTTP \d+/)?.[0] ?? "error"}`); if (--pending === 0 && !done) { done = true; resolve(null); } });
          watch(runs[0]);
          hedge.then(() => { if (!done) { pending++; watch(runs[1]); } });
          setTimeout(() => { if (!done) { done = true; resolve(null); } }, firstTokenMs + HEDGE_MS);
        });
        clearTimeout(hedgeTimer);
        tried = Math.max(runs.length, 1);
        for (const r of runs) if (r !== winner?.run) r.ac.abort();
        if (winner) {
          const { run, value } = winner;
          c.enqueue(enc.encode(`@@MODEL ${run.m.id}${run.m !== chain[0] ? ` (hedge: ${chain[0].id} slow to start)` : ""}\n`));
          c.enqueue(enc.encode(value));
          try {
            for (let r = await run.it.next(); !r.done; r = await run.it.next()) c.enqueue(enc.encode(r.value));
            // errors reported only via onError end the text stream silently — surface them (the client continues a cut-off answer)
            if (run.error()) c.enqueue(enc.encode(`\n@@ERROR ${redact(describeError(run.error())).slice(0, 500)}\n`));
            run.finish.then((f) => { if (f && f !== "stop") console.warn(`[neurolab] ${run.m.id} finished early: ${f}`); }, () => {});
          } catch (e) { c.enqueue(enc.encode(`\n@@ERROR ${redact(describeError(run.error() ?? e)).slice(0, 500)}\n`)); }
          c.close();
          return;
        }
      }
      const rest = chain.slice(tried);
      for (let mi = 0; mi < rest.length; mi++) {
        const m = rest[mi];
        let streamErr: unknown = null;
        let emitted = false;
        // first-token deadline: an overloaded model must not stall the demo — abort and fall back
        const ac = new AbortController();
        const deadline = setTimeout(() => ac.abort(new Error(`first token timed out after ${firstTokenMs} ms`)), firstTokenMs);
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
        if (!emitted && rejectsEffort(streamErr) && !NO_MINIMAL.has(m.id)) { NO_MINIMAL.add(m.id); mi--; continue; }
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
