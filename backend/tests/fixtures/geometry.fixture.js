// TEST FIXTURE — exercises the geometry toolkit (procedural parts, lathe, extrude, RK4 streamlines,
// vector field, Atlas specimen). Used only to verify rendering quality; never shown as generated output.
module.exports.meta = {
  title: "TEST FIXTURE: geometry toolkit",
  parameters: [{ id: "rpm", label: "Rotor speed", unit: "rpm", min: 0, max: 6000, step: 10, default: 2400, target: "drone" }],
  measurements: [{ id: "tip", label: "Blade tip speed", unit: "m/s" }],
  equations: [{ latex: "v_{tip} = \\omega r" }],
  narration: { intro: "This is a geometry test scene.", parameters: { rpm: "Rotor speed sets how fast the propellers spin." } },
};
module.exports.code = `
const { scene } = lab.scene3d({ camera: [7, 4.5, 8], target: [0, 0.2, 0], floor: -1.6 });
// --- procedural quadcopter
const drone = new THREE.Group();
drone.add(lab.roundedBox(1.1, 0.28, 0.7, { radius: 0.1, material: 'carbon' }));
const props = [];
for (const [sx, sz] of [[1,1],[1,-1],[-1,1],[-1,-1]]) {
  const arm = lab.roundedBox(1.1, 0.07, 0.1, { radius: 0.03, material: 'carbon' });
  arm.position.set(sx * 0.6, 0.02, sz * 0.45); arm.rotation.y = Math.atan2(sz, sx) * -1 + (sx * sz > 0 ? 0.6 : -0.6);
  const motor = lab.cylinder(0.11, 0.12, 0.16, { material: 'aluminum' }); motor.position.set(sx * 1.05, 0.1, sz * 0.78);
  const rotor = new THREE.Group(); rotor.position.set(sx * 1.05, 0.2, sz * 0.78);
  const blade = lab.extrude([[-0.45, -0.04], [0, -0.06], [0.45, -0.02], [0.45, 0.02], [0, 0.06], [-0.45, 0.04]], { depth: 0.015, bevel: 0.004, material: 'plastic' });
  blade.rotation.x = Math.PI / 2; rotor.add(blade);
  const skid = lab.capsule(0.025, 0.5, { material: 'rubber' }); skid.position.set(sx * 0.4, -0.3, sz * 0.25); skid.rotation.z = Math.PI / 2;
  drone.add(arm, motor, rotor, skid); props.push(rotor);
}
drone.position.set(-2.4, 0.9, 0);
scene.add(drone);
lab.register('drone', drone, { name: 'Quadcopter', role: 'test assembly' });
// --- lathe beaker with liquid
const beaker = lab.lathe([[0,0],[0.55,0],[0.6,0.05],[0.6,1.3],[0.66,1.36]], { material: 'glass' });
const liquid = lab.lathe([[0,0.02],[0.57,0.02],[0.57,0.7],[0,0.7]], { material: 'water' });
const bk = new THREE.Group(); bk.add(beaker, liquid); bk.position.set(2.6, -1.6, 1.2); scene.add(bk);
lab.register('beaker', bk, { name: 'Beaker', role: 'lathe test' });
// --- dipole field lines (RK4) around a bar magnet
const mag = new THREE.Group();
const n = lab.roundedBox(0.5, 0.25, 0.25, { radius: 0.03, material: 'magnetN' }); n.position.x = 0.25;
const s = lab.roundedBox(0.5, 0.25, 0.25, { radius: 0.03, material: 'magnetS' }); s.position.x = -0.25;
mag.add(n, s); mag.position.set(0.6, -0.4, -1.6); scene.add(mag);
const B = (x, y, z) => { const px = x - 0.6, py = y + 0.4, pz = z + 1.6; const r = Math.hypot(px, py, pz) + 1e-6; const m = [1,0,0]; const d = (m[0]*px)/r; return [(3*d*px/r - m[0])/r**3, (3*d*py/r)/r**3, (3*d*pz/r)/r**3]; };
const seeds = []; for (let a = 0; a < 8; a++) { const t = a / 8 * Math.PI * 2; seeds.push([0.6 + 0.55, -0.4 + 0.18 * Math.cos(t), -1.6 + 0.18 * Math.sin(t)]); }
scene.add(lab.streamlines(B, seeds, { steps: 220, h: 0.04, color: '#58E5FF' }));
// --- Atlas specimen
const sat = await lab.asset('specimen:saturn', { size: 2.2, count: 30000 });
sat.position.set(2.8, 1.6, -1.8); scene.add(sat);
lab.loop((dt) => {
  const w = lab.p('rpm') * 2 * Math.PI / 60;
  props.forEach((r, i) => r.rotation.y += (i % 2 ? -1 : 1) * w * dt);
  sat.rotation.y += 0.1 * dt;
  lab.measure('tip', w * 0.45);
});
`;
