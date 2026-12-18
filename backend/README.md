# NeuroLab OS

**A self-evolving generative AI learning OS.** *Don't just learn the universe. Interact with it.*
HackKumbh 2026 · Problem ED-01 (Live-Mutating Generative UI Learning OS) · Pure software.

Type any STEM/CS concept (or sketch it, or write an equation). An AI compiles a **new, executable scientific micro-app** for it,
runs it in a **sandboxed iframe**, narrates it (voice + text), streams **exact telemetry** back on every interaction, **mutates it in place**
without losing state, **repairs itself** when generated code crashes, and **verifies** the maths independently.

## Quick start
```bash
npm install
cp .env.example .env.local      # set AI_API_KEY (Gemini key from aistudio.google.com)
npm run dev                     # predev builds the sandbox runtime bundle
# http://localhost:3000
```
Optional: `node scripts/fetch-assets.mjs` re-fetches the open-licensed 3D/molecule asset catalog (already in `public/assets`).

## What to try (demo script)
1. Home → *"Explain electromagnetic induction with a magnet moving through a copper coil"* → the Professor pop-up speaks an intro while the lab compiles (~10–14 s), then reveals it and walks through each parameter (the control grows + the 3D part pulses).
2. Drag a parameter to its **max** → exact `state-changed` + `boundary-reached` JSON (X-Ray) and an automatic Professor observation.
3. **Mutate world**: *"add a second coil with twice the turns and plot both EMFs"* → same iframe, same instance id, simulation continues.
4. X-Ray → **Chaos: inject code fault** → PhoenixRuntime captures the real error, repairs, hot-swaps, verifies.
5. **AI Scientist** → bounded sweep with real samples → conclusion + plot.
6. **Equation** (MathLive) and **Sketch** (Excalidraw → vision) inputs; **Light/Dark** toggle; **Explain** replays the narration.
7. **Language** picker (English, हिन्दी, मराठी, বাংলা, తెలుగు, தமிழ், ગુજરાતી, اردو, ಕನ್ನಡ, ଓଡ଼ିଆ, മലയാളം, ਪੰਜਾਬੀ): narration, Professor and Scientist answer in it, spoken by a natural female voice (Gemini TTS) with word-by-word highlighting; Professor replies have **Read aloud**.

## Hands, dissection & cards (optional input)
Bottom-right of the viewport: **Hands** (webcam, opt-in), **Dissect**, **Move** (mouse drags objects), **Cards** (printed-card AR, see `AR_CARDS.md`).
- **Point** = hover highlight · **pinch** thumb + index = grab · **move** = drag · **open** = release. Each hand holds its own object.
- Two pinches (the second can be anywhere) on the held object: zoom (apart/together), rotate (turn), move — visual only, kept after release; if the object has a bound parameter (e.g. mass) the span changes that value instead.
- **Dissect**: pinch a part and pull it out; it stays where released even if the lab animates its parts (user moves live in a presentation layer re-applied after `lab.loop`). Two hands on a part = zoom/rotate it. Explode via the Inspector slider. Inspector → part list, Isolate, Show all, Focus, Explain, Explode slider, Reassemble, Undo, Reset (exact original transforms).
- Generated labs bind gestures to science through `META.interactions` + `lab.interact` (drag a pendulum bob, two carts on a spring, a piston → volume…). No topic templates.
- Camera frames and landmarks stay in the browser (MediaPipe in a worker); only cursor coordinates reach the sandbox. Off/leaving the lab stops every camera track. Mouse, touch and keyboard controls always work.
- Hand model + WASM are bundled under `public/vendor/mediapipe/` (re-download: `node scripts/fetch-mediapipe.mjs`).
- Tests: `npm test` (frame parser + gesture engine) · `node tests/hands.e2e.mjs` with `npm run dev` running (dev fixtures + synthetic pointer input; not a webcam result).

## Architecture
| Boundary | Where | Role |
|---|---|---|
| Host UI | `src/components`, `src/lib/{store,orchestrator,narrator}.ts` | workspace, Professor, Scientist, X-Ray, narration, validation |
| Orchestrator (server) | `src/app/api/*`, `src/lib/server/*` | Gemini via AI SDK; fallback chain + first-token deadline; prompts; asset catalog |
| Sandbox runtime | `runtime-src/kernel.js` → `public/runtime/bundle.js` (inlined in `srcdoc`) | three.js + math.js toolkit, params/state/plots, NeuralBridge, MorphEngine hot-swap, ProofEngine, asset loaders |

Contract: `src/lib/contracts.ts`. Generation protocol: `@@MODEL / @@META / @@CODE / @@END` (validated before execution; partial code never runs).

**Security:** `sandbox="allow-scripts"` (never `allow-same-origin`), CSP `connect-src 'none'`, fetch/XHR/WebSocket removed, messages validated by
source window + opaque origin + session + instance id + type allowlist + size. Assets are requested **by catalog id only**; the host fetches and transfers bytes.

**Geometry:** procedural toolkit (lathe, extrude, rounded boxes, helices, gears, RK4 streamlines, vector fields, parametric surfaces, GPU particles)
+ 26 Particle-Specimen-Atlas point clouds + 24 open-licensed assets (NASA spacecraft/planets, BodyParts3D organs, RCSB PDB molecules).
No simulation templates: assets are geometry only; all physics, controls and narration are generated per prompt.

## Model routing (`.env.local`)
`gemini-3.1-flash-lite` for generation, Professor, repair and sketch vision (~10–14 s to interactive); `gemini-3.8-flash` as fallback on 503/429/404/timeouts. Narration voice: Gemini TTS (`AI_TTS_MODELS`, voice `Sulafat`).

## Docs
`CLAUDE.md` (engineering notes) · `PROGRESS.md` (status + evidence) · `REUSE_MAP.md` · `THIRD_PARTY_NOTICES.md`

## Known limitations
- An iframe cannot hard-limit CPU/memory; a heartbeat watchdog recycles a frozen sandbox and restores a snapshot.
- Generated-code quality varies with the model; one automatic repair pass per revision (manual "Repair again" available).
- Voice: Gemini TTS (all 12 languages returned audio in testing; pronunciation not human-reviewed). Word highlighting is estimated from audio progress (TTS returns no word timings). Falls back to the browser voice / text-only.
- Official `eval_ui_bench.json` evaluation pending dataset release.
