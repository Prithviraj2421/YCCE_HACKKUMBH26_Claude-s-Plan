# PROGRESS — NeuroLab OS

_Last update: 2026-12-18 13:40 IST_

## Verified with evidence (live Gemini, dev server, browser)
- **A — Generation:** unseen "electromagnetic induction" → *Faraday's Induction Lab* (copper helix coil, magnet, EMF plot); TTI 13.1 s; first token 5.9 s.
  Unseen "PID drone hover" → working PID lab.
- **B — Bidirectional loop:** windGust 2→10 N emitted `state-changed` + `boundary-reached` (eventId, simId, revision, prev/value, unit, range, boundary=max, measurements);
  Professor auto-reacted with exact values, no typed message. Professor `set_param` action executed.
- **C — In-place mutation:** "add P-only ghost drone + plot both" → replace mode, same iframe + instance id, sim time continued, all params kept, new measurement.
- **D — Self-repair:** injected ReferenceError → captured (frame) → repaired + verified in 10.1 s, same instance, params kept.
- ProofEngine: pendulum fixture period vs 2π√(L/g) = 0.21 % (host Math.js).
- Model fallback chain + 20 s first-token deadline (Gemini 3.8 returned 503 / 80–160 s under load).

## Update 2026-12-18 ~16:30 IST — geometry, narration, theme
- **Geometry quality:** kernel toolkit + lathe/extrude/roundedBox/capsule/cylinder/sphere/torus, RK4 `streamlines`, instanced `vectorField`, soft shadows,
  new PBR materials (tissue, bone, blood, membrane, carbon, chrome…). Glass `transmission` removed → frame 126 ms → 4 ms.
- **Hybrid assets:** 26 Atlas specimens (`lab.asset('specimen:…')`), 24-file open-licensed catalog (NASA GLB+textures, BodyParts3D STL, RCSB PDB),
  host-served by id over the bridge; Draco→meshopt; PDB inferred bonds. Verified: ISS/kidney/Earth/1BNA all load (3.5 ms frame).
  Live: "Hubble orbiting Earth" → model chose `earth` + `hubble` assets; period 95.3 min @ 540 km (real ≈ 95 min); TTI 11.6 s.
- **Narration:** pop-up on submit, spoken+text intro from META (starts ~8 s, hides code generation), closes when interactive, per-parameter
  walkthrough (control scales + amber ring, 3D target pulses), Skip/Mute/Explain-again. Professor waits until narration ends.
- **Theme:** dark/light toggle (host CSS vars + sandbox scene/plots/labels via `theme` command, no reload), persisted.
- **Scientist:** samples by simulation time, flags unsettled/stale trials, excludes them; restore emits telemetry. Pendulum sweep T∝√L verified.
- **Validation:** static contract check (declared measurements reported, params read) shown in Proof tab.
- Kernel fallback ticker keeps sim/measurements advancing when rAF is suspended (hidden tab, headless).

## Update 2026-12-18 evening — voice, languages, fixes
- **Voice:** Gemini TTS (`/api/tts`, female "Sulafat", fallback models + browser female voice). Probed 12 languages: en, hi, mr, bn, te, ta, gu, ur, kn, or, ml, pa → all returned audio (2.5–5 s; ml once 17 s). Style cue removed (lite TTS read it aloud).
- **Multilingual:** language picker (home + top bar + preferences). Narration generated directly in the chosen language; Professor & Scientist answer in it; switching mid-narration translates (`/api/translate`). Verified Hindi end-to-end with audio-synced word highlight.
- **Inspector fixed:** 2D overlays were swallowing clicks → click-through over 3D; unregistered parts auto-registered (humanized names); live properties every 0.5 s.
- **Particles on light theme:** normal blending + deepened colours in light mode (additive glow invisible on white).
- **Model-not-showing:** auto-fit camera/clipping/fog on first mount (unless user moved camera), Fit-view button, asset fallback chain (fuzzy catalog → specimen alias → labelled placeholder).
- **Representation policy** in prompt: particles for living/flowing systems (heart, brain, lungs, galaxies, plasma…), solid meshes for rigid objects/solid organs, PDB for molecules, hybrid encouraged. Heart example → model chose `specimen:heartSchematic`, CO 5.25 L/min.
- **De-slop:** no model/provider/API-key text in the learner UI (X-Ray keeps technical detail); plain-language system messages; full labels in the control deck.
- **ProofEngine:** "not measured yet" and "condition not met" are neutral (no false FAILs).

- **Organ meshes:** BodyParts3D 4.0 heart3d (17 named parts), brain3d (21), lungs3d (13), skull (22), eye3d (7); 0.24–0.75 MB each, meshopt; all load via the bridge (6 organs on screen: 8.4 ms frame). Catalog: 29 assets, 17 MB. Particle heart stays default for blood flow.

## Model routing (env)
generation/reasoning/repair: `gemini-3.1-flash-lite` (≈14 s full code); vision: `gemini-3.8-flash`; fallbacks: flash-lite-latest, 3.5-flash-lite, 3.8-flash.

## Next
1. Verify Scientist, Sketch-to-Lab (vision), Equation-to-Universe, X-Ray UI in browser.
2. Production build (`npm run build`), README, REUSE_MAP, THIRD_PARTY_NOTICES.
3. Playwright eval runner for `eval_ui_bench.json` (official dataset pending) → EVAL_REPORT.md.

## Known limitations
- iframe cannot hard-limit CPU/memory; heartbeat watchdog recycles a frozen sandbox (repair on fresh iframe + snapshot).
- Git not installed on this machine → no commits yet.
- Generated-code quality varies with model; one repair pass per revision.
