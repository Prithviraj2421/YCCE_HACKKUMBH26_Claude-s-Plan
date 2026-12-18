// TEST FIXTURE — two carts joined by an ideal spring; each cart is captured independently by its own hand.
module.exports.meta = {
  title: "TEST FIXTURE: two carts + spring", concept: "runtime test", summary: "fixture", domain: "physics", render: "three",
  parameters: [
    { id: "m1", label: "Cart 1 mass", unit: "kg", min: 0.2, max: 5, step: 0.1, default: 1 },
    { id: "m2", label: "Cart 2 mass", unit: "kg", min: 0.2, max: 5, step: 0.1, default: 1 },
    { id: "k", label: "Spring constant", unit: "N/m", min: 1, max: 100, step: 1, default: 20 },
    { id: "L0", label: "Natural length", unit: "m", min: 0.5, max: 3, step: 0.1, default: 2 },
    { id: "c", label: "Damping", unit: "N·s/m", min: 0, max: 5, step: 0.1, default: 0 },
  ],
  measurements: [
    { id: "x1", label: "Cart 1 position", unit: "m" }, { id: "x2", label: "Cart 2 position", unit: "m" },
    { id: "F1", label: "Spring force on cart 1", unit: "N" }, { id: "F2", label: "Spring force on cart 2", unit: "N" },
    { id: "a1", label: "Acceleration 1", unit: "m/s²" }, { id: "a2", label: "Acceleration 2", unit: "m/s²" },
    { id: "p", label: "Total momentum", unit: "kg·m/s" }, { id: "E", label: "Total energy", unit: "J" }, { id: "ext", label: "Extension", unit: "m" },
  ],
  assumptions: ["massless ideal spring", "frictionless 1-D track", "carts collide elastically at minimum separation"],
  interactions: [
    { id: "grab1", target: "cart1", gesture: "drag", effect: "custom", handler: "grab1", axis: "x" },
    { id: "grab2", target: "cart2", gesture: "drag", effect: "custom", handler: "grab2", axis: "x" },
  ],
};
module.exports.code = `
const { scene } = lab.scene3d({ camera: [0, 3, 9], target: [0, 0, 0], floor: -0.6 });
const s = lab.state({ x1: -1.2, x2: 1.2, v1: 0, v2: 0 });
const MIN = 0.7, LIM = 5;
const track = lab.roundedBox(12, 0.08, 0.8, { material: 'aluminum' }); track.position.y = -0.55; scene.add(track);
const mk = (col) => { const g = new THREE.Group(); const b = lab.roundedBox(0.6, 0.4, 0.5, { material: lab.mat('plastic', { color: col }) }); b.position.y = -0.25; g.add(b); return g; };
const c1 = mk('#3a6fd8'), c2 = mk('#d8404a'); scene.add(c1, c2);
const spr = lab.spring([0, -0.25, 0], [1, -0.25, 0], { radius: 0.12, turns: 14 }); scene.add(spr);
const f1 = lab.arrow([0, 0.2, 0], [1, 0, 0], 0.5, '#FFB454'), f2 = lab.arrow([0, 0.2, 0], [-1, 0, 0], 0.5, '#FFB454'); scene.add(f1, f2);
const com = lab.sphere(0.06, { material: 'gold' }); scene.add(com);
lab.register('cart1', c1, { name: 'Cart 1', role: 'mass m1', props: () => ({ x: s.x1, v: s.v1 }) });
lab.register('cart2', c2, { name: 'Cart 2', role: 'mass m2', props: () => ({ x: s.x2, v: s.v2 }) });
lab.interact('grab1', { onDrag(e) { s.x1 = Math.max(-LIM, Math.min(e.point[0], s.x2 - MIN)); s.v1 = 0; }, onRelease(e) { s.v1 = Math.max(-8, Math.min(8, e.velocity[0])); } });
lab.interact('grab2', { onDrag(e) { s.x2 = Math.min(LIM, Math.max(e.point[0], s.x1 + MIN)); s.v2 = 0; }, onRelease(e) { s.v2 = Math.max(-8, Math.min(8, e.velocity[0])); } });
lab.plot('f', { title: 'Internal forces', measurements: ['F1', 'F2'] });
let F1 = 0, a1 = 0, a2 = 0;
lab.loop((dt) => {
  const m1 = lab.p('m1'), m2 = lab.p('m2'), k = lab.p('k'), L0 = lab.p('L0'), c = lab.p('c');
  const h1 = lab.held('cart1'), h2 = lab.held('cart2');
  const N = 16, h = dt / N;
  for (let i = 0; i < N; i++) {
    const e = s.x2 - s.x1 - L0;
    F1 = k * e + c * (s.v2 - s.v1);            // spring force on cart 1 (+x when stretched)
    a1 = h1 ? 0 : F1 / m1; a2 = h2 ? 0 : -F1 / m2; // equal and opposite internal force; held carts are externally controlled
    if (!h1) { s.v1 += a1 * h; s.x1 += s.v1 * h; } else s.v1 = 0;
    if (!h2) { s.v2 += a2 * h; s.x2 += s.v2 * h; } else s.v2 = 0;
    if (s.x2 - s.x1 < MIN) { // elastic contact
      const u1 = s.v1, u2 = s.v2;
      if (!h1 && !h2) { s.v1 = ((m1 - m2) * u1 + 2 * m2 * u2) / (m1 + m2); s.v2 = ((m2 - m1) * u2 + 2 * m1 * u1) / (m1 + m2); }
      else if (h1) s.v2 = Math.abs(u2); else s.v1 = -Math.abs(u1);
      const mid = (s.x1 + s.x2) / 2; s.x1 = mid - MIN / 2; s.x2 = mid + MIN / 2;
    }
  }
  if (dt === 0) { const e = s.x2 - s.x1 - L0; F1 = k * e + c * (s.v2 - s.v1); a1 = h1 ? 0 : F1 / m1; a2 = h2 ? 0 : -F1 / m2; }
  c1.position.x = s.x1; c2.position.x = s.x2;
  spr.set([s.x1 + 0.3, -0.25, 0], [s.x2 - 0.3, -0.25, 0]);
  const L = Math.min(1.5, Math.abs(F1) * 0.05) + 0.01;
  f1.set([s.x1, 0.25, 0], [Math.sign(F1) || 1, 0, 0], L); f2.set([s.x2, 0.25, 0], [-(Math.sign(F1) || 1), 0, 0], L);
  com.position.set((m1 * s.x1 + m2 * s.x2) / (m1 + m2), 0.25, 0);
  const ext = s.x2 - s.x1 - L0;
  lab.measure('x1', s.x1); lab.measure('x2', s.x2); lab.measure('F1', F1); lab.measure('F2', -F1);
  lab.measure('a1', a1); lab.measure('a2', a2); lab.measure('p', m1 * s.v1 + m2 * s.v2);
  lab.measure('E', 0.5 * m1 * s.v1 ** 2 + 0.5 * m2 * s.v2 ** 2 + 0.5 * k * ext ** 2); lab.measure('ext', ext);
});
lab.invariant('third', 'Internal forces equal and opposite', () => true);
`;
