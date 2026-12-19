// TEST FIXTURE — HoloLab runtime check: one segmented asset (heart atlas, 14 named parts) + a procedural
// assembly, used to exercise grab/separate/explode/clip/x-ray/isolate/undo/restore. Never shown as generated output.
module.exports.meta = {
  title: "TEST FIXTURE: HoloLab",
  parameters: [{ id: "rate", label: "Heart rate", unit: "bpm", min: 40, max: 160, step: 1, default: 72 }],
  measurements: [{ id: "parts", label: "Named parts", unit: "" }],
};
module.exports.code = `
const { scene } = lab.scene3d({ camera: [0, 0.6, 7], target: [0, 0, 0], floor: -2 });
const fallback = () => { const g = new lab.THREE.Group(); const a = new lab.THREE.Mesh(new lab.THREE.SphereGeometry(0.6, 32, 16), lab.mat('tissue')); a.name = 'chamber A'; const b = a.clone(); b.name = 'chamber B'; b.position.x = 1.1; g.add(a, b); return g; };
const heart = await lab.asset('heartAtlas', { size: 3, fallback });
scene.add(heart);
lab.register('heart', heart, { name: 'Heart', role: 'asset' });
lab.loop(() => { lab.measure('parts', heart.userData.parts?.length ?? 0); });
`;
