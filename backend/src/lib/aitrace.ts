"use client";
// AI trace: records every call the host makes to an AI-backed route — which task, which provider/model
// actually answered (read from the real response, never guessed), duration and outcome — for the
// X-Ray "Models at work" view. Installed once by wrapping window.fetch; responses are cloned, not consumed.
import { create } from "zustand";

export interface AICall {
  id: number;
  task: string;
  detail?: string;
  route: string;
  model?: string;
  provider?: string;
  status: "running" | "ok" | "error";
  started: number;
  ms?: number;
  note?: string;
}

export const useAITrace = create<{ calls: AICall[] }>(() => ({ calls: [] }));

const ROUTES: Record<string, (b: any) => [string, string?]> = {
  generate: (b) => [b?.mode === "sketch" ? "Build app from your sketch/image" : b?.mode === "equation" ? "Build app from your equation" : "Plan the science + write the simulation code", b?.prompt ? String(b.prompt).slice(0, 90) : undefined],
  mutate: (b) => ["Mutate the running app in place", b?.request],
  repair: (b) => ["Self-repair a runtime error", b?.error?.message],
  professor: (b) => [b?.mode === "predict" ? "Professor checks your prediction" : "Professor explains / reacts", lastUser(b?.messages)],
  scientist: (b) => [b?.phase === "plan" ? "AI Scientist designs an experiment" : "AI Scientist concludes from real data", b?.goal],
  vision: (b) => ["Read your sketch / image", b?.hint],
  quiz: (b) => [b?.phase === "report" ? "Write your learning report" : "Write the topic quiz", b?.topic?.title],
  translate: (b) => ["Translate narration", `${b?.texts?.length ?? 0} line(s) → ${b?.lang}`],
  tts: (b) => ["Speak narration (voice)", b?.text ? String(b.text).slice(0, 70) : undefined],
  transcribe: (b) => ["Transcribe your voice", b?.lang],
  suggest: () => ["Propose new situations to try"],
};

function lastUser(m: any): string | undefined {
  if (!Array.isArray(m)) return;
  for (let i = m.length - 1; i >= 0; i--) if (m[i]?.role === "user") return String(m[i].content ?? "").slice(0, 90);
}

let seq = 0;
const update = (id: number, patch: Partial<AICall>) =>
  useAITrace.setState((s) => ({ calls: s.calls.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));

const providerOf = (model?: string) => (model?.includes("/") ? model.split("/")[0] : undefined);

function install() {
  if (typeof window === "undefined" || (window as any).__aiTrace) return;
  (window as any).__aiTrace = true;
  const orig = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const m = url.match(/\/api\/([a-z-]+)/);
    const describe = m && ROUTES[m[1]];
    if (!describe || (init?.method ?? "GET").toUpperCase() !== "POST") return orig(input, init);
    let body: any = null;
    try { body = typeof init?.body === "string" ? JSON.parse(init.body) : null; } catch {}
    const [task, detail] = describe(body);
    const id = ++seq;
    const started = Date.now();
    useAITrace.setState((s) => ({ calls: [...s.calls.slice(-199), { id, task, detail, route: m![1], status: "running", started }] }));
    let res: Response;
    try { res = await orig(input, init); }
    catch (e: any) { update(id, { status: "error", ms: Date.now() - started, note: e?.name === "TimeoutError" ? "timed out" : "network error" }); throw e; }
    const tts = res.headers.get("x-tts-model");
    const headerModel = res.headers.get("x-ai-model") ?? (tts ? `gemini/${tts}` : undefined);
    const ct = res.headers.get("content-type") ?? "";
    const clone = res.clone();
    (async () => {
      try {
        if (!res.ok) {
          const j = await clone.json().catch(() => ({}));
          update(id, { status: "error", ms: Date.now() - started, note: j.error === "missing-config" ? `missing ${(j.missing ?? []).join(", ")}` : j.error === "tts-cooldown" ? "voice quota cooling down → browser voice" : `HTTP ${res.status}`, model: headerModel, provider: providerOf(headerModel) });
        } else if (ct.includes("json")) {
          const j = await clone.json().catch(() => ({}));
          const model = j.model ?? headerModel ?? (m![1] === "translate" && body?.lang === "en" ? "none (English)" : undefined);
          update(id, { status: "ok", ms: Date.now() - started, model, provider: providerOf(model) });
        } else if (ct.startsWith("text/plain")) {
          // framed stream: first line "@@MODEL id"; finished when the stream ends
          const reader = clone.body!.getReader();
          const dec = new TextDecoder();
          let head = "", got = false, err: string | undefined;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!got || !err) {
              head += dec.decode(value, { stream: true });
              const mm = head.match(/@@MODEL ([^\s\n]+)/);
              if (mm && !got) { got = true; update(id, { model: mm[1], provider: providerOf(mm[1]), note: /fallback after/.test(head.split("\n")[0]) ? "fell back from an earlier model" : undefined }); }
              const em = head.match(/@@ERROR ([^\n]*)/);
              if (em) err = em[1].slice(0, 120);
              if (head.length > 200000) head = head.slice(-2000);
            }
          }
          update(id, { status: err ? "error" : "ok", ms: Date.now() - started, ...(err ? { note: err } : {}) });
        } else {
          update(id, { status: "ok", ms: Date.now() - started, model: headerModel, provider: providerOf(headerModel) });
        }
      } catch { update(id, { status: "error", ms: Date.now() - started }); }
    })();
    return res;
  };
}

install();
