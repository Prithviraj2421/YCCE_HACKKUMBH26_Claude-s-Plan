// Probes /api/tts for each supported Indian language: model used, latency, audio duration.
const base = process.argv[2] || "http://localhost:3000";
const samples = {
  en: "Increasing the length makes the pendulum swing more slowly.",
  hi: "लंबाई बढ़ाने से पेंडुलम धीरे झूलता है।",
  mr: "लांबी वाढवल्यावर लंबक हळू झुलतो.",
  bn: "দৈর্ঘ্য বাড়ালে দোলক ধীরে দোলে।",
  te: "పొడవు పెంచితే లోలకం నెమ్మదిగా ఊగుతుంది.",
  ta: "நீளத்தை அதிகரித்தால் ஊசல் மெதுவாக ஆடும்.",
  gu: "લંબાઈ વધારવાથી લોલક ધીમે ઝૂલે છે.",
  ur: "لمبائی بڑھانے سے پینڈولم آہستہ جھولتا ہے۔",
  kn: "ಉದ್ದ ಹೆಚ್ಚಿಸಿದರೆ ಲೋಲಕ ನಿಧಾನವಾಗಿ ತೂಗುತ್ತದೆ.",
  or: "ଲମ୍ବ ବଢ଼ାଇଲେ ଦୋଳକ ଧୀରେ ଦୋହଲେ।",
  ml: "നീളം കൂട്ടിയാൽ പെൻഡുലം പതുക്കെ ആടും.",
  pa: "ਲੰਬਾਈ ਵਧਾਉਣ ਨਾਲ ਪੈਂਡੂਲਮ ਹੌਲੀ ਝੂਲਦਾ ਹੈ।",
};
const only = process.argv[3]?.split(",");
for (const [lang, text] of Object.entries(samples)) {
  if (only && !only.includes(lang)) continue;
  const t0 = Date.now();
  const r = await fetch(`${base}/api/tts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang }) });
  const ms = Date.now() - t0;
  if (!r.ok) { console.log(lang, "FAIL", r.status, (await r.text()).slice(0, 240)); continue; }
  const buf = Buffer.from(await r.arrayBuffer());
  const secs = (buf.length - 44) / 2 / 24000;
  console.log(lang, "ok", r.headers.get("x-tts-model"), r.headers.get("x-tts-voice"), `${ms} ms`, `${secs.toFixed(1)} s audio`);
}
