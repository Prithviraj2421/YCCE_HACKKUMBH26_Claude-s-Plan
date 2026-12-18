import type { HeartPart } from '@/data/heart'

/**
 * Copy + timing for Section 02 (Product Reveal).
 * All progress values are fractions of the section's scroll range (0..1).
 */

export const revealHeadlines = [
  { key: 'diagram', text: 'Most learning stops at the diagram.', em: null },
  { key: 'open', text: 'What if the diagram could open up?', em: null },
  { key: 'experience', text: 'Learning should be something you', em: 'experience.' },
] as const

/** Dense, deliberately "textbook" paragraph — split into lines so each dissolves on its own. */
export const textbookLines = [
  'The human heart is a muscular organ of four chambers: two atria',
  'and two ventricles. Deoxygenated blood enters the right atrium via',
  'the superior and inferior venae cavae and passes through the',
  'tricuspid valve into the right ventricle, from which it is pumped',
  'into the pulmonary artery. Oxygenated blood returns from the lungs',
  'to the left atrium, passes the mitral valve into the left ventricle,',
  'and is ejected through the aorta to the systemic circulation (see Fig. 4.2).',
] as const

export type Callout = { code: string; title: string; body: string }

export const revealCallouts: Callout[] = [
  { code: 'LV', title: 'Thickest wall', body: 'Drives blood around the whole body — so it carries the most muscle.' },
  { code: 'Cycle', title: 'Atria, then ventricles', body: 'Watch the upper chambers contract a beat before the lower ones.' },
  { code: 'Flow', title: 'Two circuits', body: 'Oxygen-poor blood to the lungs; oxygen-rich blood back out to the body.' },
]

/** Parts offered in the keyboard-accessible selection list. */
export const selectableParts: HeartPart[] = [
  'rightAtrium',
  'leftAtrium',
  'rightVentricle',
  'leftVentricle',
  'aorta',
  'pulmonaryArtery',
  'venaCava',
]

/** Scroll choreography (fractions of section scroll). */
export const timeline = {
  /** headline 0 -> 1 */
  headline1: 0.2,
  /** headline 1 -> 2, and the stage becomes interactive */
  final: 0.72,
  depthStart: 0.18,
  depthEnd: 0.66,
  bpmStart: 0.34,
  bpmEnd: 0.68,
  flowAt: 0.55,
  textDissolveStart: 0.2,
  textDissolveStep: 0.035,
  textDissolveSpan: 0.1,
  calloutStart: 0.46,
  calloutStep: 0.07,
  calloutSpan: 0.1,
} as const

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
