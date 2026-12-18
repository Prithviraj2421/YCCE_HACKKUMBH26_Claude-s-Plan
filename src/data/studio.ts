/**
 * Content for the Learning Studio preview (section 07).
 * Everything here is scripted — there is no live tutor behind it.
 */
import type { HeartPart } from '@/data/heart'

export type TopicStatus = 'active' | 'available' | 'coming'

export type TopicNode = {
  id: string
  label: string
  status?: TopicStatus
  children?: TopicNode[]
  /** marks the node whose specimen is loaded on the canvas */
  specimen?: 'heart'
}

/** Concept hierarchy shown in the left rail. Only the heart is loaded. */
export const studioTopics: TopicNode[] = [
  {
    id: 'biology',
    label: 'Biology',
    children: [
      {
        id: 'circulatory',
        label: 'Circulatory system',
        children: [
          { id: 'heart', label: 'Heart', status: 'active', specimen: 'heart' },
          { id: 'vessels', label: 'Blood vessels', status: 'coming' },
        ],
      },
      {
        id: 'respiratory',
        label: 'Respiratory system',
        children: [{ id: 'lungs', label: 'Lungs', status: 'coming' }],
      },
    ],
  },
  {
    id: 'physics',
    label: 'Physics',
    children: [
      { id: 'gravity', label: 'Gravity', status: 'coming' },
      { id: 'orbits', label: 'Orbital motion', status: 'coming' },
    ],
  },
  {
    id: 'chemistry',
    label: 'Chemistry',
    children: [{ id: 'bonds', label: 'Bonds', status: 'coming' }],
  },
]

/** Ids expanded by default in the tree. */
export const studioDefaultExpanded = ['biology', 'circulatory']

export const studioPath = ['studio', 'biology', 'circulatory-system', 'heart'] as const

export type TutorMessage = {
  id: string
  role: 'student' | 'tutor'
  text: string
  /** part the message refers to, rendered as a context chip */
  context?: HeartPart | null
}

export const tutorIntro: TutorMessage = {
  id: 'intro',
  role: 'tutor',
  text: 'This is a working heart model. Select any part — on the model or in the list — and I will explain what you are looking at.',
  context: null,
}

export const tutorTourNote =
  'Follow one drop of blood: scrub the timeline below, and I will narrate each stage of the circuit.'

export const studioCopy = {
  badge: 'Studio preview — limited working prototype',
  lede: 'A working slice of the Learning Studio: the specimen in the centre, the concept map on the left, a tutor that follows your selection on the right. The tutor replies here are scripted.',
  inputPlaceholder: 'Live tutor coming soon',
  canvasHint: 'Drag to rotate · select a structure',
} as const
