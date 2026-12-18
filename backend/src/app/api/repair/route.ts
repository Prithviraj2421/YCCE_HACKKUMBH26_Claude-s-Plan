import { streamModel } from "@/lib/server/stream";
import { REPAIR_SYSTEM } from "@/lib/server/prompts";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  const { meta, code, error } = await req.json().catch(() => ({}));
  if (typeof code !== "string" || !error) return Response.json({ error: "bad-request" }, { status: 400 });
  const numbered = code.split("\n").map((l: string, i: number) => `${String(i + 1).padStart(4)}| ${l}`).join("\n");
  const user = `RUNTIME ERROR (real, captured in sandbox):
${JSON.stringify(error).slice(0, 3000)}

META:
${JSON.stringify(meta).slice(0, 10000)}

FAILING CODE (line numbers relative to the module body):
${numbered.slice(0, 45000)}`;
  return streamModel("repair", REPAIR_SYSTEM, user, { maxOutputTokens: 9000, temperature: 0.2 });
}
