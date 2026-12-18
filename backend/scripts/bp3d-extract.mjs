// Build small, meshopt-compressed GLB anatomy models from BodyParts3D 4.0 ("partof" tree).
//
// Source: https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/
//   partof_BP3D_4.0_obj_99.zip, partof_element_parts.txt, partof_inclusion_relation_list.txt
// License: BodyParts3D, © The Database Center for Life Science licensed under
//          CC Attribution 4.0 International
//
// Usage:
//   node scripts/bp3d-extract.mjs ids  <listsDir>                 -> prints every FJ element id needed
//   node scripts/bp3d-extract.mjs build <listsDir> <objDir> <outDir> [model...]
//
// <listsDir> holds the partof_*.txt files, <objDir> the extracted FJxxxx.obj files
// (extract only the ids printed by the "ids" command to keep disk use small), e.g. PowerShell:
//   node scripts/bp3d-extract.mjs ids $lists > ids.txt
//   Add-Type -A System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead($zip); $ids=@{}; gc ids.txt | % { $ids[$_]=1 }
//   $z.Entries | ? { $_.Name -like '*.obj' -and $ids[[IO.Path]::GetFileNameWithoutExtension($_.Name)] } |
//     % { [IO.Compression.ZipFileExtensions]::ExtractToFile($_, "$objDir\$($_.Name)", $true) }
// Example: node scripts/bp3d-extract.mjs build $lists $objDir public/assets
// Output: meshopt (EXT_meshopt_compression + KHR_mesh_quantization), no Draco. One named node+mesh per part,
// node extras.fma = FMA concept id. Units metres, Y-up, +Z = anterior, centred on the bbox.
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplifyPrimitive, dedup, prune, meshopt } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';

// grouping: 'bfs' = cut the partof tree breadth-first at <= MAX_GROUPS groups;
//           'leaf' = most specific concept per element, renamed/merged by `rules` ([regex, group name]).
// extra: additional whole concepts (as their own named part). exclude: regex on concept names to drop.
// clipX: keep only triangles whose vertices all have BP3D x < 0 (right side) - some BP3D eye
//        elements contain both eyes in one file.
const MODELS = {
  heart3d: {
    roots: ['FMA7088'], name: 'heart', tris: 80000, hue: [0.78, 0.22, 0.22], grouping: 'leaf',
    extra: ['FMA3736', 'FMA3768', 'FMA8612', 'FMA4720'],
    rules: [
      [/coronary artery|conus artery/, 'coronary arteries'],
      [/cardiac vein|coronary sinus|marginal vein/, 'cardiac veins'],
      [/mitral valve/, 'mitral valve'], [/tricuspid valve/, 'tricuspid valve'],
      [/aortic valve/, 'aortic valve'], [/pulmonary valve/, 'pulmonary valve'],
      [/papillary muscle/, 'papillary muscles'],
      [/^cavity of (.*)$/, '$1'],
    ],
  },
  brain3d: {
    roots: ['FMA50801'], name: 'brain', tris: 100000, hue: [0.86, 0.66, 0.66], grouping: 'leaf',
    rules: [
      [/^(left|right) (superior frontal|middle frontal|inferior frontal|precentral) gyrus$/, '$1 frontal lobe'],
      [/^(left|right) (postcentral gyrus|superior parietal lobule|supramarginal gyrus|angular gyrus)$/, '$1 parietal lobe'],
      [/^(left|right) (inferior temporal|middle temporal|fusiform) gyrus$/, '$1 temporal lobe'],
      [/^(left|right) (cingulate gyrus|parahippocampal gyrus|hippocampus)$/, '$1 limbic lobe'],
      [/^(left|right) internal capsule$/, '$1 subcortex'],
      [/^subcortex of (left|right) cerebral hemisphere$/, '$1 subcortex'],
      [/ventricle|cerebral aqueduct/, 'ventricular system'],
      [/colliculus|^midbrain$/, 'midbrain'],
      [/hypothalam/, 'hypothalamus'],
      [/habenula|pineal body/, 'epithalamus'],
    ],
  },
  lungs3d: { roots: ['FMA7309', 'FMA7310'], name: 'lungs', tris: 80000, hue: [0.86, 0.52, 0.55], grouping: 'bfs', maxDepth: 1,
    rules: [[/^middle lobe of lung$/, 'middle lobe of right lung'], [/^intrapulmonary part of /, '']],
    // FJ2041/FJ2044 (right anterior segmental artery) sit ~10 cm below the lung in BP3D 4.0 - misplaced, dropped.
    skip: ['FJ2041', 'FJ2044'],
    // BP3D partof lungs are airway + vessel trees only; add a translucent derived pleural surface per lung.
    envelope: [
      { name: 'right lung surface', root: 'FMA7309', voxel: 0.003, sigma: 4.5, iso: 4, smooth: 20, alpha: 0.35 },
      { name: 'left lung surface', root: 'FMA7310', voxel: 0.003, sigma: 4.5, iso: 4, smooth: 20, alpha: 0.35 },
    ],
    envColor: [0.93, 0.68, 0.70],
  },
  skull: {
    roots: ['FMA46565'], name: 'skull', tris: 80000, hue: [0.90, 0.87, 0.78], grouping: 'leaf', exclude: /orbital content|hyoid/,
    rules: [[/^occipital part of head$/, 'occipital bone']],
  },
  eye3d: {
    roots: ['FMA12514'], name: 'eyeball', tris: 30000, hue: [0.92, 0.92, 0.90], grouping: 'leaf', clipX: true,
    rules: [[/^right (.*)$/, '$1'], [/^suspensory ligament of right lens$/, 'suspensory ligament of lens']],
  },
};
const MAX_GROUPS = 28;

function readTsv(file) {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split('\t'));
}

function loadTree(dir) {
  const elems = new Map(); // concept -> Set(FJ)
  const names = new Map();
  for (const [id, name, fj] of readTsv(path.join(dir, 'partof_element_parts.txt'))) {
    if (!elems.has(id)) elems.set(id, new Set());
    elems.get(id).add(fj);
    names.set(id, name);
  }
  const children = new Map();
  for (const [pid, pname, cid, cname] of readTsv(path.join(dir, 'partof_inclusion_relation_list.txt'))) {
    if (!children.has(pid)) children.set(pid, []);
    children.get(pid).push(cid);
    names.set(pid, pname);
    names.set(cid, cname);
  }
  return { elems, names, children };
}

function modelElements(tree, cfg) {
  const all = new Set();
  for (const r of cfg.roots) for (const e of tree.elems.get(r) || []) all.add(e);
  if (cfg.exclude) {
    for (const [c, s] of tree.elems) if (cfg.exclude.test(tree.names.get(c) || '')) for (const e of s) all.delete(e);
  }
  return all;
}

// Returns Map(groupName -> { concept, fjs[] }).
function groupModel(tree, cfg) {
  const all = modelElements(tree, cfg);
  const out = new Map();
  const add = (name, concept, fj) => {
    if (!out.has(name)) out.set(name, { concept, fjs: [] });
    out.get(name).fjs.push(fj);
  };
  if (cfg.grouping === 'leaf') {
    for (const e of all) {
      let best = null;
      for (const [c, s] of tree.elems) if (s.has(e) && (!best || s.size < tree.elems.get(best).size)) best = c;
      let name = clean(tree.names.get(best));
      for (const [re, rep] of cfg.rules || []) {
        const m = name.match(re);
        if (m) { name = rep.replace(/\$(\d)/g, (_, i) => m[i] || ''); break; }
      }
      add(name, best, e);
    }
  } else {
    const rename = (n) => (cfg.rules || []).reduce((s, [re, rep]) => s.replace(re, rep), n);
    for (const [concept, fjs] of groupBfs(tree, cfg.roots, all, cfg.maxDepth ?? Infinity)) for (const e of fjs) add(rename(clean(tree.names.get(concept) || concept)), concept, e);
  }
  for (const c of cfg.extra || []) for (const e of tree.elems.get(c) || []) add(clean(tree.names.get(c)), c, e);
  return out;
}

// Breadth-first partition of a structure's elements into <= MAX_GROUPS partof concepts.
function groupBfs(tree, roots, all, maxDepth) {
  const sizeOf = (c) => [...(tree.elems.get(c) || [])].filter((e) => all.has(e)).length;
  const depth = new Map(roots.map((r) => [r, 0]));
  let frontier = [...roots];
  const expanded = new Set();
  const blocked = new Set();
  const assign = (front) => {
    const ordered = [...front].sort((a, b) => {
      const ea = expanded.has(a) ? 1 : 0, eb = expanded.has(b) ? 1 : 0; // residual holders last
      return ea - eb || sizeOf(a) - sizeOf(b);
    });
    const map = new Map();
    for (const e of all) {
      const g = ordered.find((c) => tree.elems.get(c)?.has(e));
      map.set(e, g);
    }
    return map;
  };
  const groupCount = (m) => new Set(m.values()).size;
  for (;;) {
    const cand = frontier
      .filter((c) => !expanded.has(c) && !blocked.has(c) && depth.get(c) < maxDepth && (tree.children.get(c) || []).some((k) => sizeOf(k) > 0))
      .sort((a, b) => depth.get(a) - depth.get(b) || sizeOf(b) - sizeOf(a))[0];
    if (!cand) break;
    const kids = tree.children.get(cand).filter((k) => sizeOf(k) > 0 && !frontier.includes(k));
    for (const k of kids) depth.set(k, depth.get(cand) + 1);
    const next = [...frontier, ...kids];
    expanded.add(cand);
    const m = assign(next);
    if (groupCount(m) > MAX_GROUPS) { expanded.delete(cand); blocked.add(cand); continue; }
    frontier = next;
  }
  const m = assign(frontier);
  const groups = new Map(); // concept -> [FJ]
  for (const [e, g] of m) {
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(e);
  }
  return groups;
}

function parseObj(file) {
  const v = [];
  const tris = [];
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (line.startsWith('v ')) {
      const p = line.trim().split(/\s+/);
      v.push(+p[1], +p[2], +p[3]);
    } else if (line.startsWith('f ')) {
      const idx = line.trim().split(/\s+/).slice(1).map((s) => {
        const i = parseInt(s.split('/')[0], 10);
        return i < 0 ? v.length / 3 + i : i - 1;
      });
      for (let k = 1; k + 1 < idx.length; k++) tris.push(idx[0], idx[k], idx[k + 1]);
    }
  }
  return { v, tris };
}

function computeNormals(prim, doc) {
  const pos = prim.getAttribute('POSITION').getArray();
  const idx = prim.getIndices().getArray();
  const n = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const j of [a, b, c]) { n[j] += nx; n[j + 1] += ny; n[j + 2] += nz; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  const old = prim.getAttribute('NORMAL');
  prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(n).setBuffer(doc.getRoot().listBuffers()[0]));
  if (old && old.listParents().length <= 1) old.dispose();
}

const clean = (s) => s.replace(/\s+/g, ' ').trim();

// Smooth closed envelope around a point cloud: splat points into a voxel grid, Gaussian-blur,
// extract the iso-surface with naive surface nets, then Laplacian-smooth.
// env: { voxel (m), sigma (voxels), iso (absolute, see below), smooth (iterations) }
function envelopeMesh(pts, env) {
  const h = env.voxel ?? 0.003, sigma = env.sigma ?? 3, pad = Math.ceil(sigma * 3) + 2;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pts.length; i++) { const a = i % 3; mn[a] = Math.min(mn[a], pts[i]); mx[a] = Math.max(mx[a], pts[i]); }
  const n = mn.map((m, a) => Math.ceil((mx[a] - m) / h) + 2 * pad + 1);
  const [nx, ny, nz] = n;
  const id = (i, j, k) => i + nx * (j + ny * k);
  let f = new Float32Array(nx * ny * nz);
  for (let i = 0; i < pts.length; i += 3) {
    const gi = Math.round((pts[i] - mn[0]) / h) + pad, gj = Math.round((pts[i + 1] - mn[1]) / h) + pad, gk = Math.round((pts[i + 2] - mn[2]) / h) + pad;
    f[id(gi, gj, gk)] = 1;
  }
  // separable Gaussian blur
  const r = Math.ceil(sigma * 3), w = [];
  for (let t = -r; t <= r; t++) w.push(Math.exp(-(t * t) / (2 * sigma * sigma)));
  const strides = [1, nx, nx * ny];
  for (let a = 0; a < 3; a++) {
    const g = new Float32Array(f.length), s = strides[a];
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = [i, j, k][a];
      let acc = 0;
      for (let t = -r; t <= r; t++) { const q = c + t; if (q < 0 || q >= n[a]) continue; acc += w[t + r] * f[id(i, j, k) + t * s]; }
      g[id(i, j, k)] = acc;
    }
    f = g;
  }
  // occupancy is binary and the kernel peak is 1, so `iso` is absolute: ~ how many nearby
  // occupied voxels (Gaussian-weighted) a point needs to be inside the envelope.
  const iso = env.iso ?? 2;
  // naive surface nets
  const vidx = new Int32Array(f.length).fill(-1);
  const V = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, cnt = 0, mask = 0;
    const cv = [];
    for (let c = 0; c < 8; c++) { const v = f[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] - iso; cv.push(v); if (v > 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    for (let c = 0; c < 8; c++) for (const b of [1, 2, 4]) {
      if (c & b) continue;
      const d = c | b;
      if ((cv[c] > 0) === (cv[d] > 0)) continue;
      const t = cv[c] / (cv[c] - cv[d]);
      const p0 = [c & 1, (c >> 1) & 1, c >> 2], p1 = [d & 1, (d >> 1) & 1, d >> 2];
      sx += p0[0] + t * (p1[0] - p0[0]); sy += p0[1] + t * (p1[1] - p0[1]); sz += p0[2] + t * (p1[2] - p0[2]); cnt++;
    }
    vidx[id(i, j, k)] = V.length / 3;
    V.push(i + sx / cnt, j + sy / cnt, k + sz / cnt);
  }
  const F = [];
  // each quad is wound so its normal agrees with the outward direction `out` (inside -> outside)
  const quad = (a, b, c, d, out) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const u = [0, 1, 2].map((x) => V[c * 3 + x] - V[a * 3 + x]), v = [0, 1, 2].map((x) => V[d * 3 + x] - V[b * 3 + x]);
    const nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (nrm[0] * out[0] + nrm[1] * out[1] + nrm[2] * out[2] >= 0) F.push(a, b, c, a, c, d);
    else F.push(a, c, b, a, d, c);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const inside = f[id(i, j, k)] > iso, s = inside ? 1 : -1;
    if (inside !== (f[id(i + 1, j, k)] > iso)) quad(vidx[id(i, j - 1, k - 1)], vidx[id(i, j, k - 1)], vidx[id(i, j, k)], vidx[id(i, j - 1, k)], [s, 0, 0]);
    if (inside !== (f[id(i, j + 1, k)] > iso)) quad(vidx[id(i - 1, j, k - 1)], vidx[id(i - 1, j, k)], vidx[id(i, j, k)], vidx[id(i, j, k - 1)], [0, s, 0]);
    if (inside !== (f[id(i, j, k + 1)] > iso)) quad(vidx[id(i - 1, j - 1, k)], vidx[id(i, j - 1, k)], vidx[id(i, j, k)], vidx[id(i - 1, j, k)], [0, 0, s]);
  }
  // Laplacian smoothing
  const nb = Array.from({ length: V.length / 3 }, () => new Set());
  for (let t = 0; t < F.length; t += 3) for (let e = 0; e < 3; e++) { nb[F[t + e]].add(F[t + (e + 1) % 3]); nb[F[t + e]].add(F[t + (e + 2) % 3]); }
  let P = Float64Array.from(V);
  for (let it = 0; it < (env.smooth ?? 8); it++) {
    const Q = new Float64Array(P.length);
    nb.forEach((s, v) => {
      if (!s.size) { for (let a = 0; a < 3; a++) Q[v * 3 + a] = P[v * 3 + a]; return; }
      for (const u of s) for (let a = 0; a < 3; a++) Q[v * 3 + a] += P[u * 3 + a] / s.size;
      for (let a = 0; a < 3; a++) Q[v * 3 + a] = 0.5 * P[v * 3 + a] + 0.5 * Q[v * 3 + a];
    });
    P = Q;
  }
  const pos = [];
  for (let v = 0; v < P.length; v += 3) for (let a = 0; a < 3; a++) pos.push(mn[a] + (P[v + a] - pad) * h);
  // orient outward: flip all faces if the signed volume is negative
  let vol = 0;
  for (let t = 0; t < F.length; t += 3) {
    const [a, b, c] = [F[t] * 3, F[t + 1] * 3, F[t + 2] * 3];
    vol += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  if (vol < 0) for (let t = 0; t < F.length; t += 3) { const x = F[t + 1]; F[t + 1] = F[t + 2]; F[t + 2] = x; }
  return { pos, ind: F };
}

async function build(listsDir, objDir, outDir, only) {
  await MeshoptSimplifier.ready;
  await MeshoptEncoder.ready;
  const tree = loadTree(listsDir);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  for (const [file, cfg] of Object.entries(MODELS)) {
    if (only.length && !only.includes(file)) continue;
    const groups = groupModel(tree, cfg);
    // load geometry, convert BP3D (mm, Z-up) -> glTF (m, Y-up): (x, y, z) -> (x, z, -y)
    const parts = [];
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    let srcTris = 0;
    const missing = [];
    const elemPos = new Map();
    for (const [gname, { concept, fjs }] of groups) {
      const pos = [], ind = [];
      for (const fj of fjs) {
        if (cfg.skip?.includes(fj)) continue;
        const f = path.join(objDir, fj + '.obj');
        if (!fs.existsSync(f)) { missing.push(fj); continue; }
        const { v, tris } = parseObj(f);
        const base = pos.length / 3;
        for (let i = 0; i < v.length; i += 3) pos.push(v[i] * 0.001, v[i + 2] * 0.001, -v[i + 1] * 0.001);
        elemPos.set(fj, pos.slice(base * 3));
        for (let t = 0; t < tris.length; t += 3) {
          if (cfg.clipX && (v[tris[t] * 3] >= 0 || v[tris[t + 1] * 3] >= 0 || v[tris[t + 2] * 3] >= 0)) continue;
          ind.push(tris[t] + base, tris[t + 1] + base, tris[t + 2] + base);
        }
      }
      if (cfg.clipX) { // drop unreferenced vertices so the bbox/centre only covers kept geometry
        const remap = new Map(), P = [];
        for (let k = 0; k < ind.length; k++) {
          const o = ind[k];
          if (!remap.has(o)) { remap.set(o, P.length / 3); P.push(pos[o * 3], pos[o * 3 + 1], pos[o * 3 + 2]); }
          ind[k] = remap.get(o);
        }
        pos.length = P.length;
        for (let k = 0; k < P.length; k++) pos[k] = P[k];
      }
      if (!ind.length) continue;
      for (let i = 0; i < pos.length; i++) { const a = i % 3; if (pos[i] < min[a]) min[a] = pos[i]; if (pos[i] > max[a]) max[a] = pos[i]; }
      srcTris += ind.length / 3;
      parts.push({ name: gname, concept, pos, ind });
    }
    // Derived envelopes (e.g. lung surface: BP3D partof lungs contain only bronchial/vascular trees).
    for (const env of cfg.envelope || []) {
      const pts = [];
      for (const fj of tree.elems.get(env.root) || []) for (const x of elemPos.get(fj) || []) pts.push(x);
      const { pos, ind } = envelopeMesh(pts, env);
      parts.push({ name: env.name, concept: env.root, pos, ind, alpha: env.alpha, derived: true });
      srcTris += ind.length / 3;
    }
    const center = min.map((m, i) => (m + max[i]) / 2);
    const doc = new Document();
    const buffer = doc.createBuffer();
    const scene = doc.createScene(cfg.name);
    const root = doc.createNode(cfg.name);
    scene.addChild(root);
    parts.sort((a, b) => a.name.localeCompare(b.name));
    parts.forEach((p, i) => {
      const P = new Float32Array(p.pos.length);
      for (let k = 0; k < P.length; k++) P[k] = p.pos[k] - center[k % 3];
      const I = new Uint32Array(p.ind);
      const shade = 0.85 + 0.3 * ((i * 0.618) % 1) - 0.15;
      const mat = doc.createMaterial(p.name)
        .setBaseColorFactor([...(p.derived ? cfg.envColor || cfg.hue : cfg.hue.map((c) => Math.min(1, c * shade))), p.alpha ?? 1])
        .setRoughnessFactor(0.6).setMetallicFactor(0);
      if (p.alpha != null && p.alpha < 1) mat.setAlphaMode('BLEND');
      const prim = doc.createPrimitive()
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(P).setBuffer(buffer))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(I).setBuffer(buffer))
        .setMaterial(mat);
      const mesh = doc.createMesh(p.name).addPrimitive(prim);
      const extras = p.derived ? { fma: p.concept, derived: 'envelope generated from BP3D airway/vessel trees' } : { fma: p.concept };
      mesh.setExtras(extras);
      root.addChild(doc.createNode(p.name).setMesh(mesh).setExtras(extras));
    });
    root.setExtras({ source: 'BodyParts3D 4.0 (partof)', fma: cfg.roots.join(','), license: 'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International' });
    // Decimate only the dense parts: parts under KEEP tris stay intact, the rest share one ratio
    // so that the total lands near cfg.tris.
    await doc.transform(weld({}));
    const KEEP = 3000;
    const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
    const cnt = (p) => p.getIndices().getCount() / 3;
    const small = prims.filter((p) => cnt(p) <= KEEP).reduce((s, p) => s + cnt(p), 0);
    const large = prims.filter((p) => cnt(p) > KEEP).reduce((s, p) => s + cnt(p), 0);
    const ratio = large ? Math.min(1, Math.max(0.05, (cfg.tris - small) / large)) : 1;
    if (ratio < 1) {
      for (const p of prims) {
        if (cnt(p) <= KEEP) continue;
        const r = Math.max(ratio, KEEP / cnt(p));
        simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: r, error: 0.02, lockBorder: false });
      }
    }
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) computeNormals(prim, doc);
    await doc.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const out = path.join(outDir, file + '.glb');
    await io.write(out, doc);
    let tris = 0;
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) tris += prim.getIndices().getCount() / 3;
    console.log(JSON.stringify({ file: file + '.glb', bytes: fs.statSync(out).size, srcTris, tris, size_m: max.map((m, i) => +(m - min[i]).toFixed(3)), missing: missing.length, parts: doc.getRoot().listMeshes().map((m) => m.getName() + ':' + m.listPrimitives()[0].getIndices().getCount() / 3) }));
  }
}

const [cmd, listsDir, objDir, outDir, ...only] = process.argv.slice(2);
if (cmd === 'ids') {
  const tree = loadTree(listsDir);
  const ids = new Set();
  for (const cfg of Object.values(MODELS)) for (const r of [...cfg.roots, ...(cfg.extra || [])]) for (const e of tree.elems.get(r) || []) ids.add(e);
  console.log([...ids].join('\n'));
} else if (cmd === 'build') {
  await build(listsDir, objDir, outDir, only);
} else {
  console.log('usage: bp3d-extract.mjs ids <listsDir> | build <listsDir> <objDir> <outDir> [model...]');
}
