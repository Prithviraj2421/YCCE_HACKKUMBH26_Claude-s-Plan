import { existsSync } from "node:fs";
import { join } from "node:path";

/** Project root even when `next dev <dir>` is launched from a parent folder. */
export function projectRoot() {
  const cwd = process.cwd();
  if (existsSync(join(cwd, "runtime-src"))) return cwd;
  if (existsSync(join(cwd, "neurolab", "runtime-src"))) return join(cwd, "neurolab");
  return cwd;
}
