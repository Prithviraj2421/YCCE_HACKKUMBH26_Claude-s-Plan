// TEST FIXTURE — labelled two-branch SCHEMATIC (not anatomy): Q_i = ΔP × G_i, independent parallel paths.
module.exports.meta = {
  title: "TEST FIXTURE: two-branch flow schematic", concept: "runtime test", summary: "fixture", domain: "biology", render: "three",
  parameters: [
    { id: "G1", label: "Branch A conductance (relative)", unit: "", min: 0, max: 2, step: 0.05, default: 1 },
    { id: "G2", label: "Branch B conductance (relative)", unit: "", min: 0, max: 2, step: 0.05, default: 1 },
    { id: "dP", label: "Pressure difference (normalized)", unit: "", min: 0.5, max: 2, step: 0.05, default: 1 },
  ],
  measurements: [{ id: "Q1", label: "Branch A flow", unit: "rel." }, { id: "Q2", label: "Branch B flow", unit: "rel." }, { id: "Qt", label: "Total model flow", unit: "rel." }],
  assumptions: ["schematic, not measured anatomy", "fixed pressure difference", "independent parallel paths", "50% conductance ≠ 50% diameter", "not cardiac output"],
  interactions: [
    { id: "restrictA", target: "branchA", gesture: "span", effect: "set-param", param: "G1" },
    { id: "restrictB", target: "branchB", gesture: "span", effect: "set-param", param: "G2" },
  ],
};
module.exports.code = `
const { scene } = lab.scene3d({ camera: [0, 0, 8], target: [0, 0, 0], grid: false });
const mkBranch = (y, col, name) => { const t = lab.tube([[-3, 0, 0], [-1.5, y, 0], [1.5, y, 0], [3, 0, 0]], 0.18, lab.mat('membrane', { color: col })); scene.add(t); lab.label(t, name, { offset: [0, y + 0.45, 0] }); return t; };
const A = mkBranch(1, '#d8404a', 'Branch A (schematic)'), B = mkBranch(-1, '#3a6fd8', 'Branch B (schematic)');
lab.register('branchA', A, { name: 'Branch A', role: 'schematic vessel', props: () => ({ conductance: lab.p('G1') }) });
lab.register('branchB', B, { name: 'Branch B', role: 'schematic vessel', props: () => ({ conductance: lab.p('G2') }) });
const curves = [1, -1].map((y) => new THREE.CatmullRomCurve3([[-3, 0, 0], [-1.5, y, 0], [1.5, y, 0], [3, 0, 0]].map((p) => new THREE.Vector3(...p))));
const n = 120, P = lab.particles({ count: 2 * n, color: '#FFB454', size: 0.12, alpha: 0.9 }); scene.add(P.points);
const s = lab.state({ u: Array.from({ length: 2 * n }, (_, i) => (i % n) / n) });
lab.plot('q', { title: 'Branch flows', measurements: ['Q1', 'Q2', 'Qt'] });
lab.loop((dt) => {
  const dP = lab.p('dP'), Q = [dP * lab.p('G1'), dP * lab.p('G2')];
  for (let i = 0; i < 2 * n; i++) { const b = i < n ? 0 : 1; s.u[i] = (s.u[i] + Q[b] * 0.25 * dt) % 1; const p = curves[b].getPointAt(s.u[i]); P.setPosition(i, p.x, p.y, p.z); }
  P.commit();
  lab.measure('Q1', Q[0]); lab.measure('Q2', Q[1]); lab.measure('Qt', Q[0] + Q[1]);
});
`;
