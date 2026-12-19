# DrishyaOS

**Turn any STEM question into a live, interactive lab in about 14 seconds.**

HackKumbh 2026 · Problem ED-01 — *Live-Mutating Generative UI Learning OS*

You type a topic, speak it, upload a photo, draw a sketch or write an equation. DrishyaOS has an AI write a **brand-new interactive simulation** for it, runs that code safely in a sandbox, explains it out loud, changes it while it runs, and repairs itself if the generated code breaks. There are no pre-built topic templates: every lab is generated from scratch.

---

## Contents

- [What it does](#what-it-does)
- [Repository layout](#repository-layout)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [How it works](#how-it-works)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Evaluation](#evaluation)
- [Prompts to try](#prompts-to-try)
- [Security and privacy](#security-and-privacy)
- [Known limitations](#known-limitations)
- [Credits](#credits)

---

## What it does

| Problem outcome (ED-01) | How DrishyaOS does it |
|---|---|
| Generate a new interactive app for any topic, with no templates | Gemini plans the scene and writes fresh code for every prompt |
| Stream generation live | The plan and code stream to the screen; the app mounts by itself |
| Two-way loop between the app and the AI | Every slider move sends exact before/after values; the AI tutor reacts with those numbers |
| Change the running app without losing state | New graphs, situations and parameters hot-swap the code; time, sliders and camera are kept |
| Self-repair | Runtime errors are caught, patched by the AI and hot-swapped with state restored |
| Pick the clearest representation | The AI chooses 3D, 2D, particles or plots per topic; organs are always solid 3D models |
| Scientific correctness checks | Per-app checks, a NaN/∞ guard, and independent Math.js verification |
| Safe execution | Sandboxed iframe (scripts only, no network); API keys never leave the server |

---

## Repository layout

```
.
├── backend/    Next.js app: the DrishyaOS studio (UI + API routes + sandbox runtime)
└── frontend/   Vite landing page; its "Enter the Learning Studio" button opens the studio
```

---

## Quick start

Requirements: **Node.js 20+** and a free **Gemini API key** (aistudio.google.com). A free **Groq API key** (console.groq.com) is strongly recommended.

### 1. Studio (backend)

```bash
cd backend
npm install
cp .env.example .env.local     # then add AI_API_KEY and GROQ_API_KEY
npm run dev                    # http://localhost:3000
```

`npm run dev` first runs `scripts/vendor.mjs`, which builds the sandbox runtime bundle and downloads the MediaPipe hand-tracking files used by HoloLab.

### 2. Landing page (frontend)

```bash
cd frontend
npm install
npm run dev                    # http://localhost:5173
```

The landing page links to the studio at `http://localhost:3000` by default. To change it, set `VITE_STUDIO_URL` in `frontend/.env.local`.

### Optional: 3D model library

The anatomical model library (`backend/public/assets/lib`, about 44 MB) is **not in git**. Without it, the AI builds those objects procedurally, so everything still works. To download it:

```bash
cd backend
node scripts/library.mjs pick
node scripts/library.mjs fetch
```

---

## Environment variables

All keys live in `backend/.env.local`, which is git-ignored. Never commit real keys.

| Variable | Required | Purpose |
|---|---|---|
| `AI_API_KEY` | **Yes** | Gemini key: writes, edits and repairs the simulations; narration voice |
| `GROQ_API_KEY` | Recommended | Tutor, AI Scientist, quiz, report, translation, situations, image reading, voice input |
| `AI_GENERATION_MODEL` | No | Default `gemini-3.1-flash-lite` |
| `AI_FALLBACK_MODELS` | No | Tried in order if the main model fails or is rate-limited |
| `AI_OFFLOAD_REASONING` | No | Default `groq:openai/gpt-oss-120b`: runs the tutor on Groq to save Gemini quota |
| `AI_OFFLOAD_VISION` | No | Default `groq:qwen/qwen3.8-27b`: image and sketch reading |
| `AI_TTS_MODELS`, `AI_TTS_VOICE` | No | Gemini voice; falls back to the browser voice |
| `GROQ_STT_MODELS` | No | Whisper models for voice input |

See `backend/.env.example` for the full list.

---

## How it works

```
 You ask ──► Gemini writes plan + code ──► Sandbox runs it (3D / 2D / particles)
   ▲                                              │
   │                                              ▼  exact readings on every change
 Lab changes in place ◄── AI tutor explains ◄── Live telemetry
                                                  │
                         crash? ──► Self-repair ──┘ (state restored)
```

1. **Generate.** The server streams a framed response from Gemini: `@@META` (title, parameters, measurements, narration, checks), then `@@CODE` (the app body), then `@@END`. Nothing runs until the code is complete and validated.
2. **Run.** The code runs in a sandboxed iframe on top of our runtime kernel (three.js, Math.js and a toolkit for parameters, plots, measurements, springs, coils, flows and labels).
3. **Talk back.** The sandbox streams validated telemetry to the host. The tutor, quiz and checks use the real values.
4. **Mutate.** "Add a graph", a situation or a new parameter sends the running state to the AI, which returns new code that is hot-swapped without reloading.
5. **Repair.** Any compile, init, frame or async error, or a missed heartbeat, triggers an automatic repair and hot swap with the previous state restored.

---

## Features

### Core (MVP)

| Feature | What it does |
|---|---|
| Prompt to live lab | Type any STEM concept and get a new working simulation |
| Sandboxed runtime | AI code runs isolated, with a toolkit for 3D, 2D, plots and measurements |
| Parameters and telemetry | Sliders change the simulation; exact values stream back |
| AI Professor | Answers questions and reacts to slider changes using the live numbers |
| Mutate in place | Add graphs or objects while the simulation keeps running |
| Self-repair | Crashes are fixed automatically |
| Correctness checks | Each lab carries scientific checks shown as pass, fail or not yet measured |
| AI X-Ray | Generated code, events, repairs, and which model did each task |

### Extras

| Feature | What it does |
|---|---|
| Voice narration | Spoken intro while the lab builds, then a walkthrough of each control |
| 12 Indian languages | Narration, tutor and quiz in Hindi, Marathi, Bengali, Tamil, Telugu and more |
| Live step explanations | Algorithms such as quicksort pause and explain each step aloud |
| Quiz and learning report | 5 questions after a lesson, then a report on strengths and what to improve (Groq only) |
| HoloLab | Webcam hand control: pinch to rotate, two hands to zoom, cut, explode and pull out parts |
| Part labels and reassembly | Named parts with decluttered labels; parts animate back into place |
| Blood and air flow | Particles follow the textbook route through named chambers and valves |
| Medical 3D library | NIH 3D anatomical models and Servier illustrations, with procedural fallback |
| Situations (what-ifs) | e.g. "smoking 20 a day" or "high altitude": the model and readings change |
| Add your own parameter | The AI wires it in, or explains honestly why it has no effect |
| Many inputs | Voice (Whisper), photo/image, hand sketch, equations with log, ln and √ |
| AI Scientist | Runs a small experiment sweep on the live lab and concludes with a plot |
| Gemini quota saving | Tutor, quiz, vision and translation run on free Groq models |

---

## Tech stack

| Layer | Technologies |
|---|---|
| Landing page | React 19, Vite 8, TypeScript, Tailwind CSS 4, three.js + React Three Fiber + Drei, Motion, Lenis |
| Studio UI | Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4, shadcn / Base UI, Zustand, Motion, React Resizable Panels, Lucide, MathLive, KaTeX, Excalidraw, Zod |
| Sandbox runtime | Sandboxed iframe, three.js r187, Math.js, custom kernel (`backend/runtime-src/kernel.js`) bundled with esbuild |
| AI | Vercel AI SDK v7 · Gemini `gemini-3.1-flash-lite` (code, mutation, repair, TTS) · Groq `openai/gpt-oss-120b` (tutor, quiz, translation), `qwen/qwen3.8-27b` (vision), Whisper `large-v3-turbo` (speech) |
| Browser APIs | MediaPipe Hand Landmarker (local hand tracking), Web Speech API, MediaRecorder, getUserMedia |
| Assets | glTF-Transform (meshopt compression), NIH 3D, Servier Medical Art |
| Testing | Playwright (browser tests and evaluation), TypeScript typecheck |

---

## Evaluation

10 unseen prompts across physics, earth science, chemistry, biology, mathematics, computer science and engineering, each generated live and checked automatically (18 Dec 2026). Full method and per-topic results: [`backend/EVAL_RESULTS.md`](backend/EVAL_RESULTS.md).

| Metric | Result |
|---|---|
| Generated a working app | **10/10** |
| Worked without any repair | **9/10** |
| Self-repair success | **1/1** |
| Sliders that visibly change a reading | **27/29 (93%)** |
| Correctness checks passed | **16/19**, 0 failed (3 inconclusive) |
| Median time to a working app | **14.1 s** |
| Median time to first streamed output | **6.7 s** |

Reproduce (studio running, keys set):

```bash
cd backend
node tests/eval/eval-topics.mjs
```

---

## Prompts to try

- `Explain electromagnetic induction with a magnet moving through a copper coil`
- `Show blood circulation through the human heart with a heart rate control`
- `Vertical spring-mass oscillator with spring constant, mass and damping controls`
- `Visualize quicksort on 10 numbers with a speed control`
- `PID controller regulating a car's speed with Kp, Ki, Kd sliders`
- Equation mode: `z = sin(a x) cos(b y)`
- Then try **Situations**, **+ Add parameter**, **HoloLab** (✋), **Quiz**, and **AI X-Ray → Inject fault**.

---

## Security and privacy

- Generated code runs only in an iframe with `sandbox="allow-scripts"` (never `allow-same-origin`) and CSP `connect-src 'none'`.
- Messages are validated by source window, opaque origin, session and instance id, type allowlist and size.
- API keys stay on the server. Assets are requested by catalog id only; the host fetches and transfers the bytes.
- Hand tracking runs locally; camera video never leaves the device.

---

## Known limitations

- Generated quality depends on the model; occasionally a slider has little effect (2 of 29 in our evaluation).
- HoloLab is desktop only; phone AR and WebXR are future work.
- Free-tier API quotas are small; the app falls back to other models and the browser voice when limits are hit.
- An iframe can't hard-limit CPU or memory; a heartbeat watchdog recycles a frozen sandbox and restores state.

---

## Credits

Third-party libraries and assets: see [`backend/THIRD_PARTY_NOTICES.md`](backend/THIRD_PARTY_NOTICES.md) and [`backend/LIBRARY_CREDITS.md`](backend/LIBRARY_CREDITS.md). Engineering notes: [`backend/CLAUDE.md`](backend/CLAUDE.md).
