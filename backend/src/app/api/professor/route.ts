import { streamModel } from "@/lib/server/stream";
import { PROFESSOR_SYSTEM, PROFESSOR_REACT } from "@/lib/server/prompts";
import type { ModelMessage } from "ai";
import { languageInstruction } from "@/lib/i18n";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const { messages, context, mode, lang } = await req.json().catch(() => ({}));
  const ctx = `SIMULATION CONTEXT (exact, live):\n${JSON.stringify(context ?? {}).slice(0, 14000)}`;
  const history: ModelMessage[] = (Array.isArray(messages) ? messages : [])
    .slice(-12)
    .filter((m: any) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m: any) => ({ role: m.role, content: m.content.slice(0, 3000) }));
  const system = PROFESSOR_SYSTEM + (mode === "react" ? "\n\n" + PROFESSOR_REACT : "") + languageInstruction(lang) + "\n\n" + ctx;
  if (!history.length || mode === "react") history.push({ role: "user", content: mode === "react" ? "React to my latest manipulation." : "Introduce this experiment briefly and suggest what to try first." });
  return streamModel("reasoning", system, history, { maxOutputTokens: 900, temperature: 0.4 });
}
