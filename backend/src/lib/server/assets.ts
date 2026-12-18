// Asset catalog (geometry only — no simulation logic). The model may pick an asset by id;
// the sandbox requests it through the bridge and the host serves only catalog files.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { projectRoot } from "./root";

export interface AssetEntry {
  id: string;
  name: string;
  description: string;
  tags: string[];
  format: "glb" | "gltf" | "obj" | "stl" | "pdb" | "points" | "image" | "texture";
  library?: boolean;
  file: string;
  bytes: number;
  license: string;
  source: string;
  attribution?: string;
  parts?: string[];
}

let cache: { mtime: number; entries: AssetEntry[] } | null = null;

export function loadCatalog(): AssetEntry[] {
  const p = join(projectRoot(), "public", "assets", "catalog.json");
  if (!existsSync(p)) return [];
  try {
    const entries = JSON.parse(readFileSync(p, "utf8")) as AssetEntry[];
    cache = { mtime: Date.now(), entries };
    return entries;
  } catch {
    return cache?.entries ?? [];
  }
}

function specimenList(): { id: string; description: string }[] {
  const p = join(projectRoot(), "public", "runtime", "specimens.json");
  try { return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : []; } catch { return []; }
}

export function catalogText() {
  const list = loadCatalog();
  const meshes = list.length
    ? list.map((a) => `${a.id} — ${a.description}${a.parts?.length ? ` [parts: ${a.parts.slice(0, 12).join(", ")}]` : ""}${a.format === "pdb" ? " (real molecular structure: atoms + bonds, ball-and-stick)" : ""}${a.format === "image" ? " (2D ILLUSTRATION: picture panel in 3D, or draw obj.userData.image in 2D)" : ""}${a.library ? " [library]" : ""}`).join("\n")
    : "(no mesh assets installed)";
  const specimens = specimenList().map((s) => `specimen:${s.id} — ${s.description} (GPU point cloud)`).join("\n");
  return `Meshes / molecules (await lab.asset(id, {size})):\n${meshes}\nPoint-cloud specimens (await lab.asset('specimen:<name>', {size, count, color})) — schematic, good for structure/atmosphere; recolor or animate per-point from your simulation:\n${specimens}`;
}

export function withCatalog(system: string) {
  return system.includes("{{ASSET_CATALOG}}") ? system.replace("{{ASSET_CATALOG}}", catalogText()) : system;
}
