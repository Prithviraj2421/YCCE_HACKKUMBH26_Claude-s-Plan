# REUSE_MAP

| Upstream | Source | Used for | Adaptation |
|---|---|---|---|
| Next.js 16 (create-next-app) | vercel/next.js | App foundation, route handlers | — |
| Vercel AI SDK 7 (`ai`, `@ai-sdk/openai-compatible`, `@ai-sdk/anthropic`) | vercel/ai | Streaming, provider abstraction, vision input | Fallback chain + first-token deadline wrapper (`src/lib/server/stream.ts`) |
| CopilotKit Open Generative UI | CopilotKit/CopilotKit `packages/react-core/src/v2/components/OpenGenerativeUIRenderer.tsx` | **Pattern reference**: `sandbox="allow-scripts"` srcdoc iframe + postMessage RPC | Not installed (workspace-only deps); re-implemented with explicit NeuralBridge, command acks, heartbeat |
| Particle Specimen Atlas | vikramlingam/particle-specimen-atlas `src/shaders/particleShaders.ts`, `MorphParticleSystem.ts` (commit 01e6d27) | GPU particle shader (simplex + curl noise, soft points) | Morph + specimen kinematics removed; positions driven per-frame by simulation (`runtime-src/particles.js`) |
| Particle Specimen Atlas generators | `src/generators/proceduralGeometries*.ts` (copied verbatim to `runtime-src/atlas/`) | 26 named point-cloud specimens via `lab.asset('specimen:…')` (Saturn, galaxy, DNA, virus, mitochondrion, turbofan, tokamak…) | Decorative specimens excluded; per-specimen kinetics dropped (motion comes from the generated simulation); normalized + recolorable |
| NASA 3D Resources / BodyParts3D / RCSB PDB | see THIRD_PARTY_NOTICES | Curated 24-asset catalog (`public/assets/catalog.json`, 14 MB) the model picks by id | Draco→meshopt re-encode (offline sandbox); PDB → instanced ball-and-stick with inferred bonds; STL → tissue/bone PBR |
| three.js r187 + addons | mrdoob/three.js | Sandbox 3D: OrbitControls, EffectComposer/UnrealBloom/OutputPass, CSS2DRenderer, RoomEnvironment, ParametricGeometry | Bundled by esbuild into the sandbox runtime |
| Math.js 15 | josdejong/mathjs | Host ProofEngine (restricted parser), sandbox `math` global, equation symbol analysis | `import/evaluate/parse/...` disabled inside expressions |
| shadcn/ui (base-nova) | shadcn-ui/ui | Theme tokens + primitives (button/slider/switch/tabs/tooltip/dialog) | Re-themed to NeuroLab palette |
| Motion | motiondivision/motion | Panel/overlay/tab transitions | — |
| react-resizable-panels 4 | bvaughn/react-resizable-panels | Viewport / deck / side panel layout | — |
| Lucide | lucide-icons/lucide | Icons | — |
| Excalidraw 0.18 | excalidraw/excalidraw | Sketch-to-Laboratory canvas + PNG export | — |
| MathLive 0.111 | arnog/mathlive | Equation-to-Universe editor + virtual keyboard | Fonts served from `/mathlive/fonts` |
| KaTeX | KaTeX/KaTeX | Equation rendering in deck/professor | — |
| zustand, zod | pmndrs/zustand, colinhacks/zod | Store, contract validation | — |
| esbuild | evanw/esbuild | Self-contained sandbox runtime bundle | — |
| MediaPipe Tasks Vision 0.10.35 | google-ai-edge/mediapipe (npm `@mediapipe/tasks-vision`, pinned exact) | Host-only HandLandmarker, VIDEO mode, 2 hands | WASM copied by `scripts/vendor.mjs` to `public/vendor/mediapipe/wasm`; model `hand_landmarker.task` (float16 v1) bundled from HoloPinch's repo copy |
| HoloPinch | lizliz404/holopinch `src/hands.worker.ts` (commit 7d91994) | Module-worker inference with single-frame ImageBitmap backpressure, `forVisionTasks(path, true)`, GPU→CPU fallback | `src/lib/hands/hands.worker.ts`: self-hosted only (CDN fallback removed); main-thread fallback kept in `tracker.ts` |
| HandCam-Control | fikriaf/HandCam-Control `src/js/recognition/filters/SmoothingFilter.js` | One Euro filter for cursor smoothing | Ported to TS in `src/lib/hands/gestures.ts` (per-track x/y filters) |
| Human Atlas | ashemag/human-atlas `app/scene.tsx` | Damped explode animation (`MathUtils.damp(amount, target, 8, dt)`) | Applied per assembly in kernel `dampExplode`; offsets along part-centre directions of the real loaded nodes, exact reassembly from stored local transforms |
| MindAR 1.2.5 | hiukim/mind-ar-js prebuilt `dist/mindar-image.prod.js` + controller chunk | Printed-card multi-target tracking (Controller) and target compiler (Compiler) | Vendored as static browser files in `public/vendor/mindar/` (avoids the npm package's native `canvas` build on Windows); poses forwarded as 4×4 matrices; `cards.mind` compiled from `cards/card1.png`, `card2.png` |
| cannon-es, three-mesh-bvh | pmndrs/cannon-es, gkjohnson/three-mesh-bvh | Evaluated, not added | 1-D spring/cart physics is generated per prompt; picking cost on the 17–22-part organ meshes did not need a BVH |
