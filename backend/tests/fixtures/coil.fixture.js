// TEST FIXTURE — lab.coil: wound wire turns on a bobbin, a bar magnet sliding through, current glow.
module.exports.meta = {
  title: "TEST FIXTURE: induction coil",
  parameters: [{ id: "turns", label: "Turns", unit: "", min: 5, max: 200, step: 1, default: 24, kind: "integer" }, { id: "speed", label: "Magnet speed", unit: "m/s", min: 0, max: 3, step: 0.1, default: 1.2 }],
  measurements: [{ id: "emf", label: "EMF (relative)", unit: "V" }],
};
module.exports.code = `
const { scene } = lab.scene3d({ camera: [2.6, 1.6, 4.2], target: [0, 0, 0], floor: -1.2 });
const c = lab.coil({ radius: 0.55, length: 1.8, turns: lab.p('turns'), axis: 'x' });
scene.add(c); lab.register('coil', c, { name: 'Coil', role: 'apparatus' });
const magnet = new lab.THREE.Group();
const half = (col, x) => { const m = lab.roundedBox(0.6, 0.32, 0.32, { material: lab.mat('plastic', { color: col }) }); m.position.x = x; magnet.add(m); };
half('#d33c3c', 0.3); half('#2f6fd6', -0.3);
scene.add(magnet); lab.label(magnet, 'N | S', { offset: [0, 0.4, 0] });
let t = 0, lastTurns = lab.p('turns');
lab.loop((dt) => {
  t += dt * lab.p('speed');
  const x = Math.sin(t) * 2.2, v = Math.cos(t) * lab.p('speed') * 2.2;
  magnet.position.x = x;
  if (lab.p('turns') !== lastTurns) { lastTurns = lab.p('turns'); c.rebuild({ turns: lastTurns }); }
  const emf = -lab.p('turns') * v * Math.exp(-x * x) * 0.01;
  c.setCurrent(emf, 2);
  lab.measure('emf', emf);
});
`;
