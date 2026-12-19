/**
 * Brand configuration — swap the product name, tagline and links here.
 * Nothing else in the codebase hard-codes the product name.
 */
export const brand = {
  name: 'DrishyaOS',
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
  /**
   * "Enter Studio" buttons open the learning dashboard (the backend Next.js app).
   * Set VITE_STUDIO_URL (e.g. in frontend/.env.local or at build time) to its URL; defaults to the
   * backend's local dev server.
   */
  studioHref: (import.meta.env.VITE_STUDIO_URL as string | undefined) || 'http://localhost:3000',
} as const

export const nav = [
  { label: 'Demo', href: '#demo' },
  { label: 'Explore', href: '#stem' },
  { label: 'How it works', href: '#architecture' },
] as const

/** Section anchors — single source of truth for ids. */
export const sectionIds = {
  hero: 'top',
  stem: 'stem',
  capabilities: 'capabilities',
  demo: 'demo',
  architecture: 'architecture',
  studio: 'studio',
  closing: 'begin',
} as const
