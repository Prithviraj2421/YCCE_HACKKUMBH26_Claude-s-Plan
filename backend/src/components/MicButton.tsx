"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Square, Loader2 } from "lucide-react";
import { useLab } from "@/lib/store";
import { langInfo } from "@/lib/i18n";

/**
 * Voice input: click to talk, click again (or 2 s of silence / 30 s max) to stop.
 * Records with MediaRecorder → /api/transcribe (Groq Whisper). Falls back to the browser's
 * own speech recognition if recording or the server transcription is unavailable.
 */
export function MicButton({ onText, className = "", size = "md" }: { onText: (text: string) => void; className?: string; size?: "sm" | "md" }) {
  const lang = useLab((s) => s.lang);
  const [state, setState] = useState<"idle" | "rec" | "busy">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const stopRef = useRef<() => void>(() => {});
  useEffect(() => () => stopRef.current(), []);
  useEffect(() => { if (!err) return; const t = setTimeout(() => setErr(null), 4000); return () => clearTimeout(t); }, [err]);

  const browserFallback = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { setErr("Voice input isn't supported in this browser."); setState("idle"); return; }
    const r = new SR();
    r.lang = langInfo(lang).bcp47; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e: any) => { const t = e.results?.[0]?.[0]?.transcript; if (t) onText(t); };
    r.onerror = () => setErr("Didn't catch that — try again.");
    r.onend = () => setState("idle");
    stopRef.current = () => { try { r.stop(); } catch {} };
    setState("rec");
    r.start();
  };

  const start = async () => {
    setErr(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return browserFallback();
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { setErr("Microphone permission was blocked."); return; }
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    // silence detection + level meter
    const ac = new AudioContext();
    const an = ac.createAnalyser(); an.fftSize = 512;
    ac.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    let heard = false, quietSince = performance.now(), raf = 0;
    const t0 = performance.now();
    const loop = () => {
      an.getByteTimeDomainData(buf);
      let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      const lv = Math.min(1, peak / 50); setLevel(lv);
      const now = performance.now();
      if (lv > 0.18) { heard = true; quietSince = now; }
      if ((heard && now - quietSince > 2000) || now - t0 > 30000) { stop(); return; }
      raf = requestAnimationFrame(loop);
    };
    let stopped = false;
    const stop = () => {
      if (stopped) return; stopped = true;
      cancelAnimationFrame(raf);
      try { rec.state !== "inactive" && rec.stop(); } catch {}
      stream.getTracks().forEach((t) => t.stop());
      ac.close().catch(() => {});
      setLevel(0);
    };
    stopRef.current = stop;
    rec.onstop = async () => {
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
      if (blob.size < 1500) { setState("idle"); setErr("Didn't hear anything — try again."); return; }
      setState("busy");
      try {
        const fd = new FormData();
        fd.append("audio", blob, "speech." + (blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm"));
        fd.append("lang", lang);
        const r = await fetch("/api/transcribe", { method: "POST", body: fd, signal: AbortSignal.timeout(30000) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.message || "transcription failed");
        if (j.text) onText(j.text); else setErr("Didn't catch that — try again.");
        setState("idle");
      } catch {
        setState("idle");
        browserFallback();
      }
    };
    rec.start(250);
    setState("rec");
    raf = requestAnimationFrame(loop);
  };

  const dim = size === "sm" ? "size-8" : "size-10";
  return (
    <div className="relative">
      <button
        type="button"
        data-testid="mic"
        title={state === "rec" ? "Stop and transcribe" : "Speak instead of typing (Groq Whisper)"}
        onClick={() => (state === "rec" ? stopRef.current() : state === "idle" ? void start() : undefined)}
        className={`relative flex ${dim} shrink-0 items-center justify-center rounded-xl border transition ${state === "rec" ? "border-red-400/70 bg-red-500/15 text-red-300" : "border-line text-slate2 hover:border-cyan hover:text-cyan"} ${className}`}
      >
        {state === "rec" && <span className="absolute inset-0 rounded-xl bg-red-500/20" style={{ transform: `scale(${1 + level * 0.35})`, transition: "transform 80ms" }} />}
        {state === "busy" ? <Loader2 className="size-4 animate-spin" /> : state === "rec" ? <Square className="relative size-3.5 fill-current" /> : <Mic className="size-4" />}
      </button>
      {err && <div className="absolute bottom-full right-0 mb-1 whitespace-nowrap rounded bg-panel px-2 py-1 text-[10px] text-amber shadow">{err}</div>}
    </div>
  );
}
