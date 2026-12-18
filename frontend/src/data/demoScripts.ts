/**
 * Scripted content for Section 05 — "From question to experience".
 * There is NO live AI here: a deterministic keyword router picks one of three
 * hand-written scripts, and the pipeline animation replays it in the browser.
 */

export type DemoTopic = 'heart' | 'molecule' | 'orbit'

export type DemoSource = { title: string; ref: string }

export type DemoScript = {
  id: DemoTopic
  /** Canonical question for the suggestion chip. */
  question: string
  /** Intent tokens shown in step 01. */
  topic: string
  domain: string
  level: string
  /** Sample sources shown in step 02 (clearly marked as samples in the UI). */
  sources: DemoSource[]
  /** Visualization chosen in step 03. */
  component: string
  modes: string[]
  /** Tutor explanation shown in step 05 — short paragraphs. */
  explanation: string[]
  /** Default context label before anything is selected. */
  contextDefault: string
  /** Keyword stems for the router. Matched as substrings of lowercased words. */
  keywords: string[]
  /** Weaker, broader stems — counted at half weight. */
  related: string[]
}

export const demoScripts: Record<DemoTopic, DemoScript> = {
  heart: {
    id: 'heart',
    question: 'How does the human heart work?',
    topic: 'cardiovascular',
    domain: 'biology',
    level: 'introductory',
    sources: [
      { title: 'Curated anatomy notes', ref: '§3.1' },
      { title: 'Circulation primer', ref: 'p. 12' },
      { title: 'Reviewed glossary', ref: 'cardiac terms' },
    ],
    component: '3D specimen · Heart',
    modes: ['rotate', 'select chamber', 'heart-rate control'],
    explanation: [
      'The heart is two pumps working side by side. The right side receives oxygen-poor blood from the body and sends it to the lungs; the left side receives oxygen-rich blood from the lungs and drives it around the body.',
      'Each beat is a sequence: the atria contract first, filling the ventricles, then the ventricles contract and push blood out through the arteries. Select any part of the specimen to look closer.',
    ],
    contextDefault: 'Whole heart',
    keywords: ['heart', 'cardi', 'blood', 'circulat', 'ventric', 'atri', 'aort', 'pulse', 'heartbeat', 'artery', 'arteri', 'vein', 'valve'],
    related: ['body', 'organ', 'lung', 'breath', 'biolog', 'anatom', 'oxygen', 'pump', 'muscle', 'cell'],
  },
  molecule: {
    id: 'molecule',
    question: 'How do atoms form molecules?',
    topic: 'chemical bonding',
    domain: 'chemistry',
    level: 'introductory',
    sources: [
      { title: 'Curated chemistry notes', ref: '§2.4' },
      { title: 'Bonding primer', ref: 'p. 7' },
      { title: 'Element reference table', ref: 'C · H · N · O' },
    ],
    component: '3D specimen · Molecule',
    modes: ['rotate', 'select atom', 'switch molecule'],
    explanation: [
      'Atoms bond by sharing electrons. Each element tends to form a typical number of bonds — hydrogen one, oxygen two, nitrogen three, carbon four — and those counts decide the shape a molecule can take.',
      'Single and double bonds hold atoms at characteristic distances and angles, which is why water is bent and methane is a tetrahedron. Select an atom to see what it is bonded to.',
    ],
    contextDefault: 'Whole molecule',
    keywords: ['atom', 'molecul', 'bond', 'covalent', 'electron', 'caffeine', 'water', 'methane', 'compound', 'chemic', 'chemistry'],
    related: ['element', 'react', 'acid', 'carbon', 'oxygen', 'hydrogen', 'nitrogen', 'ion', 'matter', 'periodic'],
  },
  orbit: {
    id: 'orbit',
    question: 'How does gravity shape an orbit?',
    topic: 'gravitation',
    domain: 'physics',
    level: 'introductory',
    sources: [
      { title: 'Curated mechanics notes', ref: '§5.2' },
      { title: 'Kepler’s laws primer', ref: 'p. 3' },
      { title: 'Worked examples', ref: 'circular orbits' },
    ],
    component: 'Simulation · Orbit system',
    modes: ['rotate', 'star mass', 'orbital distance'],
    explanation: [
      'A planet in orbit is always falling toward its star — it just moves sideways fast enough to keep missing it. Gravity bends a straight path into a closed loop.',
      'A heavier star pulls harder, so the planet must move faster and completes its orbit sooner. Move the planet further out and the pull weakens: the period grows as T² ∝ a³ / M. Try the sliders.',
    ],
    contextDefault: 'Star–planet system',
    keywords: ['gravit', 'orbit', 'planet', 'kepler', 'satellite', 'sun', 'star', 'moon', 'solar'],
    related: ['space', 'mass', 'force', 'newton', 'physic', 'motion', 'fall', 'universe', 'weight', 'astronom'],
  },
}

export const demoTopicOrder: DemoTopic[] = ['heart', 'molecule', 'orbit']

export type RouteResult = {
  topic: DemoTopic
  /** Words from the question that matched the router. */
  matched: string[]
  /** True when nothing matched and the default script was used. */
  fallback: boolean
}

/** Deterministic keyword router: question text -> one of three scripts. */
export function routeQuestion(raw: string): RouteResult {
  const words = raw
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
  let best: DemoTopic = 'heart'
  let bestScore = 0
  let bestMatched: string[] = []
  for (const id of demoTopicOrder) {
    const s = demoScripts[id]
    let score = 0
    const matched: string[] = []
    for (const w of words) {
      if (s.keywords.some((k) => w.includes(k))) {
        score += 1
        matched.push(w)
      } else if (s.related.some((k) => w.includes(k))) {
        score += 0.5
        matched.push(w)
      }
    }
    if (score > bestScore) {
      best = id
      bestScore = score
      bestMatched = matched
    }
  }
  return { topic: best, matched: Array.from(new Set(bestMatched)).slice(0, 3), fallback: bestScore === 0 }
}

/** Pipeline steps with their scripted durations (ms). Total ≈ 3.9 s. */
export const pipelineSteps = [
  { id: 'understand', label: 'Understand the question', ms: 650 },
  { id: 'retrieve', label: 'Retrieve knowledge', ms: 650 },
  { id: 'select', label: 'Select visualization', ms: 600 },
  { id: 'render', label: 'Render experience', ms: 800 },
  { id: 'explain', label: 'Explain', ms: 650 },
  { id: 'interact', label: 'Enable interaction', ms: 550 },
] as const

/** Indices into pipelineSteps, for readability where the UI gates on a step. */
export const STEP = { understand: 0, retrieve: 1, select: 2, render: 3, explain: 4, interact: 5, done: 6 } as const

/** Relative period for the orbit, normalised to M = 1, distance = 1. */
export const relativePeriod = (mass: number, distance: number) => Math.sqrt((distance * distance * distance) / mass)
/** Matches OrbitSystem's tuning: M = 1, a = 1 gives ~8 s on screen. */
export const ORBIT_BASE_SECONDS = 8
