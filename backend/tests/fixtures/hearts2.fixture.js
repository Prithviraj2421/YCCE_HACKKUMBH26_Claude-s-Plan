// TEST FIXTURE — two independent copies of the same segmented asset + a single-mesh STL for whole-object fallback.
module.exports.meta = { title: "TEST FIXTURE: two hearts", parameters: [], measurements: [] };
module.exports.code = `
const { scene } = lab.scene3d({ camera: [0, 0.5, 9], target: [0, 0, 0] });
const a = await lab.asset('heart3d', { size: 2.4 }); a.position.x = -1.8; scene.add(a); lab.register('heartA', a, { name: 'Heart A' });
const b = await lab.asset('heart3d', { size: 2.4 }); b.position.x = 1.8; scene.add(b); lab.register('heartB', b, { name: 'Heart B' });
`;
