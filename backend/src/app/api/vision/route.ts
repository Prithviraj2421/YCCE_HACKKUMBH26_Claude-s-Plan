import { completeModel, configErrorResponse } from "@/lib/server/stream";
import { VISION_SYSTEM } from "@/lib/server/prompts";
import { extractJson } from "@/lib/server/llm";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const { image, hint } = await req.json().catch(() => ({}));
  if (typeof image !== "string" || !image.startsWith("data:image/") || image.length > 6_000_000) {
    return Response.json({ error: "bad-request", message: "image data URL required" }, { status: 400 });
  }
  const [head, b64] = image.split(",");
  const mediaType = head.slice(5, head.indexOf(";"));
  try {
    const r = await completeModel("vision", VISION_SYSTEM, [
      {
        role: "user",
        content: [
          { type: "text", text: `Interpret this image.${hint ? ` Learner note: ${String(hint).slice(0, 400)}` : ""}` },
          { type: "file", mediaType, data: b64 },
        ],
      },
    ], { maxOutputTokens: 900 });
    return Response.json({ interpretation: extractJson(r.text), model: r.model });
  } catch (e) {
    return configErrorResponse(e);
  }
}
