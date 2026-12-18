"use client";
// Single camera owner for hand tracking and printed-card AR. Ref-counted: the camera is only
// requested after an explicit opt-in and every track stops when the last user releases it.
let stream: MediaStream | null = null;
let video: HTMLVideoElement | null = null;
let users = 0;
let starting: Promise<HTMLVideoElement> | null = null;

export function cameraAllowed() {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && (window.isSecureContext || location.hostname === "localhost" || location.hostname === "127.0.0.1");
}

export async function acquireCamera(): Promise<HTMLVideoElement> {
  if (!cameraAllowed()) throw new Error("Camera needs localhost or HTTPS in a browser that supports it.");
  users++;
  if (video && stream) return video;
  starting ??= (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 }, facingMode: "user" }, audio: false });
    } catch (e) {
      const n = (e as DOMException)?.name;
      throw new Error(n === "NotAllowedError" ? "Camera permission was denied." : n === "NotFoundError" ? "No camera was found." : n === "NotReadableError" ? "The camera is in use by another app." : `Camera unavailable (${(e as Error).message}).`);
    }
    const v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.autoplay = true; v.srcObject = stream;
    await v.play().catch(() => {});
    if (!v.videoWidth) await new Promise((r) => v.addEventListener("loadeddata", r, { once: true }));
    video = v;
    return v;
  })();
  try { return await starting; } catch (e) { users = Math.max(0, users - 1); release(true); throw e; } finally { starting = null; }
}

export function releaseCamera() { users = Math.max(0, users - 1); if (!users) release(true); }

function release(force: boolean) {
  if (!force && users) return;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  if (video) { video.srcObject = null; video = null; }
}

export function cameraVideo() { return video; }
export function cameraActive() { return !!stream && stream.getTracks().some((t) => t.readyState === "live"); }
/** Emergency stop (navigation / unmount): stop every track regardless of users. */
export function stopCamera() { users = 0; release(true); }
