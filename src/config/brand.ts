/**
 * Brand configuration — swap the product name, tagline and links here.
 * Nothing else in the codebase hard-codes the product name.
 */
export const brand = {
  name: 'Axiom',
  tagline: 'Understand the unseen.',
  /** Tagline split for the hero's composed line breaks. */
  taglineLines: ['Understand', 'the unseen.'],
  supporting:
    'Ask a question about the world. Step inside the answer — an explorable 3D experience, guided by a tutor that knows what you are looking at.',
  primaryCta: 'Enter the Learning Studio',
  closingHeadline: ['The world makes more sense', 'when you can see how it works.'],
  closingKicker: 'Stay curious.',
  project: {
    event: 'YCCE Hackkumbh',
    domain: 'Education',
    problem: 'ED01',
  },
  /** Where "Enter Studio" points until the real studio exists. */
  studioHref: '#studio',
} as const

export const nav = [
  { label: 'Experience', href: '#experience' },
  { label: 'Capabilities', href: '#capabilities' },
  { label: 'How it works', href: '#architecture' },
] as const

/** Section anchors — single source of truth for ids. */
export const sectionIds = {
  hero: 'top',
  reveal: 'experience',
  stem: 'stem',
  capabilities: 'capabilities',
  demo: 'demo',
  architecture: 'architecture',
  studio: 'studio',
  closing: 'begin',
} as const
