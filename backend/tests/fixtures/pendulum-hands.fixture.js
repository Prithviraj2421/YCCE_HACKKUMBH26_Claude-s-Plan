// TEST FIXTURE — pendulum exercising generic hand bindings (drag bob along arc, two-hand span = mass).
module.exports.meta = {
  title: "TEST FIXTURE: pendulum (hands)", concept: "runtime test", summary: "fixture", domain: "physics", render: "three",
  parameters: [
    { id: "length", label: "Length", unit: "m", min: 0.2, max: 5, step: 0.01, default: 1.5 },
    { id: "mass", label: "Bob mass", unit: "kg", min: 0.1, max: 5, step: 0.1, default: 1 },
    { id: "theta0", label: "Release angle", unit: "deg", min: 1, max: 170, step: 1, default: 15 },
  ],
  measurements: [
    { id: "theta", label: "Angle", unit: "rad" }, { id: "omega", label: "Angular velocity", unit: "rad/s" },
    { id: "period", label: "Measured period", unit: "s" }, { id: "energy", label: "Mechanical energy", unit: "J" }, { id: "weight", label: "Weight mg", unit: "N" },
  ],
  equations: [{ latex: "\\ddot\\theta=-\\frac{g}{L}\\sin\\theta" }],
  assumptions: ["massless rigid rod", "no friction", "g = 9.81 m/s²"],
  verify: [{ id: "smallAngle", measurement: "period", expr: "2*pi*sqrt(length/9.81)", tolerance: 0.03, condition: "small angles" }],
  interactions: [
    { id: "dragBob", target: "bob", gesture: "drag", effect: "custom", handler: "dragBob", axis: "xy", label: "Drag the bob along its arc" },
    { id: "massSpan", target: "bob", gesture: "span", effect: "set-param", param: "mass", label: "Spread hands to increase mass" },
  ],
};
module.exports.code = `
const g = 9.81, PY = 1.5;
const { scene } = lab.scene3d({ camera: [0, 0.3, 7], target: [0, -0.5, 0] });
const s = lab.state({ th: lab.p('theta0') * Math.PI / 180, w: 0, lastCross: null, period: null, prevTh: 0 });
const pivot = lab.sphere(0.08, { material: 'steel' }); pivot.position.set(0, PY, 0); scene.add(pivot);
const rod = lab.cylinder(0.025, 0.025, 1, { material: 'aluminum' });
const bob = lab.sphere(0.25, { material: 'copper' });
scene.add(rod, bob);
lab.register('bob', bob, { name: 'Bob', role: 'point mass', props: () => ({ theta: s.th, omega: s.w, mass: lab.p('mass') }) });
lab.interact('dragBob', {
  onGrab() { s.w = 0; },
  onDrag(e) { const [x, y] = e.point; s.th = Math.atan2(x, PY - y); s.w = 0; },   // constrained to the arc (fixed length)
  onRelease(e) { // swing: tangential hand speed → angular velocity (ω = v·t̂ / L), clamped
    const L = lab.p('length'), tx = Math.cos(s.th), ty = Math.sin(s.th);
    s.w = Math.max(-12, Math.min(12, (e.velocity[0] * tx + e.velocity[1] * ty) / L)); s.lastCross = null; s.period = null;
  },
});
lab.onParam((id, v) => { if (id === 'theta0') { s.th = v * Math.PI / 180; s.w = 0; } if (id === 'theta0' || id === 'length') { s.lastCross = null; s.period = null; } });
lab.plot('angle', { title: 'Angle', measurements: ['theta'] });
lab.loop((dt) => {
  const L = lab.p('length'), m = lab.p('mass');
  if (!lab.held('bob')) for (let k = 0; k < 8; k++) { const h = dt / 8; s.w += -(g / L) * Math.sin(s.th) * h; s.th += s.w * h; }
  if (s.prevTh < 0 && s.th >= 0 && dt > 0 && !lab.held('bob')) { if (s.lastCross !== null) s.period = lab.time - s.lastCross; s.lastCross = lab.time; }
  s.prevTh = s.th;
  const x = L * Math.sin(s.th), y = PY - L * Math.cos(s.th);
  bob.position.set(x, y, 0); bob.scale.setScalar(Math.cbrt(m));
  rod.scale.set(1, L, 1); rod.position.set(x / 2, (PY + y) / 2, 0); rod.rotation.z = s.th;
  lab.measure('theta', s.th); lab.measure('omega', s.w); lab.measure('period', s.period);
  lab.measure('energy', m * (0.5 * (L * s.w) ** 2 + g * L * (1 - Math.cos(s.th)))); lab.measure('weight', m * g);
});
`;
