# PROGRESS — NeuroLab OS

_Last update: 2026-12-19 00:20 IST_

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


## Update 2026-12-19 — universal hand interaction, dissection, flow schematic, printed-card AR
Evidence key: **[replay]** = dev fixture + synthetic pointer/landmark input through the real bridge (headless Chrome, SwiftShader) · **[fake-cam]** = Chrome fake camera device · **[live webcam] / [printed cards] / [live Gemini]** = not yet run (no camera, printer or Gemini access in the build workspace).

Implemented
- **Shared picking** `pickObject(ndc)` (kernel) for mouse, hands and cards: nearest registered object along the ray (unregistered glass in front does not block it), auto-registration on click/pinch only.
- **Part registry** from the actually loaded GLB nodes (source names kept despite GLTFLoader sanitising): `<instanceId>/<part>` per instance. `lab.part()` now exact-match first (no "left atrium" ↔ "wall of left atrium" collision).
- **Host hand tracking** (opt-in **Hands**): MediaPipe HandLandmarker 0.10.35 in a module worker (HoloPinch pattern) with main-thread fallback, 2 hands, 640×480, 20 Hz target, stale frames skipped, single in-flight inference; One Euro smoothing; pinch = thumb–index / palm width with 0.25/0.40 hysteresis + 2 stable frames; spatial track matching (never array order); cancel on loss / crossing / blur / tab hidden / Off / iframe recycle / remount; mirror once + object-fit-cover mapping. Model + WASM bundled in `public/vendor/mediapipe/`.
- **Bridge**: `pointer` (acked edges, ordered), `pointer-move` / `card-pose` (fire-and-forget, latest-only, one per rAF), stale revision + per-stroke sequence rejection, 1.5 s abandoned-grab timeout; new telemetry `objects`, `interaction`, `hover`; origins `gesture`, `card`.
- **Captures** (kernel): per-pointer independent grabs, grab offset kept, camera orbit locked while held, input applied **before `lab.loop`** and visual moves re-asserted after; two pinches on one object → bound `span`/`twist` parameter (×ratio for positive params, bounded additive otherwise, snapped, clamped, routed through `setParam` with ≤11 updates/s + exact final), segmented model → explode/reassemble, otherwise labelled **visual-only** scale/rotate.
- **META.interactions** (contracts + validation + prompts for generation/mutation/repair) and `lab.interact(id, {onGrab,onDrag,onRelease,onSpan})`, `lab.held(id)`; bindings reconciled after async registration and shown in the Inspector.
- **Dissect mode**: pull parts out (stay detached), Undo, Explode slider (damped, Human Atlas pattern), Reassemble/Reset to stored exact local transforms, Isolate / Show all, part list (keyboard accessible), Focus, Explain. Professor gets bounded real object ids; actions with stale/invented ids rejected; new actions `isolate`, `show_all`.
- **Printed-card AR** (opt-in **Cards**): MindAR prebuilt browser files vendored (no native `canvas` build), two printable targets + compiled `cards.mind` (`AR_CARDS.md`), shared camera owner, transparent sandbox over the unmirrored camera, MindAR projection → sandbox camera fov, card poses bound to any registered objects via the same capture path, explicit attach/release, pause on tracking loss, viewport restored on exit.
- Kernel fixes found by tests: a new experiment no longer inherits `lab.state` from the previous one; pointer sequences reset per stroke/mount.

Verified
- `npm test`: frame parser + 10 gesture-engine tests (pinch ratio, zero palm, mirror, cover crop, one pinch = one grab, jitter, order swap, loss, crossing, out-of-view) — pass.
- `npx tsc --noEmit` — pass. `node scripts/vendor.mjs` — runtime bundle 1643 KB.
- `node tests/hands.e2e.mjs` **[replay]** 44/45, then the last check's tolerance fixed (10-significant-digit telemetry rounding, 1e-10 difference). Highlights: heart 17 / brain 21 / lungs 13 / skull 22 / eye 7 parts from loaded nodes, particle heart 0; mitral valve + both atrial walls selected independently; two heart copies have distinct ids; pull + explode + reassemble ×10 → max local-matrix error **0**; isolate/show-all; two-hand spread explodes the assembly with no parameter change; pendulum drag along arc (held body not integrated), span ×2 → **2 kg**, ×0.5 → **0.5 kg**, beyond max → **5 kg** (final + MAX boundary telemetry, origin `gesture`, 9 updates); period 2.5 s at 1 kg and 4 kg; two carts captured independently, F1 = −F2, release one keeps the other held, free release a1/a2 = −m2/m1 (1:2) with momentum conserved, energy drift 1.2 % (semi-implicit, 16 substeps); energy plot added in place (same iframe, time continues); flow schematic 1/1 → hand-halved 0.5/1 (1.5) → closed 0/1 → restored 1/1, swap sides, isolate never changes flow; ideal-gas piston (unrelated topic) drag → V, P = nRT/V; synthetic landmark trace → exactly one grab + release of the bob; camera never requested on startup; **[fake-cam]** Hands initialises MediaPipe, no API request carries frames/landmarks, Off ends every track; card poses (synthetic) move the bound cart, loss pauses, AR off restores.
- Headless software-GL frame time ≈ 1.2–2.1 ms/frame (not the target GPU).

Fix 2026-12-19 00:40 (user report: separated parts snapped back; one/two-hand pinch inconsistent)
- Cause: generated labs (e.g. a "Dissection factor" slider) rewrite part positions every frame, overwriting released parts.
- Fix: per-object presentation layer (offset / zoom / rotation) removed exactly before `lab.loop` and re-applied after it; explode is part of the layer; Reassemble/Reset clear it.
- Pinch rules: one pinch = move (part in Dissect, whole organ otherwise); second pinch on the held object or on empty space = zoom (apart/together) + rotate (turn) + move; bound parameters still take the two-hand span.
- **[replay]** heart lab that rewrites every part position + auto-rotates each frame: pulled part stays separated after 1.5 s; two-hand zoom on the part 3.4×; organ one-pinch move + empty-space second pinch zoom; Reset → max matrix error 0.
- In-app Guide simplified (numbered steps + gesture table) and a tip bar while Hands/Dissect is on.

Update 2026-12-19 01:00 — zoom/rotate everywhere, colourful anatomy, live blood flow
- Zoom/rotate: two hands on a held object (second hand anywhere); pinch empty space = turn the view; two hands on empty space = camera zoom; Inspector − + ⟲ ⟳ Reset; mouse Shift+wheel / Alt+wheel. **[replay]** button zoom ×1.2, view rotate moved, camera zoom 10.3 → 3.9.
- Anatomy colour key for heart3d/lungs3d/brain3d/skull/eye3d by real part names (oxygen-rich red, oxygen-poor blue, valves gold, lobes distinct); `{colorize:false}` for natural.
- Live flow: catalog `flows` (heart3d: both circulations; lungs3d: blue→red oxygenation) + `lab.flows()` / `lab.flowThrough()` for generated labs; Inspector “Show live blood flow” with heart-rate slider (pulsatile). Schematic paths through real part centres. **[replay]** visual check screenshot.

Update 2026-12-19 01:20 — solid organs, learning blood flow, AR view
- Prompt + catalog: organs are always the solid, dissectable models (heart3d, lungs3d, brain3d, skull, eye3d); particle organ schematics no longer chosen for organs; organ words no longer alias to particle specimens.
- Blood flow on by default for assets with flow paths; arrows show direction, a pulse front travels the path, the real part it is in glows and a label names the step (e.g. “3/6 Tricuspid valve → Right ventricle”). **[replay]** auto-on verified + screenshot.
- **AR view** button: mirrored live camera behind a transparent scene (bloom bypassed), model framed large in front, Hands started automatically; off restores the normal view. **[fake-cam]** on/off verified; real-camera look not yet checked.

Update 2026-12-19 01:35 — throw / swing
- Kernel measures grab velocity over the last 200 ms (scene units per simulation second) → `e.velocity`/`e.speed` in onDrag/onRelease; cancelled grabs release with zero velocity. Prompt: every moving physics body must be grabbable and use e.velocity on release (pendulum ω = v·t̂/L, projectile v, cart vₓ).
- **[replay]** pendulum: flick then release → ω = 1.22 rad/s; hold still then release → starts from rest (ω −0.18 rad/s after 60 ms of gravity).

Fix 2026-12-19 01:55 — AR not working (3 bugs)
1. Iframe/page `color-scheme` mismatch (page dark, sandbox light) made Chrome paint an opaque sheet behind the transparent sandbox → camera hidden. Both now `light` on the iframe element + sandbox root.
2. Mixed rAF/ticker timestamps produced a negative frame step under load → flow particles got a negative curve parameter → runtime error → repair → recreated opaque iframe. Frame step clamped ≥ 0, flow params wrapped, flow errors isolated; host re-applies transparency on recreated frames.
3. Lab-view cleanup queued `stopCards()/stopHands()` behind lazy imports; they fired seconds later and switched AR/Cards off. Cleanup now stops only what is running, synchronously.
- **[fake-cam]** AR view: camera visible behind the heart, iframe transparent, status LIVE after 10 s, no runtime errors.

Fix 2026-12-19 02:05 — organs always start assembled
- Runtime assembly lock: registered organ parts keep their as-loaded positions after every module loop until the learner chooses to separate (moves a dissect/explode/disassemble control, Dissect mode); Explode slider and Dissect moves still work on top (presentation layer). Rotation/scale animations unaffected.
- Generated dissect/explode/disassemble parameters start at their minimum (assembled). Prompt: organs start assembled, never offset parts on load.
- **[replay]** lab exploding heart3d on load (default 0.6, plus drift): starts at 0, 17 parts drift 0 while locked; learner slider → parts move.

Update 2026-12-19 02:25 — geometry feedback loop + organs presented whole
- Prompt “GEOMETRY & LAYOUT CONTRACT”: subject 3–5 units, single source of dimensions, fit/clearance rules (magnet ≤ 0.7 × coil inner radius…), coil/pipe/spring axis = travel axis, pendulum layout, visibility, `geom-*` invariants. New `lab.bbox`, `lab.fitSize`; anatomy assets default 3.5 units; camera frames registered objects.
- Sandbox `layout` report 4.2 s after mount (per object size, centre, long axis, screen fraction, on-screen fraction, overlaps, geom checks) → host `layoutIssues()` → one automatic “LAYOUT FIX” mutation per generated experiment with the measured numbers; measured geometry also sent with every mutation and in Professor context. **[replay]** bad scene → “subject fills 3% of view”, “geometry check failed: Magnet fits inside the coil”.
- Organ appearance lock: until the learner acts (dissect/explode/reveal/transparency controls, Dissect mode, a requested mutation), organ parts stay visible in the colour key even if generated code hides or repaints them. **[replay]** screenshot of a lab that hides vessels + paints chambers flat → heart shown whole.

Update 2026-12-19 02:40 — any input → proper output (quality check)
- Prompt: assembled mechanisms (one connected assembly, joints, slider-crank example, gears/levers/pulleys/circuits) and “running at defaults” (visible motion + changing measurements within 2 s).
- Layout report now also measures motion since mount (objects moved? measurements changed?), per-object gap to the nearest object, visible mesh count. Host flags: static scene with constant measurements (non-anatomy), ≥2 disconnected parts (non-astronomy, non-anatomy), only a few bare shapes → the one automatic quality-fix mutation carries the measured problems.
- New experiment starts a fresh Professor conversation (stale heart chat appeared under a steam engine).
- **[replay]** copy of the reported steam engine (3 loose primitives, ω = 0) → 4 issues (subject 16% of view, nothing moves, disconnected parts, only 3 shapes); working pendulum → 0 issues.

Update 2026-12-19 02:55 — grab → summary in the right-hand panel
- Grabbing (hand/mouse/card) or selecting an object opens the Inspector with a “What is this?” card: 2–3 plain sentences (what it is, its role here, one live number), via `/api/professor` mode `summary` (reasoning role → Groq offload, 220 tokens), cached once per object per experiment; name/part-of/role fallback if the AI is unavailable.
- **[replay]** grab bob → Inspector opens, card shown (fallback text here: AI unreachable from the build workspace).

Update 2026-12-19 03:10 — ≤ 15 s generation budget
- Hedged start for generation/repair: if the primary model has no first token within `AI_HEDGE_MS` (3.5 s), the next model in the chain starts in parallel; first to answer wins, the other is aborted (extra cost only when the primary is slow). Generation first-token deadline 7 s (was 20 s).
- Code length target ~150 lines (was ~220); reasoning effort stays "low". (A 6500-token output cap cut answers off — Gemini 3.x counts hidden thinking in the budget — so generation is back to a generous 16000 cap; length is controlled by the prompt.)
- Cut-off answers (no @@END, unbalanced code) are continued once from the exact cut point via `/api/generate` `continueFrom`, instead of failing.
- **[mock models]** primary fast → primary used (0.1 s); primary slow → backup answers after the hedge (0.43 s with a 0.3 s test hedge).
- Not yet measured with live Gemini (unreachable from the build workspace): check TTI on the top bar.

Not yet verified / blockers
- **[live webcam]** pinch tuning and 3-object selection on real hardware; **[printed cards]** tracking quality; **[live Gemini]** generated `META.interactions` for unseen prompts, mutation/repair keeping bindings (Gemini unreachable from the build workspace).
- Profiling on the 8 GB / GTX 1650 Ti laptop (targets: ≥30 FPS, 15–24 detections/s, p95 hand→display < 120 ms) — not measured.
- Production `next build`: compiles (all routes + separate hands.worker chunk) when Google Fonts are reachable; in the offline build workspace it was verified with the 3 font imports stubbed (fonts unchanged in the source).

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
