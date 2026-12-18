/**
 * Section 06 — Intelligence architecture.
 * A *proposed* modular design: the tutor orchestrates capability modules that
 * are designed to be exposed as MCP-style tools. Statuses are honest:
 * "prototype" = a scripted, in-browser version exists on this page;
 * "proposed"  = designed, not implemented.
 */

export type ModuleStatus = 'prototype' | 'proposed'

export type ArchModuleId =
  | 'tutor'
  | 'context'
  | 'retrieval'
  | 'visualization'
  | 'tools'
  | 'simulation'
  | 'assessment'

export interface ArchModule {
  id: ArchModuleId
  code: string
  name: string
  /** one-line description shown on hover / focus */
  description: string
  status: ModuleStatus
  /** tool namespace, as it would be exposed */
  tool: string
  /** position in the 1000 x 600 diagram viewBox */
  x: number
  y: number
}

export const DIAGRAM = { w: 1000, h: 600 } as const

export const tutor: ArchModule = {
  id: 'tutor',
  code: 'T.00',
  name: 'AI Tutor',
  description:
    'Orchestrator. Reads the question and the learner’s context, decides which tools to call and in what order, then explains.',
  status: 'proposed',
  tool: 'orchestrator',
  x: 500,
  y: 300,
}

export const archModules: ArchModule[] = [
  {
    id: 'context',
    code: 'M.01',
    name: 'Learning context',
    description: 'What the learner is looking at, what they have explored, and where they hesitated.',
    status: 'proposed',
    tool: 'context.*',
    x: 175,
    y: 105,
  },
  {
    id: 'retrieval',
    code: 'M.02',
    name: 'Knowledge retrieval',
    description: 'Dataset-grounded lookup over curated STEM material, so explanations cite a source.',
    status: 'proposed',
    tool: 'retrieve',
    x: 135,
    y: 300,
  },
  {
    id: 'assessment',
    code: 'M.03',
    name: 'Assessment',
    description: 'Checks understanding with short, targeted questions and records what needs revisiting.',
    status: 'proposed',
    tool: 'assess.*',
    x: 175,
    y: 495,
  },
  {
    id: 'visualization',
    code: 'M.04',
    name: 'Visualization engine',
    description: 'Renders the 3D scene, focuses parts and places annotations. Runs separately from the tutor.',
    status: 'prototype',
    tool: 'visualize',
    x: 825,
    y: 105,
  },
  {
    id: 'simulation',
    code: 'M.05',
    name: 'Simulation',
    description: 'Parameterised models — orbits, circulation, forces — that respond to “what if” changes.',
    status: 'prototype',
    tool: 'simulate',
    x: 865,
    y: 300,
  },
  {
    id: 'tools',
    code: 'M.06',
    name: 'Educational tools',
    description: 'Graphs, quizzes and timelines generated from the same context as the scene.',
    status: 'proposed',
    tool: 'tools.*',
    x: 825,
    y: 495,
  },
]

export const allModules: ArchModule[] = [tutor, ...archModules]
export const moduleById = Object.fromEntries(allModules.map((m) => [m.id, m])) as Record<ArchModuleId, ArchModule>

export interface RouteStep {
  module: ArchModuleId
  /** the scripted tool call, as it would appear in a trace */
  call: string
}

export interface ArchRequest {
  id: string
  label: string
  /** subject tag for the request selector */
  subject: string
  route: RouteStep[]
}

export const archRequests: ArchRequest[] = [
  {
    id: 'lv',
    label: 'Show me the left ventricle',
    subject: 'Biology',
    route: [
      { module: 'context', call: 'context.get(learner="current", scene="heart")' },
      { module: 'retrieval', call: 'retrieve(topic="cardiac anatomy", part="LV")' },
      { module: 'visualization', call: 'visualize(model="heart", focus="LV", isolate=true)' },
      { module: 'tutor', call: 'explain(context=[retrieved, scene_state])' },
    ],
  },
  {
    id: 'quiz',
    label: 'Quiz me on circulation',
    subject: 'Biology',
    route: [
      { module: 'context', call: 'context.history(topic="circulation")' },
      { module: 'retrieval', call: 'retrieve(topic="pulmonary vs systemic circuit")' },
      { module: 'assessment', call: 'assess.generate(kind="quiz", items=3, focus=gaps)' },
      { module: 'tools', call: 'tools.quiz(render=inline)' },
      { module: 'tutor', call: 'explain(context=[answers, misconceptions])' },
    ],
  },
  {
    id: 'gravity',
    label: 'What if gravity doubled?',
    subject: 'Physics',
    route: [
      { module: 'retrieval', call: 'retrieve(topic="orbital mechanics", law="v = √(GM/r)")' },
      { module: 'simulation', call: 'simulate(system="orbit", G=2·G₀)' },
      { module: 'visualization', call: 'visualize(scene="orbit", compare=["G₀", "2·G₀"])' },
      { module: 'tools', call: 'tools.graph(x="r", y="period")' },
      { module: 'tutor', call: 'explain(context=[sim_result, graph])' },
    ],
  },
]

export const archCopy = {
  index: '05',
  eyebrow: 'How it works',
  lede: 'One tutor, many specialised modules. A question is routed through only the capabilities it needs — then answered in the scene, not beside it.',
  proposedTitle: 'Proposed architecture',
  proposedNote: 'Modules are designed to be exposed as MCP-style tools; not all are implemented yet.',
  mcpNote: 'MCP connects the tutor to tools; the visualization engine renders the scene separately.',
  traceBadge: 'Scripted trace · no live AI',
  hint: 'Hover or focus a module to read what it does.',
} as const

export const statusLabel: Record<ModuleStatus, string> = {
  prototype: 'Prototype',
  proposed: 'Proposed',
}
