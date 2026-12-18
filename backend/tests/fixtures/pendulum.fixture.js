// TEST FIXTURE — hand-written module used ONLY by tests to exercise the sandbox runtime,
// bridge, mutation and repair paths without a model. Never shown to users as generated output.
module.exports.meta = {
  title: "TEST FIXTURE: damped pendulum",
  concept: "runtime test",
  summary: "fixture",
  domain: "physics",
  render: "three",
  parameters: [
    { id: "length", label: "Length", unit: "m", min: 0.2, max: 5, step: 0.01, default: 1.5 },
    { id: "theta0", label: "Release angle", unit: "deg", min: 1, max: 170, step: 1, default: 20 },
    { id: "damping", label: "Damping", unit: "1/s", min: 0, max: 2, step: 0.01, default: 0 },
  ],
  measurements: [
    { id: "theta", label: "Angle", unit: "rad" },
    { id: "period", label: "Measured period", unit: "s" },
    { id: "energy", label: "Energy / m", unit: "J/kg" },
  ],
  equations: [{ label: "Dynamics", latex: "\\ddot\\theta = -\\frac{g}{L}\\sin\\theta - c\\dot\\theta" }],
  assumptions: ["massless rigid rod", "g = 9.81 m/s²"],
  verify: [{ id: "smallAngle", measurement: "period", expr: "2*pi*sqrt(length/9.81)", tolerance: 0.03, condition: "small angles" }],
  suggestions: ["add an energy graph"],
};
module.exports.code = `
const g = 9.81;
const { scene } = lab.scene3d({ camera: [0, 0.5, 7], target: [0, -1, 0] });
const s = lab.state({ th: lab.p('theta0') * Math.PI / 180, w: 0, lastCross: null, period: null, prevTh: 0 });
const pivot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 16), lab.mat('steel'));
pivot.position.set(0, 1.5, 0); scene.add(pivot);
const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 12), lab.mat('aluminum'));
const bob = new THREE.Mesh(new THREE.SphereGeometry(0.25, 32, 32), lab.mat('copper'));
scene.add(rod, bob);
const tr = lab.trail(300, '#FFB454'); scene.add(tr);
lab.register('bob', bob, { name: 'Bob', role: 'point mass', props: () => ({ theta: s.th, omega: s.w }) });
lab.plot('angle', { title: 'Angle θ(t)', measurements: ['theta'] });
lab.onParam((id, v) => { if (id === 'theta0') { s.th = v * Math.PI / 180; s.w = 0; tr.clear(); } if (id === 'theta0' || id === 'length') { s.lastCross = null; s.period = null; } });
lab.invariant('energyNonIncreasing', 'Energy does not grow', () => !(lab.p('damping') === 0 && Math.abs(s.w) > 50));
lab.loop((dt) => {
  const L = lab.p('length'), c = lab.p('damping');
  for (let k = 0; k < 8; k++) { const h = dt / 8; s.w += (-(g / L) * Math.sin(s.th) - c * s.w) * h; s.th += s.w * h; }
  if (s.prevTh < 0 && s.th >= 0 && dt > 0) { if (s.lastCross !== null) s.period = lab.time - s.lastCross; s.lastCross = lab.time; }
  s.prevTh = s.th;
  const x = L * Math.sin(s.th), y = 1.5 - L * Math.cos(s.th);
  bob.position.set(x, y, 0);
  rod.scale.set(1, L, 1); rod.position.set(x / 2, (1.5 + y) / 2, 0); rod.rotation.z = s.th;
  tr.push([x, y, 0]);
  lab.measure('theta', s.th);
  lab.measure('period', s.period);
  lab.measure('energy', 0.5 * (L * s.w) ** 2 + g * L * (1 - Math.cos(s.th)));
});
`;
