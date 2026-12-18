# Third-party notices

## Particle Specimen Atlas — MIT License
Copyright (c) 2026 Vikram Lingam. https://github.com/vikramlingam/particle-specimen-atlas (commit 01e6d27)
- Adapted GLSL particle shaders in `runtime-src/particles.js`.
- Specimen point-cloud generators copied verbatim in `runtime-src/atlas/*.ts`, exposed via `runtime-src/specimens.js`.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.

## Simplex noise (inside the adapted shader) — Ashima Arts / Stefan Gustavson, MIT License.

## 3D assets in `public/assets/` (fetched by `scripts/fetch-assets.mjs`; per-file license also in `catalog.json`)
- **NASA 3D Resources** (github.com/nasa/NASA-3D-Resources): ISS, Hubble, JWST, Saturn V, Apollo LM, Voyager, CubeSat, Astronaut, Opportunity rover models; Earth, Mars, Jupiter, Saturn textures. "Free and without copyright"; used per NASA media guidelines — **Credit: NASA**; no NASA endorsement implied. GLBs re-encoded from Draco to meshopt compression (geometry unchanged).
- **BodyParts3D v3.0** (kidney FMA7204, liver FMA7197, stomach FMA7148, femur FMA24474) via github.com/Kevin-Mattheus-Moerman/BodyParts3D — **BodyParts3D, © The Database Center for Life Science, licensed under CC BY-SA 2.1 JP**. These files are redistributed unmodified under the same license.
- **BodyParts3D 4.0** (heart3d, brain3d, lungs3d, skull, eye3d — built by `scripts/bp3d-extract.mjs` from `partof_BP3D_4.0_obj_99.zip`): **BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International**. Modified: parts merged/grouped, simplified, meshopt-compressed; aorta/pulmonary trunk/SVC added to the heart; lung surfaces are derived approximations from the airway/vessel trees (marked `extras.derived`).
- **RCSB Protein Data Bank** structures 1BNA, 4HHB, 1EMA, 4INS, 1UBQ, 1MBN, 6LU7 — CC0 1.0 (rcsb.org).

## Bundled into the sandbox runtime (`public/runtime/bundle.js`, built from npm packages)
- three.js (incl. GLTFLoader, OBJLoader, STLLoader, PDBLoader, meshopt decoder) — MIT, © 2010-2026 three.js authors; meshoptimizer decoder — MIT, © Arseny Kapoulkine
- Math.js — Apache-2.0, © 2013-2026 Jos de Jong

## npm dependencies used by the host application / build
Next.js (MIT), React (MIT), Vercel AI SDK (Apache-2.0), shadcn/ui (MIT), Base UI (MIT), Motion (MIT), react-resizable-panels (MIT), Lucide (ISC),
Excalidraw (MIT), MathLive (MIT), KaTeX (MIT), zustand (MIT), zod (MIT), esbuild (MIT), Tailwind CSS (MIT), glTF-Transform (MIT).
Full license texts ship inside each package in `node_modules`.

## Pattern reference (no code copied)
CopilotKit (MIT) — sandboxed srcdoc iframe pattern for open generative UI.
