// Fetches the curated, open-licensed asset shortlist into public/assets and writes catalog.json.
// Geometry only (no simulation logic). Re-run safely: existing files are kept.
// Sources/licenses verified 2026-12-18 — see THIRD_PARTY_NOTICES.md.
import { mkdirSync, existsSync, writeFileSync, readFileSync, statSync, renameSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const NASA = "https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master";
const BP3D = "https://raw.githubusercontent.com/Kevin-Mattheus-Moerman/BodyParts3D/main/assets/BodyParts3D_data/stl";
const RCSB = "https://files.rcsb.org/download";
const NASA_LIC = { license: "NASA media: free, without copyright (no endorsement implied)", source: "NASA 3D Resources (github.com/nasa/NASA-3D-Resources)", attribution: "Credit: NASA" };
const BP_LIC = { license: "CC BY-SA 2.1 JP", source: "BodyParts3D v3.0 (DBCLS) via github.com/Kevin-Mattheus-Moerman/BodyParts3D", attribution: "BodyParts3D, © The Database Center for Life Science, CC BY-SA 2.1 JP" };
const PDB_LIC = { license: "CC0 1.0", source: "RCSB Protein Data Bank (rcsb.org)", attribution: "RCSB PDB (CC0)" };

const ASSETS = [
  { id: "iss", name: "International Space Station", description: "International Space Station (modules, solar arrays, truss)", tags: ["orbit", "space"], format: "glb", url: `${NASA}/3D%20Models/International%20Space%20Station%20(ISS)%20(B)/International%20Space%20Station%20(ISS)%20(B).glb`, ...NASA_LIC },
  { id: "hubble", name: "Hubble Space Telescope", description: "Hubble Space Telescope (optical tube, solar panels)", tags: ["telescope", "optics"], format: "glb", url: `${NASA}/3D%20Models/Hubble%20Space%20Telescope%20(A)/Hubble%20Space%20Telescope%20(A).glb`, ...NASA_LIC },
  { id: "jwst", name: "James Webb Space Telescope", description: "James Webb Space Telescope (segmented mirror, sunshield)", tags: ["telescope", "infrared"], format: "glb", url: `${NASA}/3D%20Models/James%20Webb%20Space%20Telescope%20(B)/James%20Webb%20Space%20Telescope%20(B).glb`, ...NASA_LIC },
  { id: "saturnV", name: "Saturn V rocket", description: "Saturn V multi-stage launch vehicle", tags: ["rocket", "launch"], format: "glb", url: `${NASA}/3D%20Models/Saturn%20V/Saturn%20V.glb`, ...NASA_LIC },
  { id: "apolloLM", name: "Apollo Lunar Module", description: "Apollo Lunar Module (descent/ascent stages, legs)", tags: ["moon", "lander"], format: "glb", url: `${NASA}/3D%20Models/Apollo%20Lunar%20Module/Apollo%20Lunar%20Module.glb`, ...NASA_LIC },
  { id: "voyager", name: "Voyager probe", description: "Voyager deep-space probe (high-gain antenna, RTG boom)", tags: ["probe", "deep space"], format: "glb", url: `${NASA}/3D%20Models/Voyager%20Probe%20(A)/Voyager%20Probe%20(A).glb`, ...NASA_LIC },
  { id: "cubesat", name: "CubeSat 1U", description: "1U CubeSat small satellite (10 cm cube)", tags: ["satellite"], format: "glb", url: `${NASA}/3D%20Models/CubeSat%20-%201%20RU%20Generic/CubeSat%20-%201%20RU%20Generic.glb`, ...NASA_LIC },
  { id: "astronaut", name: "Astronaut", description: "astronaut in EVA spacesuit (human scale reference)", tags: ["human", "space"], format: "glb", url: `${NASA}/3D%20Models/Astronaut/Astronaut.glb`, ...NASA_LIC },
  { id: "marsRover", name: "Mars rover Opportunity", description: "Mars Exploration Rover Opportunity (wheels, mast, panels)", tags: ["rover", "mars"], format: "glb", url: `${NASA}/3D%20Models/Mars%20Exploration%20Rover%20-%20Opportunity%20(MER-B)/Mars%20Exploration%20Rover%20-%20Opportunity%20(MER-B).glb`, ...NASA_LIC },
  { id: "earth", name: "Earth", description: "Earth sphere with real NASA surface texture", tags: ["planet"], format: "texture", url: `${NASA}/Images%20and%20Textures/Earth%20(A)/Earth%20(A).jpg`, ...NASA_LIC },
  { id: "mars", name: "Mars", description: "Mars sphere with real NASA surface texture", tags: ["planet"], format: "texture", url: `${NASA}/Images%20and%20Textures/Mars/Mars.jpg`, ...NASA_LIC },
  { id: "jupiter", name: "Jupiter", description: "Jupiter sphere with real NASA cloud-band texture", tags: ["planet"], format: "texture", url: `${NASA}/Images%20and%20Textures/Jupiter/Jupiter.jpg`, ...NASA_LIC },
  { id: "saturnPlanet", name: "Saturn (textured)", description: "Saturn sphere with real NASA texture (add rings procedurally)", tags: ["planet"], format: "texture", url: `${NASA}/Images%20and%20Textures/Saturn/Saturn.jpg`, ...NASA_LIC },
  { id: "kidney", name: "Human kidney", description: "human right kidney, anatomical mesh", tags: ["anatomy", "organ"], format: "stl", url: `${BP3D}/FMA7204.stl`, ...BP_LIC },
  { id: "liver", name: "Human liver", description: "human liver, anatomical mesh", tags: ["anatomy", "organ"], format: "stl", url: `${BP3D}/FMA7197.stl`, ...BP_LIC },
  { id: "stomach", name: "Human stomach", description: "human stomach, anatomical mesh", tags: ["anatomy", "organ"], format: "stl", url: `${BP3D}/FMA7148.stl`, ...BP_LIC },
  { id: "femur", name: "Human femur", description: "human right femur (thigh bone), anatomical mesh", tags: ["anatomy", "bone"], format: "stl", url: `${BP3D}/FMA24474.stl`, ...BP_LIC },
  { id: "dna", name: "B-DNA (1BNA)", description: "B-DNA double helix dodecamer, real atomic structure (566 atoms)", tags: ["molecule", "genetics"], format: "pdb", url: `${RCSB}/1BNA.pdb`, ...PDB_LIC },
  { id: "hemoglobin", name: "Hemoglobin (4HHB)", description: "human deoxyhemoglobin with 4 heme groups (4,779 atoms)", tags: ["protein", "oxygen"], format: "pdb", url: `${RCSB}/4HHB.pdb`, ...PDB_LIC },
  { id: "gfp", name: "GFP (1EMA)", description: "green fluorescent protein beta-barrel (1,866 atoms)", tags: ["protein"], format: "pdb", url: `${RCSB}/1EMA.pdb`, ...PDB_LIC },
  { id: "insulin", name: "Insulin (4INS)", description: "insulin hexamer subunit structure (1,182 atoms)", tags: ["protein", "hormone"], format: "pdb", url: `${RCSB}/4INS.pdb`, ...PDB_LIC },
  { id: "ubiquitin", name: "Ubiquitin (1UBQ)", description: "ubiquitin, classic small folded protein (660 atoms)", tags: ["protein", "folding"], format: "pdb", url: `${RCSB}/1UBQ.pdb`, ...PDB_LIC },
  { id: "myoglobin", name: "Myoglobin (1MBN)", description: "myoglobin, first protein structure solved (1,260 atoms)", tags: ["protein", "oxygen"], format: "pdb", url: `${RCSB}/1MBN.pdb`, ...PDB_LIC },
  { id: "mpro", name: "SARS-CoV-2 Mpro (6LU7)", description: "SARS-CoV-2 main protease with bound inhibitor (2,500 atoms)", tags: ["protein", "drug"], format: "pdb", url: `${RCSB}/6LU7.pdb`, ...PDB_LIC },
];

// Built locally from BodyParts3D 4.0 by scripts/bp3d-extract.mjs (not fetched). Named parts allow highlighting.
const BP4 = { license: "CC BY 4.0", source: "BodyParts3D 4.0 partof (dbarchive.biosciencedbc.jp) via scripts/bp3d-extract.mjs", attribution: "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International" };
const LOCAL = [
  { id: "heart3d", name: "Human heart (solid)", description: "SOLID anatomical heart with named chambers, valves and great vessels — use when the heart's SHAPE/PARTS are the lesson (anatomy, labelling, valves). For blood flow / cardiac cycle prefer specimen:heartSchematic", tags: ["anatomy", "organ", "heart"], format: "glb", file: "heart3d.glb", parts: ["left ventricle", "right ventricle", "left atrium", "right atrium", "mitral valve", "tricuspid valve", "aortic valve", "pulmonary valve", "arch of aorta", "ascending aorta", "pulmonary trunk", "superior vena cava", "coronary arteries", "cardiac veins", "papillary muscles"], ...BP4 },
  { id: "brain3d", name: "Human brain (solid)", description: "SOLID brain with named lobes (frontal/parietal/temporal/occipital/limbic L+R), cerebellum, brainstem, ventricles — use for brain anatomy/functional areas. For neural signals prefer specimen:brainSchematic", tags: ["anatomy", "organ", "brain"], format: "glb", file: "brain3d.glb", parts: ["frontal lobe", "parietal lobe", "temporal lobe", "occipital lobe", "limbic lobe", "insula", "cerebellum", "pons", "medulla oblongata", "midbrain", "hypothalamus", "ventricular system"], ...BP4 },
  { id: "lungs3d", name: "Human lungs (solid)", description: "lungs: translucent surfaces with lobes, bronchial/vascular trees, pulmonary arteries & veins — use for respiratory anatomy. For airflow / gas exchange prefer specimen:lungsSchematic", tags: ["anatomy", "organ", "lungs"], format: "glb", file: "lungs3d.glb", parts: ["upper lobe of left lung", "lower lobe of left lung", "upper lobe of right lung", "middle lobe of right lung", "lower lobe of right lung", "pulmonary artery", "pulmonary vein", "lung surface"], ...BP4 },
  { id: "skull", name: "Human skull", description: "SOLID human skull with named bones (frontal, parietal, temporal, occipital, sphenoid, maxilla, mandible, zygomatic…) — bones, jaw lever mechanics, anatomy", tags: ["anatomy", "bone", "skull"], format: "glb", file: "skull.glb", parts: ["frontal bone", "parietal bone", "temporal bone", "occipital bone", "sphenoid bone", "ethmoid bone", "maxilla", "mandible", "zygomatic bone", "nasal bone"], ...BP4 },
  { id: "eye3d", name: "Human eye (solid)", description: "SOLID human eyeball with cornea, iris, lens, sclera, choroid, vitreous body — optics of the eye, lens accommodation, ray tracing through the cornea/lens", tags: ["anatomy", "organ", "eye", "optics"], format: "glb", file: "eye3d.glb", parts: ["cornea", "iris", "lens", "sclera", "choroid", "vitreous body", "suspensory ligament of lens"], ...BP4 },
];

const root = process.cwd();
const dir = join(root, "public", "assets");
mkdirSync(dir, { recursive: true });
const catalog = [];
for (const a of ASSETS) {
  const ext = a.format === "texture" ? "jpg" : a.format;
  const file = `${a.id}.${ext}`;
  const out = join(dir, file);
  if (!existsSync(out)) {
    try {
      const r = await fetch(a.url, { signal: AbortSignal.timeout(60000) });
      if (!r.ok) { console.log(`✗ ${a.id}: HTTP ${r.status}`); continue; }
      writeFileSync(out, Buffer.from(await r.arrayBuffer()));
      // The sandbox is offline, so Draco (needs a fetched decoder) is re-encoded to meshopt,
      // whose decoder three.js embeds inline.
      if (a.format === "glb") {
        const tmp = out + ".src.glb";
        renameSync(out, tmp);
        execFileSync(process.execPath, [join(root, "node_modules", "@gltf-transform", "cli", "bin", "cli.js"), "meshopt", tmp, out, "--level", "medium"], { stdio: "ignore" });
        rmSync(tmp);
      }
    } catch (e) { console.log(`✗ ${a.id}: ${e.message}`); continue; }
  }
  const bytes = statSync(out).size;
  const { url, ...rest } = a;
  catalog.push({ ...rest, file, bytes, url });
  console.log(`✓ ${a.id} ${(bytes / 1024).toFixed(0)} KB`);
}
for (const a of LOCAL) {
  const out = join(dir, a.file);
  if (!existsSync(out)) { console.log(`✗ ${a.id}: missing ${a.file} (run scripts/bp3d-extract.mjs)`); continue; }
  catalog.push({ ...a, bytes: statSync(out).size });
  console.log(`✓ ${a.id} (local) ${(statSync(out).size / 1024).toFixed(0)} KB`);
}
// keep the visual-library entries written by scripts/library.mjs
const prev = existsSync(join(dir, "catalog.json")) ? JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8")) : [];
catalog.push(...prev.filter((a) => a.library && !catalog.some((c) => c.id === a.id)));
writeFileSync(join(dir, "catalog.json"), JSON.stringify(catalog, null, 1));
console.log(`catalog: ${catalog.length} assets, ${(catalog.reduce((s, a) => s + a.bytes, 0) / 1048576).toFixed(1)} MB`);
