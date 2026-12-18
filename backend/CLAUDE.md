@AGENTS.md

# NeuroLab OS — engineering notes (HackKumbh 2026, ED-01)

Live-mutating generative UI learning OS. An LLM compiles a NEW interactive scientific micro-app per prompt;
it runs in a sandboxed iframe, streams telemetry to the host, mutates in place, self-repairs.

## Hard rules (ED-01 disqualifiers)
- No predefined topic simulations, no prompt→template classification, no canned/fake outputs, benchmarks or logs.
- Generated code runs ONLY inside the iframe (`sandbox="allow-scripts"`, never `allow-same-origin`).
- Test fixtures (`tests/fixtures/*`) exist only to exercise the runtime; never shown as generated output.

## Architecture (3 boundaries, one contract: `src/lib/contracts.ts`)
- **Host UI** `src/components/*`, state `src/lib/store.ts` (zustand), flows `src/lib/orchestrator.ts`.
- **Orchestrator (server)** `src/app/api/{generate,mutate,repair,professor,scientist,vision,config}`; prompts `src/lib/server/prompts.ts`;
  model routing + fallback chain + first-token deadline `src/lib/server/{llm,stream}.ts`. Keys stay server-side.
- **Sandbox runtime** `runtime-src/kernel.js` (+ `particles.js` from Particle Specimen Atlas) → esbuild bundle
  `public/runtime/bundle.js` (three.js + addons + math.js), INLINED into `srcdoc` (`src/lib/runtime/srcdoc.ts`).
  Opaque-origin frames cannot fetch localhost resources, so the sandbox loads nothing from the network (CSP `connect-src 'none'`).
- Host bridge `src/lib/runtime/host.ts`: validates source window, origin "null", session+instance ids, type allowlist, size;
  command acks by `cmdId`; heartbeat watchdog (5 s).

## Generation protocol
Framed stream: `@@MODEL id` (server) → `@@META {json}` → `@@CODE js-body` → `@@END` (`@@MODE extend|replace` for mutations, `@@ERROR msg`).
Code = body of `async (lab, THREE, math, app) => {}`. Runtime API documented in `LAB_API` (prompts.ts) — keep it in sync with kernel `makeLab`.

## Key mechanisms
- MorphEngine: kernel owns renderer/scene/camera/params/`lab.state()`/plots; `mount mode=replace` disposes old module & hot-swaps
  (compile-before-dispose, rollback to last good on init error); `extend` runs alongside. iframe never reloads.
- PhoenixRuntime: errors (compile/init/frame/event/async/heartbeat) → `/api/repair` once per revision → hot-swap with snapshot.
- ProofEngine: kernel NaN/∞ guard, model invariants + `lab.check`; host Math.js `meta.verify` (restricted parser) — `src/lib/proof.ts`.

## Commands (Node is portable: `$env:USERPROFILE\.neurolab-tools\node-v26.15.1-win-x64` — prepend to PATH)
- `npm run dev` (predev rebuilds the runtime bundle) · `npm run build` · `npm run typecheck`
- After editing `runtime-src/*` run `node scripts/vendor.mjs`.
- `node scripts/bench-gen.mjs "prompt"` — real generation latency.
- `npm test` (frame parser + gesture engine) · `node tests/hands.e2e.mjs` with the dev server running (fixtures + synthetic input; pass Chrome path as 2nd arg if Playwright has no browser).
- Hands/AR: host-only (`src/lib/hands/*`, `src/lib/ar/cards.ts`); sandbox gets only pointer coords/poses (`pointer`, `pointer-move`, `card-pose`). Generic kernel engine: `pickObject`, captures, `lab.interact`, parts `<id>/<part>`, `part-op`, `set-mode`, `ar`.
- Dev hook (development only): `window.__NEUROLAB_DEV__` (`mountFixture`, `host()`, `store`, `orch`); `node tests/fixtures/snippet.cjs` prints a mount snippet.

## Assets & narration
- Catalog `public/assets/catalog.json` (built by `node scripts/fetch-assets.mjs`; GLB Draco→meshopt since the sandbox can't fetch decoders).
  Sandbox emits `asset-request` (id only) → host `serveAsset` validates against catalog → `asset-data` command with transferred bytes.
- Atlas specimens: `runtime-src/specimens.js` (+ `public/runtime/specimens.json` emitted by vendor.mjs for the prompt catalog).
- Prompt `{{ASSET_CATALOG}}` is filled by `withCatalog()` in `streamModel`. Server paths use `projectRoot()` (dev server may run from parent dir).
- Narration: `src/lib/narrator.ts` (Web Speech API), META `narration.{intro,parameters}`, param `target` → kernel `emphasize`.
- Theme: CSS vars `--nl-*` (`html.light`), `applyTheme()` also sends `theme` command; kernel `lab.colors` for 2D drawing.

## Gotchas
- PowerShell `Set-Content` adds a BOM / mis-decodes UTF-8: write files with the Write/Edit tools or `[IO.File]::WriteAllText(..., UTF8Encoding($false))`.
- Hidden browser pane throttles rAF/timers → TTI & repair timing look slow in tests; measure with the pane visible.
- Gemini: `gemini-2.5-*` retired for new keys; 3.x rejects `reasoningEffort: minimal` (use `low`).

## Visual library
- `node scripts/library.mjs pick|fetch|search` builds `public/assets/lib/*` from `scripts/library-topics.json` (NIH 3D models via the site API, Servier illustrations; Sketchfab only if `SKETCHFAB_API_TOKEN` is set). Licenses gated to CC0/PD/CC BY/BY-SA. Entries are `library:true` in catalog.json (fetch-assets keeps them).
- Generated code passes `lab.asset(id, {fallback: () => proceduralBuild()})`; a missing/failed asset shows the procedural build. Format `image` = billboard picture panel (`userData.image` for 2D).
- GLTF textures load via `<img>` (ImageBitmapLoader uses fetch, blocked by CSP).

## Model offload & input modes
- `AI_OFFLOAD_<ROLE>="provider:model,..."` (llm.ts `offloadChain`) runs a role on Groq/OpenRouter/Cerebras/… BEFORE the main Gemini chain; keys `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `CEREBRAS_API_KEY`, `GEMINI_API_KEY`.
- Groq-only routes: `/api/quiz`, `/api/translate` (Gemini fallback), `/api/suggest` (situations), `/api/transcribe` (Whisper voice input).
- Image input = `ImageModal` → `/api/vision` (offloaded to `groq:qwen/qwen3.8-27b`). Equation `normalizeLogs`: log = base 10, ln = natural.
- `src/lib/aitrace.ts` wraps `fetch` to record each AI call (task, real model id, time) for X-Ray "Models at work".
