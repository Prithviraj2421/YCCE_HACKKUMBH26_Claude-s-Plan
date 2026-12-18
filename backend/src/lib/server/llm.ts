// FlashRouter — server-side model routing. Credentials never leave the server.
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createAnthropic } from "@ai-sdk/anthropic";

export type Role = "generation" | "reasoning" | "repair" | "vision";

const PRESETS: Record<string, string> = {
  groq: "https://api.groq.com/openai/v1",
  openrouter: "https://openrouter.ai/api/v1",
  openai: "https://api.openai.com/v1",
  together: "https://api.together.xyz/v1",
  deepseek: "https://api.deepseek.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  cerebras: "https://api.cerebras.ai/v1",
  mistral: "https://api.mistral.ai/v1",
};

/** Keys for "offload" providers (separate from AI_API_KEY, which belongs to AI_PROVIDER). */
const KEY_ENV: Record<string, string> = {
  groq: "GROQ_API_KEY", openrouter: "OPENROUTER_API_KEY", cerebras: "CEREBRAS_API_KEY", mistral: "MISTRAL_API_KEY",
  gemini: "GEMINI_API_KEY", openai: "OPENAI_API_KEY", together: "TOGETHER_API_KEY", deepseek: "DEEPSEEK_API_KEY",
};

export type ChainModel = ReturnType<typeof getModel> & { offload?: boolean };

/**
 * Per-role offload: AI_OFFLOAD_<ROLE>="groq:openai/gpt-oss-120b,openrouter:qwen/qwen3-coder:free".
 * These are tried BEFORE the main provider, so light work stops spending the main (Gemini) quota.
 * Entries whose key is missing are skipped silently; the main chain stays as the fallback.
 */
export function offloadChain(role: Role): ChainModel[] {
  const raw = process.env[`AI_OFFLOAD_${role.toUpperCase()}`] || "";
  const out: ChainModel[] = [];
  for (const item of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    const i = item.indexOf(":");
    if (i < 1) continue;
    const provider = item.slice(0, i).toLowerCase(), id = item.slice(i + 1);
    if (provider === "ollama") {
      const base = (process.env.OLLAMA_BASE_URL || "http://localhost:11434").replace(/\/$/, "") + "/v1";
      out.push({ model: createOpenAICompatible({ name: "ollama", baseURL: base }).chatModel(id), id: `ollama/${id}`, provider, offload: true });
      continue;
    }
    const key = process.env[KEY_ENV[provider] ?? ""] || (provider === (process.env.AI_PROVIDER || "").toLowerCase() ? process.env.AI_API_KEY : "");
    const baseURL = PRESETS[provider];
    if (!key || !baseURL) continue;
    const p = createOpenAICompatible({ name: provider, baseURL, apiKey: key });
    out.push({ model: p.chatModel(id), id: `${provider}/${id}`, provider, offload: true });
  }
  return out;
}

export class ConfigError extends Error {
  constructor(public missing: string[]) {
    super(`Missing AI configuration: ${missing.join(", ")}`);
  }
}

export function aiConfig() {
  const provider = (process.env.AI_PROVIDER || "").toLowerCase();
  const generation = process.env.AI_GENERATION_MODEL || "";
  return {
    provider,
    models: {
      generation,
      reasoning: process.env.AI_REASONING_MODEL || generation,
      repair: process.env.AI_REPAIR_MODEL || generation,
      vision: process.env.AI_VISION_MODEL || "",
    } as Record<Role, string>,
  };
}

/** Primary model for the role followed by AI_FALLBACK_MODELS (comma-separated, same provider). */
export function getModelChain(role: Role): ChainModel[] {
  const off = offloadChain(role);
  let main: ChainModel[] = [];
  try { main = mainChain(role); } catch (e) { if (!off.length) throw e; }
  return [...off, ...main.filter((m) => !off.some((o) => o.id === m.id))];
}

function mainChain(role: Role): ChainModel[] {
  const primary = getModel(role);
  const fallbacks = (process.env.AI_FALLBACK_MODELS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const chain = [primary];
  for (const id of fallbacks) {
    try { const m = getModel(role, id) as ChainModel; if (!chain.some((c) => c.id === m.id)) chain.push(m); } catch {}
  }
  return chain;
}

export function getModel(role: Role, overrideId?: string) {
  const { provider, models: configured } = aiConfig();
  const models = overrideId ? { ...configured, [role]: overrideId } : configured;
  const missing: string[] = [];
  if (!provider) missing.push("AI_PROVIDER");
  const modelId = models[role];
  if (!modelId) missing.push(role === "vision" ? "AI_VISION_MODEL" : "AI_GENERATION_MODEL");
  if (provider === "ollama") {
    const base = (process.env.OLLAMA_BASE_URL || "http://localhost:11434").replace(/\/$/, "") + "/v1";
    const id = modelId || process.env.OLLAMA_MODEL || "";
    if (!id) throw new ConfigError(["OLLAMA_MODEL"]);
    const p = createOpenAICompatible({ name: "ollama", baseURL: base });
    return { model: p.chatModel(id), id: `ollama/${id}`, provider };
  }
  if (provider && !process.env.AI_API_KEY) missing.push("AI_API_KEY");
  if (missing.length) throw new ConfigError(missing);
  if (provider === "anthropic") {
    const p = createAnthropic({ apiKey: process.env.AI_API_KEY, ...(process.env.AI_BASE_URL ? { baseURL: process.env.AI_BASE_URL } : {}) });
    return { model: p(modelId), id: `anthropic/${modelId}`, provider };
  }
  const baseURL = process.env.AI_BASE_URL || PRESETS[provider];
  if (!baseURL) throw new ConfigError(["AI_BASE_URL"]);
  const p = createOpenAICompatible({ name: provider, baseURL, apiKey: process.env.AI_API_KEY });
  return { model: p.chatModel(modelId), id: `${provider}/${modelId}`, provider };
}

export function configErrorResponse(e: unknown) {
  if (e instanceof ConfigError) {
    return Response.json({ error: "missing-config", missing: e.missing, message: e.message }, { status: 503 });
  }
  const msg = e instanceof Error ? e.message : String(e);
  return Response.json({ error: "provider-error", message: redact(msg) }, { status: 502 });
}

export function redact(s: string) {
  const key = process.env.AI_API_KEY;
  let out = s;
  for (const k of [key, ...Object.values(KEY_ENV).map((n) => process.env[n])]) if (k && k.length > 6) out = out.split(k).join("[REDACTED]");
  return out.replace(/(sk|gsk|or)-[A-Za-z0-9_-]{12,}/g, "[REDACTED]");
}

/** Pull the first balanced JSON object out of a model reply. */
export function extractJson(text: string): any {
  const t = text.replace(/```(?:json)?/g, "");
  const start = t.indexOf("{");
  if (start < 0) throw new Error("model returned no JSON");
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(t.slice(start, i + 1));
  }
  throw new Error("unterminated JSON in model reply");
}
