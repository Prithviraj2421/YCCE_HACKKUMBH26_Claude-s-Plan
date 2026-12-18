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
  const SUMMARY = `The learner just grabbed or selected ONE object (see "summaryOf" in the context). In 2–3 short, plain sentences for a student: what it is, what it does in this experiment, and one live number from its properties or the measurements with its unit. No actions, no headings, no LaTeX blocks.`;
  const system = PROFESSOR_SYSTEM + (mode === "react" ? "\n\n" + PROFESSOR_REACT : mode === "summary" ? "\n\n" + SUMMARY : "") + languageInstruction(lang) + "\n\n" + ctx;
  // summary: tiny prompt + compact context (no tutor system prompt) so the first words arrive in about a second
  if (mode === "summary") return streamModel("reasoning", "You are a friendly science tutor. " + SUMMARY + languageInstruction(lang) + "\n\nCONTEXT:\n" + JSON.stringify(context ?? {}).slice(0, 3000), [{ role: "user", content: "Summarise the object I am holding." }], { maxOutputTokens: 500, temperature: 0.3 });
  if (!history.length || mode === "react") history.push({ role: "user", content: mode === "react" ? "React to my latest manipulation." : "Introduce this experiment briefly and suggest what to try first." });
  return streamModel("reasoning", system, history, { maxOutputTokens: 900, temperature: 0.4 });
}
