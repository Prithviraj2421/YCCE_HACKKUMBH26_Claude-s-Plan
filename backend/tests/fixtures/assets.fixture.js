// TEST FIXTURE — loads one asset of each format through the sandbox asset bridge.
module.exports.meta = {
  title: "TEST FIXTURE: asset pipeline",
  parameters: [{ id: "spin", label: "Spin", unit: "rad/s", min: 0, max: 2, step: 0.01, default: 0.3 }],
  measurements: [{ id: "atoms", label: "DNA atoms", unit: "" }],
};
module.exports.code = `
const { scene } = lab.scene3d({ camera: [0, 2.5, 9], target: [0, 0.3, 0], floor: -1.8 });
const [iss, kidney, earth, dna] = await Promise.all([
  lab.asset('iss', { size: 3 }),
  lab.asset('kidney', { size: 1.6 }),
  lab.asset('earth', { size: 1.8 }),
  lab.asset('dna', { size: 2.4, atomScale: 0.45 }),
]);
iss.position.set(-2.8, 1.2, 0); kidney.position.set(-0.6, -0.6, 1.2); earth.position.set(1.4, 1.4, -0.5); dna.position.set(3.0, -0.3, 0.8);
scene.add(iss, kidney, earth, dna);
lab.register('iss', iss, { name: 'ISS', role: 'GLB (meshopt)', props: () => ({ parts: iss.userData.parts.length }) });
lab.register('kidney', kidney, { name: 'Kidney', role: 'STL (BodyParts3D)' });
lab.register('dna', dna, { name: 'B-DNA', role: 'PDB 1BNA' });
lab.label(kidney, 'Kidney (BodyParts3D)', { offset: [0, 0.9, 0] });
lab.label(dna, 'B-DNA 1BNA', { offset: [0, 1.4, 0] });
lab.loop((dt) => {
  const w = lab.p('spin');
  earth.rotation.y += w * dt; iss.rotation.y += w * 0.5 * dt; dna.rotation.y += w * dt; kidney.rotation.y -= w * 0.6 * dt;
  lab.measure('atoms', dna.children[0]?.userData?.atoms ?? dna.userData.atoms ?? 0);
});
`;
