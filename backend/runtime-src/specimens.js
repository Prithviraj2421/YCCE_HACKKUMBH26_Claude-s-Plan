// Particle point-cloud specimens from Particle Specimen Atlas (MIT, (c) 2026 Vikram Lingam),
// runtime-src/atlas/*.ts copied verbatim from github.com/vikramlingam/particle-specimen-atlas@01e6d27.
// Geometry only: the generated module supplies all science, motion and annotation.
// Decorative specimens (rose, cloud, bust, tornado, whale, T-rex, bird wing) are not exposed.
import * as A from "./atlas/proceduralGeometries.ts";

export const SPECIMENS = {
  saturn: [A.generateSaturn, "Saturn with ring system (planet + rings)"],
  spiralGalaxy: [A.generateSpiralGalaxy, "spiral galaxy with arms and bulge"],
  blackHole: [A.generateBlackHole, "black hole with accretion disk"],
  earthMagnetosphere: [A.generateEarthMagnetosphere, "Earth with magnetosphere field structure"],
  earthCutaway: [A.generateEarthCutaway, "Earth interior layers cutaway (crust, mantle, outer/inner core)"],
  bohrAtom: [A.generateBohrAtom, "Bohr atom: nucleus and electron shells"],
  tokamak: [A.generateTokamakFusion, "tokamak fusion reactor torus with plasma"],
  particleCollider: [A.generateParticleCollider, "particle collider ring / detector"],
  dnaHelix: [A.generateDNAHelix, "DNA double helix with base pairs"],
  coronavirus: [A.generateCoronavirus, "coronavirus virion with spike proteins"],
  bacteriophage: [A.generateBacteriophage, "bacteriophage virus (head, tail, fibres)"],
  mitochondrion: [A.generateMitochondrion, "mitochondrion with cristae"],
  chloroplast: [A.generatePlantChloroplast, "plant chloroplast with thylakoid stacks"],
  neuronSynapse: [A.generateNeuronSynapse, "neuron synapse (axon terminal, vesicles, cleft)"],
  turbofan: [A.generateTurbofanEngine, "turbofan jet engine cutaway"],
  enginePiston: [A.generateEnginePiston, "engine piston, connecting rod and crank"],
  rocket: [A.generateRocket, "multi-stage rocket"],
  jwst: [A.generateJWST, "James Webb Space Telescope (mirror segments, sunshield)"],
  microprocessor: [A.generateMicroprocessor, "microprocessor die and package"],
  humanEye: [A.generateHumanEye, "human eye (schematic): cornea, lens, retina"],
  humanEar: [A.generateHumanEar, "human ear (schematic): pinna, ossicles, cochlea"],
  humanKidney: [A.generateHumanKidney, "human kidney (schematic)"],
  humanTooth: [A.generateHumanTooth, "human tooth cross-section (schematic)"],
  heartSchematic: [A.generateAnatomicalHeart, "heart with chambers and great vessels (particle cloud — best for explaining blood flow and the cardiac cycle)"],
  brainSchematic: [A.generateHumanBrain, "human brain with hemispheres (particle cloud — best for neural activity / signals)"],
  lungsSchematic: [A.generateHumanLungs, "lungs with bronchial tree (particle cloud — best for airflow / gas exchange)"],
  nautilus: [A.generateNautilusShell, "nautilus shell logarithmic spiral"],
};

const ALIASES = { heart: "heartSchematic", cardiac: "heartSchematic", brain: "brainSchematic", lung: "lungsSchematic", lungs: "lungsSchematic", eye: "humanEye", ear: "humanEar", kidney: "humanKidney", tooth: "humanTooth", galaxy: "spiralGalaxy", milkyway: "spiralGalaxy", atom: "bohrAtom", virus: "coronavirus", covid: "coronavirus", phage: "bacteriophage", dna: "dnaHelix", helix: "dnaHelix", engine: "turbofan", jet: "turbofan", piston: "enginePiston", neuron: "neuronSynapse", synapse: "neuronSynapse", fusion: "tokamak", plasma: "tokamak", chip: "microprocessor", cpu: "microprocessor", saturn: "saturn", blackhole: "blackHole", earth: "earthCutaway", magnetosphere: "earthMagnetosphere", mitochondria: "mitochondrion", chloroplast: "chloroplast", rocket: "rocket", telescope: "jwst" };
/** Best specimen for a free-text name (exact key, alias, or substring), or null. */
export function matchSpecimen(name) {
  const n = String(name).replace(/^specimen:/, "").toLowerCase().replace(/[^a-z]/g, "");
  if (!n) return null;
  const keys = Object.keys(SPECIMENS);
  const exact = keys.find((k) => k.toLowerCase() === n);
  if (exact) return exact;
  for (const [a, k] of Object.entries(ALIASES)) if (n.includes(a)) return k;
  return keys.find((k) => n.includes(k.toLowerCase()) || k.toLowerCase().includes(n)) ?? null;
}

export function specimenCatalogText() {
  return Object.entries(SPECIMENS).map(([k, [, d]]) => `specimen:${k} — ${d}`).join("\n");
}
