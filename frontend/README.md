# DrishyaOS — cinematic STEM learning landing page

Prototype landing page for an AI-powered interactive STEM learning platform
(YCCE Hackkumbh · Education · ED01). *DrishyaOS* is a working name.

> Don't just explain knowledge. Let students experience it.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build (use this for the demo)
```

Requires Node 20+. For a live demo, use `npm run build && npm run preview`. The dev
server serves modules unbundled, so the hero's 3D scene takes noticeably longer
to appear.

## Creative direction — "The Specimen"

A museum-grade dark void. Each scientific object is rendered like a precision
specimen or instrument: porcelain contour lines, fresnel rims, soft natural
light, measurement ticks and mono annotations with leader lines. The palette is
about 90% neutral (obsidian, graphite, porcelain, stone) with a single muted
champagne accent. Natural scientific colour appears only inside visualisations.
Headlines use Instrument Serif, the interface uses Geist and annotations use
Geist Mono.

The hero is a procedurally evolving topological surface. A GLSL shader draws
its iso-contours, and it sits inside a thin armillary of measurement rings.
Scrolling pushes the camera *into* the specimen (a change of scale) before the
page hands off to the story.

## Page structure

| # | Section | What's interactive |
|---|---------|--------------------|
| 01 | `CinematicHero` | Shader specimen, pointer parallax, scroll push-in (sticky, native scroll) |
| 02 | `ProductReveal` | Scroll morph from a flat textbook diagram to a beating, selectable 3D heart |
| 03 | `StemExplorer` | Tabs S/T/E/M → molecule (clickable atoms), BFS graph, meshing gears, math surfaces |
| 04 | `Capabilities` | 3D heart + context-aware tutor, generative UI (chart/compare/quiz), pendulum T = 2π√(L/g), Director Mode tour |
| 05 | `QuestionToExperience` | Type a question → 6-step pipeline → heart / molecule / orbit scene with tutor + parameters |
| 06 | `IntelligenceArchitecture` | Request routes animate through modules with a tool-call trace |
| 07 | `StudioPreview` | Working mini-studio: topic tree, 3D canvas, tutor panel, playback, circulation timeline |
| 08 | `FinalCTA` | Returns to the hero specimen. Footer follows |

## Where to change things

- **Name, tagline, CTA, links:** `src/config/brand.ts`
- **Design tokens** (colours, type scale, easing): `src/styles/index.css` (`@theme`)
- **Hero tuning** (speeds, ring tilts, colours): `HERO_PARAMS` in `src/components/three/CinematicScene.tsx`
- **Educational content and demo scripts:** `src/data/*.ts`
- **3D specimens** (reusable R3F components for the future studio): `src/components/three/specimens/`

## Architecture notes

- **`LazyCanvas`:** every section's WebGL canvas mounts near the viewport,
  pauses when offscreen and unmounts when far away. Only about 2 WebGL contexts
  exist at a time. Device pixel ratio adapts to the device tier, and there is a
  static fallback when WebGL is unavailable.
- **Bundle splitting:** three.js / R3F load through dynamic imports. The
  headline paints first (about 120 kB gzip of initial JS), and below-the-fold
  sections are code-split.
- **`SafeHtml`:** a React 19-safe replacement for drei's `<Html>`, which logs
  unmount warnings and throws when a canvas is removed.
- **Reduced motion:** `prefers-reduced-motion` is respected throughout.
  ProductReveal becomes a before/after toggle and the demo steps appear
  instantly.
- **Accessibility:** keyboard-operable tablists, and every 3D selection is also
  available as a button list.

## What is demonstration-only

There is **no backend and no live AI**. Everything runs in the browser:

- Tutor answers, pipeline steps, "retrieved sources" and the question router
  are **scripted**. The router matches keywords to three sample topics: heart,
  molecule and orbit.
- The architecture section is the **proposed** design. Its modules are labelled
  *prototype* or *proposed*, and no MCP servers are connected.
- The 3D models are procedural approximations built for teaching, not
  anatomical or chemical reference data.
- Every scripted demo carries a visible badge saying so.

## Assets and licences

- No external images, models, videos or HDRIs. All 3D content is procedural.
- Fonts are self-hosted through Fontsource:
  - Geist and Geist Mono (SIL Open Font License 1.1)
  - Instrument Serif (SIL Open Font License 1.1)
- Libraries (all MIT): React, three.js, @react-three/fiber, @react-three/drei,
  Motion, Lenis, Tailwind CSS, Vite.
