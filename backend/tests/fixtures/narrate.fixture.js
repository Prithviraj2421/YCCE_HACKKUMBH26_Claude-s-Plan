// TEST FIXTURE — live explanation: a quicksort that calls lab.say at key events and holds while lab.narrating.
module.exports.meta = {
  title: "TEST FIXTURE: live explanation",
  parameters: [{ id: "speed", label: "Steps per second", unit: "1/s", min: 1, max: 20, step: 1, default: 6, kind: "integer" }],
  measurements: [{ id: "steps", label: "Steps", unit: "" }, { id: "said", label: "Lines said", unit: "" }],
};
module.exports.code = `
const V = lab.canvas2d();
const a = [38, 12, 77, 5, 64, 29, 91, 47, 18, 56];
const stack = [[0, a.length - 1]]; let lo = -1, hi = -1, i = 0, j = 0, pivot = 0, steps = 0, said = 0, acc = 0, done = false;
const say = (t) => { said++; lab.say(t); };
say("We start with ten unsorted numbers. Quicksort picks a pivot and splits the list around it.");
lab.loop((dt) => {
  lab.measure('steps', steps); lab.measure('said', said);
  if (done || lab.narrating) return;           // hold while the voice explains
  acc += dt * lab.p('speed'); if (acc < 1) return; acc = 0; steps++;
  if (lo < 0) {
    if (!stack.length) { done = true; say("Every part is sorted, so the whole list is sorted."); return; }
    [lo, hi] = stack.pop(); if (lo >= hi) { lo = -1; return; }
    pivot = a[hi]; i = lo; j = lo;
    if (said < 8) say("Pivot is " + pivot + ". Everything smaller than " + pivot + " moves to its left.");
    return;
  }
  if (j < hi) {
    if (a[j] < pivot) { [a[i], a[j]] = [a[j], a[i]]; if (said < 6) say(a[i] + " is smaller than " + pivot + ", so it moves to the left side."); i++; }
    j++; return;
  }
  [a[i], a[hi]] = [a[hi], a[i]];
  if (said < 9) say("The pivot " + pivot + " drops into its final place. Now we repeat on the left and right parts.");
  stack.push([i + 1, hi], [lo, i - 1]); lo = -1;
});
lab.loop(() => {
  const c = V.ctx, w = V.width, h = V.height; c.clearRect(0, 0, w, h);
  const bw = w / (a.length + 2);
  a.forEach((v, k) => { c.fillStyle = v === pivot && lo >= 0 ? '#FFB454' : (k >= lo && k <= hi ? '#58E5FF' : '#4b5b73'); c.fillRect(bw * (k + 1), h * 0.85 - v * 4, bw * 0.8, v * 4); c.fillStyle = '#e8edf5'; c.font = '14px monospace'; c.fillText(v, bw * (k + 1) + 4, h * 0.85 + 18); });
});
`;
