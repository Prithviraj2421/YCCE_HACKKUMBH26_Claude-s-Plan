"use client";
// Printed-card AR (separate, lazy-loaded, off by default). MindAR multi-target tracking runs on the
// host on the shared camera; only compact 4×4 camera-space poses enter the sandbox, where bound
// objects follow through the same capture path as hands (explicit attach / release).
import { acquireCamera, releaseCamera, cameraVideo } from "../hands/camera";
import { runtimeHost } from "../runtime/host";
import { cardEdge } from "../hands/input";
import { useLab } from "../store";

const MIND_URL = "/vendor/mindar/cards.mind";
const LIB_URL = "/vendor/mindar/mindar-image.prod.js";
let controller: any = null;
let running = false;
let raf = 0;
let seq = 0;
const poses: (number[] | null)[] = [null, null];
let post: number[][] = [];

// column-major 4×4 multiply (same layout as THREE.Matrix4.elements)
function mul(a: number[], b: number[]) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
/** Same post-transform MindAR's three.js wrapper applies: unit object → marker-sized, centred on the card. */
function postMatrix(w: number, h: number) {
  return [w, 0, 0, 0, 0, w, 0, 0, 0, 0, w, 0, w / 2, w / 2 + (h - w) / 2, 0, 1];
}
function fovFor(video: HTMLVideoElement, view: DOMRect, proj: number[]) {
  const s = Math.max(view.width / video.videoWidth, view.height / video.videoHeight); // object-fit: cover
  const vh = video.videoHeight * s;
  return (2 * Math.atan((1 / proj[5]) * (view.height / vh)) * 180) / Math.PI;
}
const importUrl = new Function("u", "return import(u)") as (u: string) => Promise<any>; // keep the 2 MB tracker out of the app bundle

export async function startCards(viewEl: HTMLElement) {
  const set = useLab.getState().set;
  if (running) return;
  running = true;
  set({ ar: { ...useLab.getState().ar, status: "starting", error: null } });
  try {
    const head = await fetch(MIND_URL, { method: "HEAD" }).catch(() => null);
    if (!head?.ok) throw new Error("Card targets (cards.mind) are missing — see AR_CARDS.md.");
    const video = await acquireCamera();
    if (!running) { releaseCamera(); return; }
    const lib = await importUrl(LIB_URL);
    const Controller = lib.Controller ?? (window as any).MINDAR?.IMAGE?.Controller;
    controller = new Controller({ inputWidth: video.videoWidth, inputHeight: video.videoHeight, maxTrack: 2, filterMinCF: 0.001, filterBeta: 1000, missTolerance: 5, warmupTolerance: 5,
      onUpdate: (d: any) => {
        if (d.type !== "updateMatrix" || !(d.targetIndex === 0 || d.targetIndex === 1)) return;
        poses[d.targetIndex] = d.worldMatrix ? mul(d.worldMatrix, post[d.targetIndex] ?? postMatrix(1, 1)) : null;
      } });
    const { dimensions } = await controller.addImageTargets(MIND_URL);
    post = dimensions.map(([w, h]: [number, number]) => postMatrix(w, h));
    controller.dummyRun(video);
    const proj = controller.getProjectionMatrix();
    const h = runtimeHost.get();
    if (!h) throw new Error("No experiment is running.");
    h.setTransparent(true);
    const r = viewEl.getBoundingClientRect();
    const res = await h.send("ar", { on: true, unit: (dimensions[0]?.[0] ?? 1) * 0.35, fov: fovFor(video, r, proj), near: 10, far: 100000 });
    if (!res?.on) throw new Error(res?.reason ?? "This experiment cannot show AR.");
    controller.processVideo(video);
    const loop = () => {
      if (!running) return;
      raf = requestAnimationFrame(loop);
      runtimeHost.get()?.post("card-pose", { seq: ++seq, poses: poses.map((m, card) => ({ card, m })) });
      const st = useLab.getState().ar;
      const vis: [boolean, boolean] = [!!poses[0], !!poses[1]];
      if (vis[0] !== st.cards[0] || vis[1] !== st.cards[1]) useLab.getState().set({ ar: { ...st, cards: vis } });
    };
    loop();
    set({ ar: { ...useLab.getState().ar, status: "on", error: null } });
  } catch (e) {
    await stopCards();
    set({ ar: { ...useLab.getState().ar, status: "error", error: (e as Error).message } });
  }
}

export async function stopCards() {
  const was = running;
  running = false;
  cancelAnimationFrame(raf);
  try { controller?.stopProcessVideo?.(); controller?.dispose?.(); } catch {}
  controller = null;
  poses[0] = poses[1] = null;
  const h = runtimeHost.get();
  await h?.send("ar", { on: false }).catch(() => {});
  h?.setTransparent(false);
  if (was) releaseCamera();
  const st = useLab.getState().ar;
  useLab.getState().set({ ar: { ...st, status: "off", error: null, cards: [false, false], attached: [false, false] } });
}

export async function bindCard(card: 0 | 1, objectId: string | null) {
  const st = useLab.getState().ar;
  useLab.getState().set({ ar: { ...st, binds: { ...st.binds, [card]: objectId } } });
  await runtimeHost.get()?.send("ar", { bind: { [card]: objectId } }).catch(() => {});
}
export async function attachCard(card: 0 | 1, on: boolean) {
  const st = useLab.getState().ar;
  const target = st.binds[card];
  const r: any = on ? await cardEdge(card, "down", target ?? undefined) : await cardEdge(card, "up");
  const ok = !!r?.ok;
  const attached = [...st.attached] as [boolean, boolean];
  attached[card] = on && ok;
  useLab.getState().set({ ar: { ...useLab.getState().ar, attached, error: on && !ok ? `Card ${card + 1}: ${r?.reason ?? "could not attach"}` : null } });
}
export async function recenterCards() { await runtimeHost.get()?.send("ar", { recenter: true }).catch(() => {}); }
export function cardsVideo() { return cameraVideo(); }
