/**
 * Content for Section 03 — Explore STEM.
 * Topics are examples of direction only; every model is a prototype.
 */
export type StemDomainId = 'science' | 'technology' | 'engineering' | 'mathematics'

export type StemDomain = {
  id: StemDomainId
  letter: 'S' | 'T' | 'E' | 'M'
  index: string
  name: string
  /** One-line editorial description for the selector. */
  line: string
  /** Example topics, shown small. */
  topics: string[]
  /** Specimen caption shown on the stage. */
  specimen: string
  caption: string
}

export const stemDomains: StemDomain[] = [
  {
    id: 'science',
    letter: 'S',
    index: '03.1',
    name: 'Science',
    line: 'Hold the structure of matter and life in your hands.',
    topics: ['Anatomy', 'Molecular structure', 'Physics', 'Astronomy'],
    specimen: 'Ball-and-stick molecule',
    caption: 'Select an atom to identify its element. Bond geometry is approximate.',
  },
  {
    id: 'technology',
    letter: 'T',
    index: '03.2',
    name: 'Technology',
    line: 'Watch algorithms move through the systems they shape.',
    topics: ['Algorithms', 'Networks', 'Data structures', 'Computation'],
    specimen: 'Graph traversal',
    caption: 'Breadth-first search exploring a graph, one level at a time from the source node.',
  },
  {
    id: 'engineering',
    letter: 'E',
    index: '03.3',
    name: 'Engineering',
    line: 'Take machines apart without losing a single part.',
    topics: ['Mechanisms', 'Gear trains', 'Structures', 'Thermodynamics'],
    specimen: 'Spur gear train · 12 / 24 / 18 teeth',
    caption: 'Meshing gears turn in opposite directions; speed scales inversely with tooth count.',
  },
  {
    id: 'mathematics',
    letter: 'M',
    index: '03.4',
    name: 'Mathematics',
    line: 'See the shape an equation has always had.',
    topics: ['Calculus', 'Surfaces', 'Linear algebra', 'Probability'],
    specimen: 'Surface z = f(x, y)',
    caption: 'Iso-contour lines trace constant height, like a topographic map.',
  },
]

export const surfaceOptions = [
  { id: 'ripple', label: 'Ripple', formula: 'z = cos(k·r) · e^(−r)', note: 'damped radial wave, r = √(x² + y²)' },
  { id: 'saddle', label: 'Saddle', formula: 'z = x² − y²', note: 'hyperbolic paraboloid' },
  { id: 'gaussian', label: 'Gaussian', formula: 'z = e^(−(x² + y²) / σ²)', note: 'bell surface' },
] as const

export const moleculeOptions = [
  { id: 'caffeine', label: 'Caffeine' },
  { id: 'water', label: 'Water' },
  { id: 'methane', label: 'Methane' },
] as const

export const stemFootnote = 'Topics shown are examples of the direction — prototype models only.'
