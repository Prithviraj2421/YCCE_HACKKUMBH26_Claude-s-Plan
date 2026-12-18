// TEST FIXTURE — an unrelated topic (ideal gas) using the SAME interaction API: drag the piston = volume parameter.
module.exports.meta = {
  title: "TEST FIXTURE: gas piston", concept: "runtime test", summary: "fixture", domain: "chemistry", render: "three",
  parameters: [
    { id: "V", label: "Volume", unit: "L", min: 1, max: 10, step: 0.1, default: 5 },
    { id: "T", label: "Temperature", unit: "K", min: 100, max: 600, step: 1, default: 300 },
  ],
  measurements: [{ id: "P", label: "Pressure", unit: "kPa" }],
  verify: [{ id: "ideal", measurement: "P", expr: "1*8.314*T/V", tolerance: 0.01 }],
  interactions: [{ id: "pushPiston", target: "piston", gesture: "drag", effect: "set-param", param: "V", axis: "y", sensitivity: 3 }],
};
module.exports.code = `
const { scene } = lab.scene3d({ camera: [0, 1.5, 8], target: [0, 1, 0] });
const cyl = lab.cylinder(1, 1, 4, { material: 'glass' }); cyl.position.y = 1; scene.add(cyl);
const piston = lab.cylinder(0.98, 0.98, 0.2, { material: 'steel' }); scene.add(piston);
lab.register('piston', piston, { name: 'Piston', role: 'movable wall', props: () => ({ volume: lab.p('V') }) });
lab.loop(() => {
  const V = lab.p('V'), T = lab.p('T');
  piston.position.y = -1 + V * 0.38;
  lab.measure('P', 1 * 8.314 * T / V);
});
`;
