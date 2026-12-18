import { streamModel } from "@/lib/server/stream";
import { MUTATION_SYSTEM } from "@/lib/server/prompts";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  const { request, meta, code, state, layout } = await req.json().catch(() => ({}));
  if (typeof request !== "string" || !request.trim() || typeof code !== "string") {
    return Response.json({ error: "bad-request" }, { status: 400 });
  }
  const user = `MUTATION REQUEST: """${request.slice(0, 1500)}"""

CURRENT META:
${JSON.stringify(meta).slice(0, 12000)}

LIVE STATE (exact):
${JSON.stringify(state ?? {}).slice(0, 4000)}

MEASURED SCENE GEOMETRY (world units, from the running scene: per registered object size [x,y,z], centre, longAxis, screen = fraction of the view it fills, onScreen = visible fraction; overlaps = bounding-box intersections; geometryChecks = your geometry invariants):
${JSON.stringify(layout ?? {}).slice(0, 5000)}

CURRENT CODE:
${code.slice(0, 40000)}`;
  return streamModel("generation", MUTATION_SYSTEM, user, { maxOutputTokens: 9000, temperature: 0.3 });
}
