// Biology visual library: curated 3D models + 2D illustrations, merged into public/assets/catalog.json.
// GEOMETRY / PICTURES ONLY — all physics, controls and narration are still generated per prompt, and the
// generated code always supplies a procedural fallback (lab.asset(id, {fallback})) so a missing or
// failed asset never breaks a lab.
//
//   node scripts/library.mjs pick      choose a model/illustration for every topic in scripts/library-topics.json
//                                      (Sketchfab + Servier search are public — no key needed) → scripts/library-lock.json
//   node scripts/library.mjs fetch     download + optimise everything in the lock file → public/assets/lib/*,
//                                      catalog entries (library:true) and LIBRARY_CREDITS.md
//                                      Sketchfab downloads need SKETCHFAB_API_TOKEN (in .env.local or the env).
//   node scripts/library.mjs search "query"   list candidates (to override a pick by hand in library-lock.json)
//
// Licenses accepted: CC0 / public domain, CC BY, CC BY-SA. Non-commercial (NC) and no-derivatives (ND)
// licenses are rejected because the models are compressed/recoloured (a derivative) and the project may be shown publicly.
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const root = process.cwd();
const ASSETS = join(root, "public", "assets");
const LIB = join(ASSETS, "lib");
const TOPICS = join(root, "scripts", "library-topics.json");
const LOCK = join(root, "scripts", "library-lock.json");
const MAX_BYTES = 11 * 1024 * 1024; // host refuses assets > 12 MB
const UA = { "User-Agent": "Mozilla/5.0 (library builder)" };
const OK_LICENSES = new Set(["cc0", "by", "by-sa", "pd", "public-domain"]);
/** Sketchfab search results only carry the license label; map it (NC / ND / Standard / Editorial → rejected). */
function licenseSlug(l) {
  if (l?.slug) return l.slug;
  const s = String(l?.label ?? "").toLowerCase();
  if (/noncommercial|non-commercial|noderiv|no deriv|standard|editorial/.test(s)) return "restricted";
  if (/cc0|public domain/.test(s)) return "cc0";
  if (/sharealike|share alike/.test(s)) return "by-sa";
  if (/attribution/.test(s)) return "by";
  return "unknown";
}

function env(name) {
  if (process.env[name]) return process.env[name];
  const p = join(root, ".env.local");
  if (!existsSync(p)) return "";
  const m = readFileSync(p, "utf8").match(new RegExp(`^${name}=(.*)$`, "m"));
  return m ? m[1].trim() : "";
}
const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);
const getJson = async (url, headers = {}) => {
  const r = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url.split("?")[0]}`);
  return r.json();
};
const getText = async (url) => {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.text();
};

// ---------------------------------------------------------------- Sketchfab (search is public; download needs a token)
// Words that don't identify the subject (a "human anatomy" match alone is not a heart).
const GENERIC = new Set(["human", "anatomy", "anatomical", "realistic", "cross", "section", "model", "3d", "cell", "system", "the", "of", "and", "layers", "development"]);
/**
 * Sketchfab ranks by popularity across loose matches ("animal cell" → a cat), so a candidate must
 * name the subject: every `must` word (default: the query's non-generic words) appears in its NAME.
 * No match → topic left out, and labs build that object procedurally (the fallback).
 */
async function sketchfabSearch(q, { maxFaces = 400000, maxGlbMB = 60, must } = {}) {
  const words = (must ?? q.toLowerCase().split(/\W+/).filter((w) => w && !GENERIC.has(w))).map((w) => w.toLowerCase());
  const results = [];
  for (const sort of ["-likeCount", ""]) { // popular first, then relevance order
    const url = `https://api.sketchfab.com/v3/search?type=models&downloadable=true&count=24${sort ? `&sort_by=${sort}` : ""}&q=${encodeURIComponent(q)}`;
    for (const m of (await getJson(url)).results || []) if (!results.some((r) => r.uid === m.uid)) results.push(m);
  }
  const named = (m) => { const n = String(m.name).toLowerCase(); return words.every((w) => n.includes(w)); };
  return results
    .filter((m) => named(m) && OK_LICENSES.has(licenseSlug(m.license)) && (m.faceCount ?? 0) <= maxFaces && (m.archives?.glb?.size ?? 0) <= maxGlbMB * 1048576 && !m.isAgeRestricted)
    .sort((a, b) => (b.likeCount ?? 0) - (a.likeCount ?? 0))
    .map((m) => ({
      source: "sketchfab", uid: m.uid, name: m.name, author: m.user?.displayName || m.user?.username, authorUrl: m.user?.profileUrl,
      url: m.viewerUrl, license: m.license?.label, licenseSlug: licenseSlug(m.license), likes: m.likeCount, faces: m.faceCount, glbBytes: m.archives?.glb?.size,
    }));
}
async function sketchfabDownload(uid, out) {
  const token = env("SKETCHFAB_API_TOKEN");
  if (!token) throw new Error("needs SKETCHFAB_API_TOKEN");
  const meta = await getJson(`https://api.sketchfab.com/v3/models/${uid}`);
  if (!OK_LICENSES.has(licenseSlug(meta.license))) throw new Error(`license ${meta.license?.label} not allowed`);
  const d = await getJson(`https://api.sketchfab.com/v3/models/${uid}/download`, { Authorization: `Token ${token}` });
  if (!d.glb?.url) throw new Error("no GLB archive offered for this model");
  const r = await fetch(d.glb.url, { signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw new Error(`download HTTP ${r.status}`);
  writeFileSync(out, Buffer.from(await r.arrayBuffer()));
}

// ---------------------------------------------------------------- Servier Medical Art (CC BY 4.0 illustrations)
let servierSlugs = null;
async function allServierSlugs() {
  if (servierSlugs) return servierSlugs;
  const set = new Set();
  for (const i of ["", "2", "3", "4", "5"]) {
    try { for (const m of (await getText(`https://smart.servier.com/smart_image-sitemap${i}.xml`)).matchAll(/smart_image\/([a-z0-9-]+)\//g)) set.add(m[1]); } catch {}
  }
  return (servierSlugs = [...set]);
}
async function servierSearch(q, n = 3, pinned) {
  const words = q.toLowerCase().split(/\W+/).filter(Boolean);
  const score = (s) => (s === words.join("-") ? 100 : 0) + words.reduce((t, w) => t + (s.startsWith(w) ? 10 : s.split("-").includes(w) ? 6 : s.includes(w) ? 2 : 0), 0) - s.length / 40;
  const slugs = pinned ? [pinned] : (await allServierSlugs()).map((s) => [s, score(s)]).filter(([, v]) => v > 1).sort((a, b) => b[1] - a[1]).slice(0, n).map(([s]) => s);
  const out = [];
  for (const slug of slugs) {
    try {
      const page = await getText(`https://smart.servier.com/smart_image/${slug}/`);
      const img = /og:image" content="([^"]+\.png)"/.exec(page)?.[1];
      const title = /<title>([^<]+?)(?: - Servier Medical Art)?<\/title>/.exec(page)?.[1]?.trim();
      if (img) out.push({ source: "servier", slug, name: title || slug, url: `https://smart.servier.com/smart_image/${slug}/`, image: img, author: "Servier Medical Art", license: "CC BY 4.0", licenseSlug: "by" });
    } catch {}
  }
  return out;
}

// ---------------------------------------------------------------- NIH 3D (by entry id, e.g. "3DPX-000320")
async function nih3dEntry(entry) {
  const html = await getText(`https://3d.nih.gov/entries/${entry}`);
  const lic = /license\\":\\"([^\\"]+)/.exec(html)?.[1] ?? "";
  // S3 links are not public; the site's own endpoint (/api + outputFileUrl of the GLB's fileId) serves the file.
  const fileId = /\\"fileId\\":(\d+),\\"s3Location\\":\\"https:\/\/nih3d-v2-data[^"\\]+?\.glb/.exec(html)?.[1];
  const rel = fileId ? new RegExp(`outputFileUrl\\\\":\\\\"(/submissions/[^"\\\\]+/output-files/${fileId})`).exec(html)?.[1] : null;
  const glb = rel ? `https://3d.nih.gov/api${rel}` : null;
  const slug = lic.toLowerCase().replace(/^cc-/, "").replace(/^cc0.*/, "cc0").replace(/public.?domain/, "pd");
  return { source: "nih3d", entry, url: `https://3d.nih.gov/entries/${entry}`, license: lic, licenseSlug: slug, glb };
}

// ---------------------------------------------------------------- optimise (keeps named parts so they can be highlighted)
function optimize(src, out, { textureSize = 1024, simplify = false, ratio = 0.5 } = {}) {
  const cli = join(root, "node_modules", "@gltf-transform", "cli", "bin", "cli.js");
  const args = ["optimize", src, out, "--compress", "meshopt", "--texture-compress", "webp", "--texture-size", String(textureSize),
    "--join-named", "false", "--flatten", "false", "--instance", "false", "--palette", "false"];
  if (simplify) args.push("--simplify", "true", "--simplify-ratio", String(ratio), "--simplify-error", ratio < 0.5 ? "0.01" : "0.002");
  else args.push("--simplify", "false");
  execFileSync(process.execPath, [cli, ...args], { stdio: "ignore" });
}
function shrinkToLimit(src, out) {
  for (const o of [{ textureSize: 1024 }, { textureSize: 512 }, { textureSize: 512, simplify: true }, { textureSize: 256, simplify: true }, { textureSize: 256, simplify: true, ratio: 0.2 }, { textureSize: 256, simplify: true, ratio: 0.08 }]) {
    optimize(src, out, o);
    if (statSync(out).size <= MAX_BYTES) return o;
  }
  throw new Error(`still larger than ${MAX_BYTES >> 20} MB after optimisation`);
}
async function partNames(file) {
  try {
    const { NodeIO } = await import("@gltf-transform/core");
    const { ALL_EXTENSIONS } = await import("@gltf-transform/extensions");
    const { MeshoptDecoder } = await import("meshoptimizer");
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
    const doc = await io.read(file);
    const names = doc.getRoot().listNodes().filter((n) => n.getMesh()).map((n) => n.getName() || n.getMesh().getName()).filter(Boolean);
    const clean = [...new Set(names.map((s) => s.replace(/[_.]+/g, " ").replace(/\s*(mesh|material|geo|obj|object)?\s*\d*$/i, "").trim()).filter((s) => s.length > 2 && !/^(mesh|node|object|default|scene|root|polysurface|group)\b/i.test(s)))];
    return clean.slice(0, 30);
  } catch { return []; }
}

// ---------------------------------------------------------------- commands
async function pick(only) {
  const topics = readJson(TOPICS, []);
  const lock = readJson(LOCK, {});
  for (const t of topics) {
    if (only === "images" && t.kind !== "image") continue;
    if (only === "models" && t.kind === "image") continue;
    if (lock[t.id]?.pinned) { console.log(`= ${t.id} (pinned)`); continue; }
    try {
      if (t.kind === "image") {
        const c = (await servierSearch(t.query, 1, t.servier))[0];
        if (!c) { console.log(`✗ ${t.id}: no Servier illustration for "${t.query}"`); continue; }
        lock[t.id] = c; console.log(`✓ ${t.id}: Servier "${c.name}"`);
      } else if (t.nih3d) {
        const c = await nih3dEntry(t.nih3d);
        if (!OK_LICENSES.has(c.licenseSlug) || !c.glb) { console.log(`✗ ${t.id}: NIH ${t.nih3d} license ${c.license || "?"} / glb ${!!c.glb}`); continue; }
        lock[t.id] = c; console.log(`✓ ${t.id}: NIH 3D ${t.nih3d} (${c.license})`);
      } else {
        const c = (await sketchfabSearch(t.query, { must: t.must }))[0];
        if (!c) { console.log(`✗ ${t.id}: no downloadable CC0/BY/BY-SA model for "${t.query}"`); continue; }
        lock[t.id] = c; console.log(`✓ ${t.id}: "${c.name}" by ${c.author} (${c.license}, ${c.likes} likes, ${(c.glbBytes / 1048576).toFixed(1)} MB)`);
      }
    } catch (e) { console.log(`✗ ${t.id}: ${e.message}`); }
    await new Promise((r) => setTimeout(r, 400)); // be polite to the APIs
  }
  writeFileSync(LOCK, JSON.stringify(lock, null, 1));
  console.log(`lock: ${Object.keys(lock).length}/${topics.length} topics → ${LOCK}`);
}

async function fetchAll() {
  const topics = readJson(TOPICS, []);
  const lock = readJson(LOCK, {});
  mkdirSync(LIB, { recursive: true });
  const catalogPath = join(ASSETS, "catalog.json");
  const catalog = readJson(catalogPath, []).filter((a) => !a.library);
  const added = [];
  let skipped = 0;
  for (const t of topics) {
    const c = lock[t.id];
    if (!c) continue;
    const isImage = c.source === "servier";
    const file = `lib/${t.id}.${isImage ? "png" : "glb"}`;
    const out = join(ASSETS, file);
    try {
      if (existsSync(out) && !isImage && statSync(out).size > MAX_BYTES) rmSync(out);
      if (!existsSync(out)) {
        if (isImage) {
          const r = await fetch(c.image, { headers: UA, signal: AbortSignal.timeout(60000) });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          writeFileSync(out, Buffer.from(await r.arrayBuffer()));
        } else {
          const raw = out + ".src.glb";
          if (c.source === "sketchfab") await sketchfabDownload(c.uid, raw);
          else if (c.source === "nih3d") { const r = await fetch(c.glb, { headers: UA, signal: AbortSignal.timeout(300000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); writeFileSync(raw, Buffer.from(await r.arrayBuffer())); }
          const used = shrinkToLimit(raw, out);
          rmSync(raw, { force: true });
          console.log(`  optimised ${t.id} (textures ${used.textureSize}px${used.simplify ? ", simplified" : ""})`);
        }
      }
      const parts = isImage ? [] : (t.parts?.length ? t.parts : await partNames(out));
      added.push({
        id: t.id, name: t.name, description: t.description, tags: t.tags ?? [], format: isImage ? "image" : "glb", file,
        bytes: statSync(out).size, parts, library: true,
        license: c.license, source: `${c.source === "sketchfab" ? "Sketchfab" : c.source === "servier" ? "Servier Medical Art" : "NIH 3D"}: ${c.url}`,
        attribution: `"${c.name ?? t.name}" by ${c.author ?? "NIH 3D contributors (3d.nih.gov)"} (${c.url}), ${c.license}${isImage ? "" : " — optimised (meshopt, WebP textures)"}`,
      });
      console.log(`✓ ${t.id} ${(statSync(out).size / 1024).toFixed(0)} KB${parts.length ? ` · ${parts.length} named parts` : ""}`);
    } catch (e) {
      skipped++;
      rmSync(out + ".src.glb", { force: true });
      if (!isImage) rmSync(out, { force: true }); // never keep a half-optimised / oversized file
      console.log(`✗ ${t.id}: ${e.message} (lab will use its procedural fallback)`);
    }
  }
  writeFileSync(catalogPath, JSON.stringify([...catalog, ...added], null, 1));
  const credits = ["# Visual library credits", "", "Generated by `node scripts/library.mjs fetch`. Geometry/illustrations only; all simulations are generated per prompt.", "",
    ...added.map((a) => `- **${a.name}** (\`${a.id}\`): ${a.attribution}`)];
  writeFileSync(join(root, "LIBRARY_CREDITS.md"), credits.join("\n") + "\n");
  console.log(`library: ${added.length} installed, ${skipped} skipped · catalog now ${catalog.length + added.length} assets`);
}

async function search(q) {
  console.log("Sketchfab (downloadable, CC0/BY/BY-SA):");
  for (const c of (await sketchfabSearch(q)).slice(0, 8)) console.log(`  ${c.uid}  ${c.name} — ${c.author} · ${c.license} · ${c.likes} likes · ${c.faces} faces · ${(c.glbBytes / 1048576).toFixed(1)} MB`);
  console.log("Servier Medical Art (CC BY 4.0):");
  for (const c of await servierSearch(q, 4)) console.log(`  ${c.slug}  ${c.name}`);
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "pick") await pick(rest[0]);
else if (cmd === "fetch") await fetchAll();
else if (cmd === "search") await search(rest.join(" "));
else console.log("usage: node scripts/library.mjs pick | fetch | search <query>");
