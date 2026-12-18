"use client";
// PhoenixRuntime host side: owns the sandboxed iframe, validates every message,
// correlates command acknowledgements and watches the heartbeat.
import { buildSrcdoc } from "./srcdoc";
import { COMMANDS, type Command, type CommandType, type Telemetry } from "../contracts";

const TELEMETRY_TYPES = new Set([
  "runtime-ready", "interactive", "state-changed", "object-selected", "measurement-updated", "boundary-reached",
  "invariant", "check", "dom-event", "runtime-error", "snapshot", "ack", "heartbeat", "module-mounted", "log", "asset-request", "narrate",
  "objects", "interaction", "hover", "layout",
]);
/** High-rate, latest-only commands: never acknowledged, so no promise/timer per frame. */
const FIRE_AND_FORGET = new Set(["pointer-move", "card-pose"]);
const MAX_MESSAGE_BYTES = 512 * 1024;
const rid = () => Math.random().toString(36).slice(2, 10);
let bundlePromise: Promise<string> | null = null;
let catalogPromise: Promise<any[]> | null = null;
/** Asset catalog: the ONLY files a sandbox may request (by id, never by URL). */
export function loadAssetCatalog() {
  catalogPromise ??= fetch("/assets/catalog.json").then((r) => (r.ok ? r.json() : [])).catch(() => []);
  return catalogPromise;
}
const MAX_ASSET_BYTES = 12 * 1024 * 1024;
/** The trusted runtime bundle is fetched once by the host and inlined into every sandbox. */
export function loadRuntimeBundle() {
  bundlePromise ??= fetch("/runtime/bundle.js").then((r) => { if (!r.ok) throw new Error("runtime bundle missing — run npm run predev"); return r.text(); });
  return bundlePromise;
}

export class RuntimeHost {
  iframe: HTMLIFrameElement | null = null;
  instanceId = "";
  ready = false;
  lastBeat = 0;
  private readyWaiters: (() => void)[] = [];
  private pending = new Map<string, { resolve: (v: any) => void; reject: (e: Error) => void; timer: any }>();
  private listeners = new Set<(t: Telemetry) => void>();
  private watchdog: any = null;
  private heartbeatFailed = false;

  constructor(private container: HTMLElement, public sessionId: string) {
    window.addEventListener("message", this.onMessage);
    this.create().catch(() => {}); // readiness is awaited by whoever mounts; a timeout here is not fatal
    this.watchdog = setInterval(() => {
      if (this.ready && !this.heartbeatFailed && Date.now() - this.lastBeat > 5000 && document.visibilityState === "visible") {
        this.heartbeatFailed = true;
        this.dispatch({ __lab: 1, type: "runtime-error", eventId: "hb-" + rid(), sessionId: this.sessionId, instanceId: this.instanceId, simId: "", revision: 0, ts: Date.now(), origin: "runtime", payload: { message: "Sandbox heartbeat lost for >5 s (runaway computation or frozen main thread)", stage: "heartbeat" } });
      }
    }, 1000);
  }

  create() {
    this.destroyFrame();
    this.instanceId = "i-" + rid();
    this.ready = false;
    this.heartbeatFailed = false;
    const f = document.createElement("iframe");
    f.setAttribute("sandbox", "allow-scripts"); // NEVER allow-same-origin
    f.setAttribute("title", "Axiom scientific sandbox");
    f.setAttribute("referrerpolicy", "no-referrer");
    f.setAttribute("allow", "");
    // same color-scheme on both sides, otherwise Chrome paints an opaque backdrop behind the frame and AR loses the camera
    f.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:#07090F;color-scheme:light";
    if (this.transparent) f.style.background = "transparent";
    this.container.appendChild(f);
    this.iframe = f;
    const instance = this.instanceId;
    loadRuntimeBundle().then((bundle) => {
      if (this.iframe === f && this.instanceId === instance) f.srcdoc = buildSrcdoc({ origin: window.location.origin, sessionId: this.sessionId, instanceId: instance, bundle, theme: document.documentElement.classList.contains("light") ? "light" : "dark" });
    });
    return this.whenReady();
  }

  whenReady(timeoutMs = 15000) {
    if (this.ready) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("sandbox runtime did not become ready")), timeoutMs);
      this.readyWaiters.push(() => { clearTimeout(t); resolve(); });
    });
  }

  on(fn: (t: Telemetry) => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  send(cmd: CommandType, args?: any, timeoutMs = 10000, transfer: Transferable[] = []): Promise<any> {
    if (!COMMANDS.includes(cmd)) return Promise.reject(new Error("command not allowlisted: " + cmd));
    const win = this.iframe?.contentWindow;
    if (!win) return Promise.reject(new Error("sandbox not mounted"));
    const c: Command = { __lab: 1, cmd, cmdId: "c-" + rid(), sessionId: this.sessionId, args };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(c.cmdId); reject(new Error(`command ${cmd} timed out`)); }, timeoutMs);
      this.pending.set(c.cmdId, { resolve, reject, timer });
      win.postMessage(c, "*", transfer); // opaque-origin sandbox: "*" is the only valid target; the iframe validates source+session
    });
  }

  /** Fire-and-forget for coalesced pointer/pose frames (allowlisted; bounded payload). */
  post(cmd: CommandType, args?: any) {
    if (!FIRE_AND_FORGET.has(cmd) || !COMMANDS.includes(cmd)) return false;
    const win = this.iframe?.contentWindow;
    if (!win || !this.ready) return false;
    const c: Command = { __lab: 1, cmd, cmdId: "f-" + rid(), sessionId: this.sessionId, args };
    win.postMessage(c, "*");
    return true;
  }

  /** Transparent sandbox document (printed-card AR overlays the camera preview). */
  private transparent = false;
  setTransparent(on: boolean) { this.transparent = on; if (this.iframe) this.iframe.style.background = on ? "transparent" : "#07090F"; }

  private onMessage = (e: MessageEvent) => {
    if (!this.iframe || e.source !== this.iframe.contentWindow) return; // only our sandbox window
    if (e.origin !== "null") return; // sandboxed srcdoc without allow-same-origin
    const d = e.data as Telemetry;
    if (!d || typeof d !== "object" || d.__lab !== 1 || d.sessionId !== this.sessionId || d.instanceId !== this.instanceId) return;
    if (!TELEMETRY_TYPES.has(d.type)) return;
    try { if (JSON.stringify(d).length > MAX_MESSAGE_BYTES) return; } catch { return; }
    if (d.type === "heartbeat") { this.lastBeat = Date.now(); this.heartbeatFailed = false; }
    if (d.type === "asset-request") void this.serveAsset(String(d.key ?? ""), String(d.payload?.reqId ?? ""));
    if (d.type === "runtime-ready") {
      this.ready = true; this.lastBeat = Date.now();
      const w = this.readyWaiters; this.readyWaiters = []; w.forEach((f) => f());
    }
    if (d.type === "ack") {
      const id = d.payload?.cmdId; const p = id && this.pending.get(id);
      if (p) { clearTimeout(p.timer); this.pending.delete(id); d.payload.ok ? p.resolve(d.payload.result) : p.reject(new Error(String(d.payload.result ?? "command failed"))); }
    }
    this.dispatch(d);
  };

  private async serveAsset(id: string, reqId: string) {
    if (!/^[\w.-]{1,64}$/.test(id) || !/^a\d{1,6}$/.test(reqId)) return;
    const reply = (args: any, transfer: Transferable[] = []) => this.send("asset-data", { reqId, id, ...args }, 15000, transfer).catch(() => {});
    try {
      const catalog = await loadAssetCatalog();
      const norm = (s: string) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
      const n = norm(id);
      // exact id, else the closest catalog entry by id / name / tag (models sometimes paraphrase ids)
      const entry = catalog.find((a: any) => a.id === id)
        ?? catalog.find((a: any) => norm(a.id) === n || norm(a.name) === n)
        ?? (n.length >= 3 ? catalog.find((a: any) => n.includes(norm(a.id)) || norm(a.id).includes(n) || norm(a.name).includes(n)) : undefined);
      if (!entry) return reply({ error: `asset "${id}" is not in the catalog` });
      const r = await fetch(`/assets/${encodeURIComponent(entry.file).replace(/%2F/g, "/")}`);
      if (!r.ok) return reply({ error: `asset "${id}" unavailable (HTTP ${r.status})` });
      const buf = await r.arrayBuffer();
      if (buf.byteLength > MAX_ASSET_BYTES) return reply({ error: `asset "${id}" exceeds size limit` });
      await reply({ format: entry.format, data: buf, tags: entry.tags, license: entry.license, attribution: entry.attribution, flows: entry.flows }, [buf]);
    } catch (e) {
      reply({ error: (e as Error).message });
    }
  }

  private dispatch(t: Telemetry) { this.listeners.forEach((fn) => { try { fn(t); } catch (err) { console.error(err); } }); }

  private destroyFrame() {
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error("sandbox recycled")); }
    this.pending.clear();
    if (this.iframe) { this.iframe.srcdoc = ""; this.iframe.remove(); this.iframe = null; }
  }

  dispose() {
    clearInterval(this.watchdog);
    window.removeEventListener("message", this.onMessage);
    this.destroyFrame();
    this.listeners.clear();
  }
}

let current: RuntimeHost | null = null;
export const runtimeHost = { get: () => current, set: (h: RuntimeHost | null) => { current = h; } };
