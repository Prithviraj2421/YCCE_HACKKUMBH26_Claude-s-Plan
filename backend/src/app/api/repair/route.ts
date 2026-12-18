import { streamModel } from "@/lib/server/stream";
import { REPAIR_SYSTEM } from "@/lib/server/prompts";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  const { meta, code, error } = await req.json().catch(() => ({}));
  if (typeof code !== "string" || !error) return Response.json({ error: "bad-request" }, { status: 400 });
  const numbered = code.split("\n").map((l: string, i: number) => `${String(i + 1).padStart(4)}| ${l}`).join("\n");
  const msg = String(error?.message ?? "");
  const hint = /undefined or null to object/i.test(msg)
    ? "\nHINT: Object.keys/entries/values/assign (or a spread/for-in helper) received undefined/null. Find every Object.* call and every object you look up by key (lab.state() fields, lookup tables indexed by a parameter value, options objects, uniforms/defines of a ShaderMaterial) and make sure it always exists — give defaults (?? {}) and initialise state before use. If the error line is not inside the module, the bad value was passed INTO a lab.* or THREE call: check their arguments."
    : /is not a function|is not defined/i.test(msg) ? "\nHINT: a name or lab.* function does not exist — use only the API in the LAB API reference." : "";
  const user = `RUNTIME ERROR (real, captured in sandbox):
${JSON.stringify(error).slice(0, 3000)}${hint}

META:
${JSON.stringify(meta).slice(0, 10000)}

FAILING CODE (line numbers relative to the module body):
${numbered.slice(0, 45000)}`;
  return streamModel("repair", REPAIR_SYSTEM, user, { maxOutputTokens: 9000, temperature: 0.2 });
}
