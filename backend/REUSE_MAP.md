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
