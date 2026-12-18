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
// Circuit breaker: free-tier Gemini TTS allows only a few requests per minute. Once it says
// "rate limited / unavailable", go straight to the browser voice until the cooldown ends instead of
// making every line wait for a request that is going to fail.
let ttsDownUntil = 0;
const ttsDown = () => Date.now() < ttsDownUntil;
function ttsUrl(text: string, lang: string): Promise<string | null> {
  const key = `${lang}|${text}`;
  let p = audioCache.get(key);
  if (!p) {
    if (ttsDown()) return Promise.resolve(null);
    p = fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang }), signal: AbortSignal.timeout(15000) })
      .then(async (r) => {
        if (r.ok) return r.blob();
        const j = await r.json().catch(() => ({}));
        ttsDownUntil = Date.now() + Math.min(600, Math.max(20, Number(j.retryAfter) || 60)) * 1000;
        return null;
      })
      .then((b) => (b && b.size > 1000 ? URL.createObjectURL(b) : null))
      .catch(() => null)
      .then((url) => { if (!url) audioCache.delete(key); return url; }); // don't cache failures: retry after cooldown
    audioCache.set(key, p);
    if (audioCache.size > 80) audioCache.delete(audioCache.keys().next().value!);
  }
  return p;
}
const clean = (t: string) => t.replace(/\$[^$]*\$/g, "").replace(/[*_`#]/g, "").replace(/\s+/g, " ").trim();
/** Prefetch the next few lines ONE AT A TIME (firing them all at once trips the TTS rate limit). */
export function prefetchSpeech(texts: string[]) {
  if (!S().voiceOn) return;
  const lang = S().lang;
  void texts.filter(Boolean).slice(0, 3).reduce<Promise<unknown>>((chain, t) => chain.then(() => (ttsDown() ? null : ttsUrl(clean(t), lang))), Promise.resolve());
}

// Browser voices load asynchronously (Chrome returns [] at first) — wait briefly instead of going silent.
let voicesReady: Promise<void> | null = null;
const warnedNoVoice = new Set<string>();
function loadVoices() {
  if (typeof speechSynthesis === "undefined") return Promise.resolve();
  if (speechSynthesis.getVoices().length) return Promise.resolve();
  voicesReady ??= new Promise<void>((resolve) => {
    const done = () => resolve();
    speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1500);
  });
  return voicesReady;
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
  const all = speechSynthesis.getVoices();
  const pick = (lang: string) => {
    const voices = all.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(lang));
    return voices.find((v) => FEMALE.test(v.name) && /natural|online/i.test(v.name)) ?? voices.find((v) => /natural|online/i.test(v.name)) ?? voices.find((v) => FEMALE.test(v.name)) ?? voices[0] ?? null;
  };
  const lang = bcp47.slice(0, 2).toLowerCase();
  // Marathi (and other Devanagari text) reads acceptably with a Hindi voice when no native voice is installed
  return pick(lang) ?? (lang === "mr" ? pick("hi") : null);
}

/** Speak a line in the current language. Resolves when finished or cancelled. */
export function speak(text: string, token: number): Promise<void> {
  const line = clean(text);
  return new Promise((resolve) => {
    if (!line || token !== runToken) return resolve();
    let done = false;
    speechStarted();
    const finish = () => { if (!done) { done = true; speechEnded(); resolve(); } };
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
    let fellBack = false;
    const viaBrowser = async () => {
      if (fellBack || done) return;
      fellBack = true;
      await loadVoices();
      if (done || token !== runToken) return finish();
      const synth = typeof speechSynthesis !== "undefined" ? speechSynthesis : null;
      const v = browserVoice(L.bcp47);
      if (!synth || (!v && L.code !== "en")) {
        if (!warnedNoVoice.has(L.code)) { warnedNoVoice.add(L.code); S().log("error", `No ${L.name} voice installed in this browser — showing text only (Edge has natural Indian-language voices)`); }
        return paced();
      }
      const u = new SpeechSynthesisUtterance(line);
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = L.bcp47;
      u.rate = 0.98; u.pitch = 1.05;
      u.onboundary = (e) => setSpoken(e.charIndex + (e.charLength || 0));
      // Chrome's online voices stop mid-sentence after ~15 s unless nudged
      const keepAlive = setInterval(() => { if (synth.speaking && !synth.paused) { synth.pause(); synth.resume(); } }, 10000);
      const end = () => { clearInterval(keepAlive); finish(); };
      u.onend = () => { setSpoken(line.length); end(); };
      u.onerror = () => end();
      cancelHooks.push(() => { clearInterval(keepAlive); synth.cancel(); });
      setTimeout(end, readMs * 2.5 + 4000);
      synth.cancel(); synth.speak(u);
    };
    // If TTS is known to be rate-limited, don't wait for it at all; otherwise give it a few seconds.
    const wait = ttsDown() ? 0 : 6000;
    Promise.race([ttsUrl(line, L.code), new Promise<null>((r) => setTimeout(() => r(null), wait))]).then((url) => {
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
  liveQueue = [];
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

// ---------------------------------------------------------------- live commentary (lab.say from the running simulation)
// While ANY line is spoken the sandbox gets narrating=true, so step-by-step processes (sorting, traversal…)
// hold their next step and the screen matches the words.
let activeSpeech = 0;
const setSandboxNarrating = (on: boolean) => { void runtimeHost.get()?.send("narrating", { on }).catch(() => {}); };
function speechStarted() { if (++activeSpeech === 1) setSandboxNarrating(true); }
function speechEnded() { activeSpeech = Math.max(0, activeSpeech - 1); if (activeSpeech === 0) setSandboxNarrating(false); }

const LIVE_MAX = 14; // per app revision: explain the first pass in detail, then only milestones
let liveQueue: string[] = [];
let liveBusy = false;
let liveCount = 0;
let liveKey = "";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function inLearnerLanguage(text: string) {
  const lang = S().lang;
  if (lang === "en") return text;
  try {
    const r = await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texts: [text], lang }), signal: AbortSignal.timeout(5000) });
    const j = r.ok ? await r.json() : null;
    return typeof j?.texts?.[0] === "string" ? j.texts[0] : text;
  } catch { return text; }
}

/** Called for every lab.say(text) from the sandbox. Keeps only the newest lines so speech stays in sync. */
export function liveNarrate(text: string) {
  const app = S().app;
  const t = text.trim();
  if (!app || !t) return;
  const key = `${app.id}:${app.revision}`;
  if (key !== liveKey) { liveKey = key; liveCount = 0; liveQueue = []; }
  if (liveCount >= LIVE_MAX) return;
  liveCount++;
  liveQueue.push(t);
  if (liveQueue.length > 2) liveQueue.splice(0, liveQueue.length - 2);
  void pumpLive();
}

async function pumpLive() {
  if (liveBusy) return;
  liveBusy = true;
  try {
    while (liveQueue.length) {
      // let the intro / parameter walkthrough / a Professor reading finish first
      while (narrationActive() || activeSpeech > 0) await sleep(250);
      const raw = liveQueue.shift();
      if (!raw) break;
      const line = await inLearnerLanguage(raw);
      const token = ++runToken;
      S().set({ narration: { phase: "live", text: line, currentParam: null, spokenChar: 0, title: S().narration.title } });
      await speak(line, token);
      if (token !== runToken) break;
    }
  } finally {
    liveBusy = false;
    if (S().narration.phase === "live") S().set({ narration: { ...S().narration, phase: "done", text: "" } });
  }
}
