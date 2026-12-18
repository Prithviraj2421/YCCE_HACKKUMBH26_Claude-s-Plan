"use client";
// Narrated walkthrough in the learner's language: natural female voice (Gemini TTS via /api/tts),
// browser speech as fallback, word-by-word highlighting synced to playback.
// Intro starts as soon as the model's META streams in; the pop-up closes once the lab is interactive;
// then each parameter is explained while its control grows and its 3D part pulses.
import { useLab } from "./store";
import { runtimeHost } from "./runtime/host";
import { langInfo } from "./i18n";
import type { AppMeta } from "./contracts";

const S = () => useLab.getState();
let runToken = 0;
let cancelHooks: (() => void)[] = [];
let generatedLang = "en";

// ---------------------------------------------------------------- audio (Gemini TTS) with cache + prefetch
const audioCache = new Map<string, Promise<string | null>>();
function ttsUrl(text: string, lang: string): Promise<string | null> {
  const key = `${lang}|${text}`;
  let p = audioCache.get(key);
  if (!p) {
    p = fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang }), signal: AbortSignal.timeout(20000) })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => (b && b.size > 1000 ? URL.createObjectURL(b) : null))
      .catch(() => null);
    audioCache.set(key, p);
    if (audioCache.size > 80) audioCache.delete(audioCache.keys().next().value!);
  }
  return p;
}
const clean = (t: string) => t.replace(/\$[^$]*\$/g, "").replace(/[*_`#]/g, "").replace(/\s+/g, " ").trim();
export function prefetchSpeech(texts: string[]) {
  if (!S().voiceOn) return;
  const lang = S().lang;
  texts.filter(Boolean).forEach((t, i) => setTimeout(() => void ttsUrl(clean(t), lang), i * 250));
}

/** Character index reached at playback fraction f, weighting words by length (≈ syllables). */
function charAt(text: string, f: number) {
  const words = [...text.matchAll(/\S+/g)];
  if (!words.length) return 0;
  const total = words.reduce((s, w) => s + w[0].length + 1, 0);
  let acc = 0;
  const target = f * total;
  for (const w of words) {
    acc += w[0].length + 1;
    if (acc >= target) return (w.index ?? 0) + w[0].length;
  }
  return text.length;
}
const setSpoken = (n: number) => S().set({ narration: { ...S().narration, spokenChar: n } });

// ---------------------------------------------------------------- browser speech fallback (female voice per language)
const FEMALE = /female|swara|aarohi|tanishaa|pallavi|shruti|dhwani|sapna|sobhana|gul|neerja|heera|kalpana|vani|aria|jenny|sonia|libby|samantha|zira|google uk english female|google हिन्दी/i;
function browserVoice(bcp47: string): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === "undefined") return null;
  const lang = bcp47.slice(0, 2).toLowerCase();
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang));
  return voices.find((v) => FEMALE.test(v.name) && /natural|online/i.test(v.name)) ?? voices.find((v) => FEMALE.test(v.name)) ?? voices[0] ?? null;
}

/** Speak a line in the current language. Resolves when finished or cancelled. */
export function speak(text: string, token: number): Promise<void> {
  const line = clean(text);
  return new Promise((resolve) => {
    if (!line || token !== runToken) return resolve();
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    cancelHooks.push(finish);
    const readMs = Math.max(2200, (line.split(/\s+/).length / 2.4) * 1000);
    const paced = () => {
      // text-only pacing with simulated reading highlight
      const t0 = performance.now();
      const tick = () => { if (done || token !== runToken) return finish(); const f = (performance.now() - t0) / readMs; setSpoken(charAt(line, Math.min(1, f))); if (f >= 1) return finish(); requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    };
    if (!S().voiceOn) return paced();
    const L = langInfo(S().lang);
    const viaBrowser = () => {
      const synth = typeof speechSynthesis !== "undefined" ? speechSynthesis : null;
      const v = browserVoice(L.bcp47);
      if (!synth || (!v && L.code !== "en")) return paced();
      const u = new SpeechSynthesisUtterance(line);
      if (v) u.voice = v;
      u.lang = L.bcp47; u.rate = 0.98; u.pitch = 1.05;
      u.onboundary = (e) => setSpoken(e.charIndex + (e.charLength || 0));
      u.onend = () => { setSpoken(line.length); finish(); };
      u.onerror = () => finish();
      cancelHooks.push(() => synth.cancel());
      setTimeout(finish, readMs * 2.5 + 4000);
      synth.cancel(); synth.speak(u);
    };
    Promise.race([ttsUrl(line, L.code), new Promise<null>((r) => setTimeout(() => r(null), 9000))]).then((url) => {
      if (done || token !== runToken) return finish();
      if (!url) return viaBrowser();
      const audio = new Audio(url);
      cancelHooks.push(() => audio.pause());
      audio.onended = () => { setSpoken(line.length); finish(); };
      audio.onerror = () => viaBrowser();
      const tick = () => { if (done) return; if (audio.duration > 0) setSpoken(charAt(line, audio.currentTime / audio.duration)); if (!audio.paused) requestAnimationFrame(tick); };
      audio.onplay = () => requestAnimationFrame(tick);
      audio.play().catch(() => viaBrowser());
    });
  });
}

export function stopNarration() {
  runToken++;
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  cancelHooks.splice(0).forEach((f) => f());
  if (S().narration.currentParam) void emphasize(null);
  S().set({ narration: { phase: "done", text: "", currentParam: null, spokenChar: 0, title: S().narration.title } });
}

/** Stop any spoken audio but keep narration state (used when muting). */
export function silence() {
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

function emphasize(id: string | null) {
  return runtimeHost.get()?.send("emphasize", { id, on: !!id }).catch(() => {});
}

/** Show the pop-up immediately on submit (before META exists). */
export function openIntroPending(prompt: string) {
  runToken++;
  generatedLang = S().lang;
  S().set({ narration: { phase: "intro", text: "", currentParam: null, spokenChar: 0, title: prompt.slice(0, 90), pending: true } });
}

const waitFor = (pred: () => boolean, timeoutMs: number, token: number) =>
  new Promise<boolean>((resolve) => {
    const t0 = Date.now();
    const tick = () => { if (token !== runToken) return resolve(false); if (pred()) return resolve(true); if (Date.now() - t0 > timeoutMs) return resolve(false); setTimeout(tick, 150); };
    tick();
  });

const translations = new Map<string, Promise<string[] | null>>();
async function linesFor(meta: AppMeta, specs: { id: string; label: string; unit?: string; description?: string }[]) {
  const intro = meta.narration?.intro?.trim() || [meta.concept, meta.summary].filter(Boolean).join(". ");
  const params = specs.map((p) => meta.narration?.parameters?.[p.id]?.trim() || `${p.label}: ${p.description ?? "adjust it and watch the measurements respond."}`);
  const lang = S().lang;
  if (lang === generatedLang || !intro) return { intro, params };
  const key = `${meta.title}|${lang}`;
  if (!translations.has(key)) {
    translations.set(key, fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texts: [intro, ...params], lang }) })
      .then((r) => (r.ok ? r.json() : null)).then((j) => (j?.texts?.length === params.length + 1 ? j.texts : null)).catch(() => null));
  }
  const t = await translations.get(key);
  return t ? { intro: t[0], params: t.slice(1) } : { intro, params };
}

/** Called when META has streamed in (or on "Explain again"). */
export async function runNarration(meta: AppMeta, opts: { replay?: boolean } = {}) {
  const token = ++runToken;
  if (opts.replay) { if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); cancelHooks.splice(0).forEach((f) => f()); }
  S().set({ narration: { phase: "intro", text: "", currentParam: null, spokenChar: 0, title: meta.title, pending: true } });
  const specs = opts.replay ? S().specs : meta.parameters;
  const lines = await linesFor(meta, specs);
  if (token !== runToken) return;
  prefetchSpeech([lines.intro, ...lines.params]);
  S().set({ narration: { phase: "intro", text: lines.intro, currentParam: null, spokenChar: 0, title: meta.title } });
  await speak(lines.intro, token);
  if (token !== runToken) return;
  const ok = opts.replay ? true : await waitFor(() => !!S().timings.interactive || S().status === "error", 60000, token);
  if (token !== runToken) return;
  if (!ok || S().status === "error") { S().set({ narration: { ...S().narration, phase: "done" } }); return; }
  S().set({ narration: { ...S().narration, phase: "params", text: "" } });
  await new Promise((r) => setTimeout(r, 700));
  const live = S().specs;
  for (const p of live) {
    if (token !== runToken) return;
    const idx = specs.findIndex((x) => x.id === p.id);
    const line = idx >= 0 ? lines.params[idx] : `${p.label}: ${p.description ?? ""}`;
    S().set({ narration: { ...S().narration, currentParam: p.id, text: line, spokenChar: 0 } });
    if (p.target) await emphasize(p.target);
    await speak(line, token);
    if (p.target) await emphasize(null);
  }
  if (token !== runToken) return;
  S().set({ narration: { ...S().narration, phase: "done", currentParam: null, text: "" } });
}

export function narrationActive() {
  const n = S().narration;
  return n.phase === "intro" || n.phase === "params";
}

/** Read any text aloud in the current language (Professor messages); returns a stop function. */
export function readAloud(text: string, onDone?: () => void) {
  const token = ++runToken;
  void speak(text, token).then(() => onDone?.());
  return () => { stopNarration(); onDone?.(); };
}
