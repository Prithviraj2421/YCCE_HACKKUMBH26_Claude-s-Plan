// TEST FIXTURE — visual library check: NIH 3D models, a Servier illustration, and the procedural
// fallback used when a library asset is missing (the last tile must show a torus, not a placeholder).
module.exports.meta = {
  title: "TEST FIXTURE: visual library",
  parameters: [{ id: "spin", label: "Spin", unit: "rad/s", min: 0, max: 1, step: 0.01, default: 0.3 }],
  measurements: [{ id: "parts", label: "Named parts (heart atlas)", unit: "" }, { id: "fallbacks", label: "Fallbacks used", unit: "" }],
};
module.exports.code = `
const { scene } = lab.scene3d({ camera: [0, 1.2, 12], target: [0, 0.3, 0], floor: -2.6 });
const ids = ['heartModel', 'heartAtlas', 'virusModel', 'neuronModel', 'heartDiagram', 'notInLibrary'];
const fallback = () => { const g = new lab.THREE.Group(); g.add(new lab.THREE.Mesh(new lab.THREE.TorusKnotGeometry(0.8, 0.25, 128, 16), lab.mat('tissue'))); return g; };
const objs = await Promise.all(ids.map((id) => lab.asset(id, { size: 2.4, fallback })));
objs.forEach((o, i) => {
  o.position.set((i % 3 - 1) * 3.4, i < 3 ? 1.7 : -1.3, 0);
  scene.add(o);
  lab.register(ids[i], o, { name: ids[i], role: 'asset' });
  lab.label(o, ids[i] + (o.userData.fallbackFor ? ' (fallback)' : ''), { offset: [0, 1.5, 0] });
});
lab.loop((dt) => {
  objs.forEach((o, i) => { if (i !== 4) o.rotation.y += lab.p('spin') * dt; });
  lab.measure('parts', objs[1].userData.parts?.length ?? 0);
  lab.measure('fallbacks', objs.filter((o) => o.userData.fallbackFor).length);
});
`;
