/**
 * Content for Section 04 — Core capabilities.
 * Every preview is a scripted, in-browser demonstration; nothing here calls a model.
 */

export type CapabilityId = 'explore' | 'tutor' | 'generative' | 'experiment' | 'director'

export type CapabilityMeta = {
  id: CapabilityId
  index: string
  title: string
  sentence: string
}

export const capabilities: Record<CapabilityId, CapabilityMeta> = {
  explore: {
    id: 'explore',
    index: '4.1',
    title: 'Interactive 3D learning',
    sentence: 'Turn the specimen, isolate a structure, read its labels. The model is the lesson.',
  },
  tutor: {
    id: 'tutor',
    index: '4.2',
    title: 'Context-aware tutor',
    sentence: 'The tutor knows which structure you are looking at, so its answer starts there.',
  },
  generative: {
    id: 'generative',
    index: '4.3',
    title: 'Generative educational UI',
    sentence: 'A question about change gets a graph. A comparison gets a table. A review gets a quiz.',
  },
  experiment: {
    id: 'experiment',
    index: '4.4',
    title: 'Interactive experimentation',
    sentence: 'Change a variable and watch the law respond. The numbers are computed, not illustrated.',
  },
  director: {
    id: 'director',
    index: '4.5',
    title: 'Guided visual learning',
    sentence: 'Director Mode sequences highlights and captions into a short guided walk through a system.',
  },
}

/* ------------------------------------------------------ Generative UI demo */

export type GenerativeKind = 'chart' | 'compare' | 'quiz'

export type GenerativePrompt = {
  id: GenerativeKind
  question: string
  /** what the scripted tutor "chose" to render */
  component: string
}

export const generativePrompts: GenerativePrompt[] = [
  { id: 'chart', question: 'How does velocity change in free fall?', component: 'LineChart · v(t)' },
  { id: 'compare', question: 'Compare mitosis and meiosis', component: 'Comparison · 2 col' },
  { id: 'quiz', question: 'Quiz me on the heart', component: 'Quiz · 3 items' },
]

export const freeFall = {
  g: 9.81,
  /** seconds plotted */
  tMax: 4,
  vMax: 40,
}

export const mitosisMeiosis: { aspect: string; mitosis: string; meiosis: string }[] = [
  { aspect: 'Divisions', mitosis: 'One', meiosis: 'Two' },
  { aspect: 'Daughter cells', mitosis: '2', meiosis: '4' },
  { aspect: 'Chromosome number', mitosis: 'Diploid, same as parent', meiosis: 'Haploid, half of parent' },
  { aspect: 'Genetic identity', mitosis: 'Identical', meiosis: 'Varied (crossing over)' },
  { aspect: 'Purpose', mitosis: 'Growth and repair', meiosis: 'Gametes for reproduction' },
]

export type QuizItem = { q: string; options: string[]; answer: number; why: string }

export const heartQuiz: QuizItem[] = [
  {
    q: 'Which chamber pumps oxygen-rich blood to the body?',
    options: ['Right ventricle', 'Left ventricle', 'Left atrium'],
    answer: 1,
    why: 'The left ventricle pushes blood into the aorta.',
  },
  {
    q: 'The pulmonary artery carries…',
    options: ['Oxygen-rich blood to the body', 'Oxygen-poor blood to the lungs', 'Blood back into the heart'],
    answer: 1,
    why: 'Arteries carry blood away from the heart; this one goes to the lungs.',
  },
  {
    q: 'Which vessels return blood from the body to the right atrium?',
    options: ['Pulmonary veins', 'Aorta', 'Venae cavae'],
    answer: 2,
    why: 'The superior and inferior venae cavae empty into the right atrium.',
  },
]

/* ------------------------------------------------------ Pendulum experiment */

export type GravityPreset = { id: string; label: string; g: number }

export const gravityPresets: GravityPreset[] = [
  { id: 'moon', label: 'Moon', g: 1.62 },
  { id: 'mars', label: 'Mars', g: 3.71 },
  { id: 'earth', label: 'Earth', g: 9.81 },
]

export const pendulumLimits = {
  length: { min: 0.5, max: 2, default: 1 },
  gravity: { min: 1, max: 12, default: 9.81 },
  /** release amplitude in degrees — small enough for the approximation to hold */
  amplitudeDeg: 10,
}
