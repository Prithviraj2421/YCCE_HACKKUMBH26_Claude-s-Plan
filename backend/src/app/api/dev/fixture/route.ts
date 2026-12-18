// DEVELOPMENT ONLY: serves hand-written TEST FIXTURES (tests/fixtures/*.fixture.js) to the dev hook.
// Returns 404 in production builds. Fixtures are never presented as generated output.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { projectRoot } from "@/lib/server/root";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });
  const name = new URL(req.url).searchParams.get("name") ?? "";
  if (!/^[a-z0-9-]{1,40}$/.test(name)) return Response.json({ error: "bad name" }, { status: 400 });
  try {
    const src = readFileSync(join(projectRoot(), "tests", "fixtures", `${name}.fixture.js`), "utf8");
    const module = { exports: {} as any };
    vm.runInNewContext(src, { module, exports: module.exports }, { timeout: 1000 });
    return Response.json({ meta: module.exports.meta, code: module.exports.code });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 404 });
  }
}
