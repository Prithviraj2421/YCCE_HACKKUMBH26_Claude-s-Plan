/**
 * Educational content for the procedural heart specimen.
 * Shared by ProductReveal, Capabilities, QuestionToExperience and StudioPreview.
 * Content is written for secondary-school level and kept factually conservative.
 */
export type HeartPart =
  | 'rightAtrium'
  | 'rightVentricle'
  | 'leftAtrium'
  | 'leftVentricle'
  | 'aorta'
  | 'pulmonaryArtery'
  | 'venaCava'

export type HeartPartInfo = {
  label: string
  /** 2–3 letter code used in annotations, e.g. "LV" */
  code: string
  /** oxygenated or deoxygenated blood */
  blood: 'oxygenated' | 'deoxygenated'
  summary: string
  /** A plausible student question about this part, and the scripted tutor answer. */
  question: string
  answer: string
}

export const heartParts: Record<HeartPart, HeartPartInfo> = {
  rightAtrium: {
    label: 'Right atrium',
    code: 'RA',
    blood: 'deoxygenated',
    summary: 'Receives oxygen-poor blood returning from the body through the venae cavae.',
    question: 'Where does the blood in the right atrium come from?',
    answer:
      'From the whole body. The superior and inferior venae cavae return oxygen-poor blood here. When the atrium contracts, it pushes that blood through the tricuspid valve into the right ventricle.',
  },
  rightVentricle: {
    label: 'Right ventricle',
    code: 'RV',
    blood: 'deoxygenated',
    summary: 'Pumps oxygen-poor blood through the pulmonary artery to the lungs.',
    question: 'Why is the right ventricle wall thinner than the left?',
    answer:
      'It only has to push blood a short distance — to the lungs, a low-pressure circuit. So it needs less muscle than the left ventricle, which drives blood around the entire body.',
  },
  leftAtrium: {
    label: 'Left atrium',
    code: 'LA',
    blood: 'oxygenated',
    summary: 'Receives oxygen-rich blood from the lungs via the pulmonary veins.',
    question: 'What happens to blood after it reaches the left atrium?',
    answer:
      'It has just been oxygenated in the lungs. The left atrium contracts and sends it through the mitral valve into the left ventricle, ready to be pumped to the body.',
  },
  leftVentricle: {
    label: 'Left ventricle',
    code: 'LV',
    blood: 'oxygenated',
    summary: 'The strongest chamber — pumps oxygen-rich blood into the aorta and around the body.',
    question: 'Why is the left ventricle wall so thick?',
    answer:
      'It generates the highest pressure in the heart. Its thick muscular wall must push oxygen-rich blood through the aorta to every part of the body — a far longer, higher-resistance path than the lungs.',
  },
  aorta: {
    label: 'Aorta',
    code: 'AO',
    blood: 'oxygenated',
    summary: 'The largest artery. Carries oxygen-rich blood from the left ventricle to the body.',
    question: 'What stops blood flowing back from the aorta?',
    answer:
      'The aortic valve. When the left ventricle relaxes, the valve snaps shut so blood cannot return — that closing is part of the "dub" sound of a heartbeat.',
  },
  pulmonaryArtery: {
    label: 'Pulmonary artery',
    code: 'PA',
    blood: 'deoxygenated',
    summary: 'Carries oxygen-poor blood from the right ventricle to the lungs.',
    question: 'Isn’t an artery supposed to carry oxygen-rich blood?',
    answer:
      'Arteries are defined by direction, not oxygen: they carry blood away from the heart. The pulmonary artery is the exception people remember — it carries oxygen-poor blood to the lungs.',
  },
  venaCava: {
    label: 'Vena cava',
    code: 'VC',
    blood: 'deoxygenated',
    summary: 'The large veins returning oxygen-poor blood from the body to the right atrium.',
    question: 'Why are there two venae cavae?',
    answer:
      'The superior vena cava drains the head, neck and arms; the inferior vena cava drains the lower body. Both empty into the right atrium.',
  },
}

export const heartPartOrder: HeartPart[] = [
  'rightAtrium',
  'rightVentricle',
  'leftAtrium',
  'leftVentricle',
  'aorta',
  'pulmonaryArtery',
  'venaCava',
]

/** The path blood takes, used for guided tours ("AI Director Mode"). */
export const circulationTour: { part: HeartPart; caption: string }[] = [
  { part: 'venaCava', caption: 'Oxygen-poor blood returns from the body.' },
  { part: 'rightAtrium', caption: 'It collects in the right atrium.' },
  { part: 'rightVentricle', caption: 'The right ventricle pumps it toward the lungs.' },
  { part: 'pulmonaryArtery', caption: 'Through the pulmonary artery, to pick up oxygen.' },
  { part: 'leftAtrium', caption: 'Oxygen-rich blood returns to the left atrium.' },
  { part: 'leftVentricle', caption: 'The left ventricle — the strongest chamber — contracts.' },
  { part: 'aorta', caption: 'And the aorta carries it to the entire body.' },
]
