import { aiConfig, getModelChain, ConfigError } from "@/lib/server/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Reports which models are configured (never the key itself).
export async function GET(req: Request) {
  const cfg = aiConfig();
  if (new URL(req.url).searchParams.get("models") === "1" && cfg.provider === "gemini" && process.env.AI_API_KEY) {
    // Lists model ids available to the configured key (key stays server-side).
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/models", { headers: { Authorization: `Bearer ${process.env.AI_API_KEY}` } });
    const j = await r.json().catch(() => ({}));
    return Response.json({ status: r.status, models: (j.data ?? []).map((m: any) => m.id) });
  }
  const status: Record<string, { ok: boolean; id?: string; missing?: string[] }> = {};
  for (const role of ["generation", "reasoning", "repair", "vision"] as const) {
    try { const c = getModelChain(role); status[role] = { ok: true, id: c[0].id, chain: c.map((m) => m.id) } as any; }
    catch (e) { status[role] = { ok: false, missing: e instanceof ConfigError ? e.missing : [String(e)] }; }
  }
  return Response.json({ provider: cfg.provider || null, status });
}
