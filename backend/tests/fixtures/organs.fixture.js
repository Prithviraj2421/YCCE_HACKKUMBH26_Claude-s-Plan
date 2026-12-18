// TEST FIXTURE — loads the BodyParts3D organ meshes + the particle heart for visual comparison.
module.exports.meta = {
  title: "TEST FIXTURE: organ assets",
  parameters: [{ id: "spin", label: "Spin", unit: "rad/s", min: 0, max: 1, step: 0.01, default: 0.25 }],
  measurements: [{ id: "parts", label: "Named heart parts", unit: "" }],
};
module.exports.code = `
const { scene } = lab.scene3d({ camera: [0, 1.5, 11], target: [0, 0.4, 0], floor: -2.2 });
const ids = ['heart3d', 'brain3d', 'lungs3d', 'skull', 'eye3d', 'specimen:heartSchematic'];
const objs = await Promise.all(ids.map((id) => lab.asset(id, { size: 2.2, count: 30000 })));
objs.forEach((o, i) => {
  o.position.set((i % 3 - 1) * 3.2, i < 3 ? 1.6 : -1.2, 0);
  scene.add(o);
  lab.register(ids[i], o, { name: ids[i], role: 'asset', props: () => ({ parts: o.userData.parts?.length ?? 0 }) });
  lab.label(o, ids[i], { offset: [0, 1.4, 0] });
});
lab.loop((dt) => {
  objs.forEach((o) => (o.rotation.y += lab.p('spin') * dt));
  lab.measure('parts', objs[0].userData.parts.length);
});
`;
