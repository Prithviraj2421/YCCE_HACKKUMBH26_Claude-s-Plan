// Measures real generation latency through the running server: first token, META ready, code complete.
// Usage: node scripts/bench-gen.mjs "prompt" [baseUrl]
const prompt = process.argv[2] || "A mass on a spring with adjustable stiffness and damping";
const base = process.argv[3] || "http://localhost:3000";
const t0 = Date.now();
const res = await fetch(`${base}/api/generate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt }) });
if (!res.ok) { console.log("HTTP", res.status, await res.text()); process.exit(1); }
const reader = res.body.getReader(); const dec = new TextDecoder();
let text = "", first = 0, meta = 0, end = 0;
for (;;) {
  const { done, value } = await reader.read(); if (done) break;
  text += dec.decode(value, { stream: true });
  if (!first) first = Date.now() - t0;
  if (!meta && text.includes("@@CODE")) meta = Date.now() - t0;
  if (!end && text.includes("@@END")) end = Date.now() - t0;
}
const model = /^@@MODEL ([^\n]*)/.exec(text)?.[1];
const err = /@@ERROR([^\n]*)/.exec(text)?.[1];
console.log(JSON.stringify({ model, firstTokenMs: first, metaMs: meta, codeCompleteMs: end, totalMs: Date.now() - t0, chars: text.length, error: err?.trim().slice(0, 200) }));
