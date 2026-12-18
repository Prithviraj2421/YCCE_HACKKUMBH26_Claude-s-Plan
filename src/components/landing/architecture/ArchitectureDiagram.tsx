import { memo, useMemo } from 'react'
import { motion } from 'motion/react'
import { cx } from '@/components/ui'
import { EASE } from '@/components/motion'
import { archModules, DIAGRAM, tutor, type ArchModule, type ArchModuleId } from '@/data/architecture'
import { curve, STEP_MS, type RoutePlayer } from './useRoutePlayer'
import { StatusTag } from './StatusTag'

const ACCENT = 'var(--color-accent)'
const HAIR = 'var(--color-hairline)'
const ASH = 'var(--color-ash)'

type Props = {
  player: RoutePlayer
  reduced: boolean
  inspect: ArchModuleId | null
  onInspect: (id: ArchModuleId | null) => void
  onPin: (id: ArchModuleId) => void
}

/**
 * Desktop / tablet diagram. SVG draws the hairline wiring and travelling
 * packets; nodes are real <button>s laid over the SVG in percentage space
 * so they stay keyboard-operable and crisp at any width.
 */
export function ArchitectureDiagram({ player, reduced, inspect, onInspect, onPin }: Props) {
  const { request, step, runId, current } = player
  const paths = useMemo(
    () =>
      archModules.map((m) => ({
        id: m.id,
        out: curve(tutor.x, tutor.y, m.x, m.y),
        back: curve(tutor.x, tutor.y, m.x, m.y, true),
      })),
    [],
  )

  const packetFor = current && current !== 'tutor' ? paths.find((p) => p.id === current) : null
  const halfSec = (STEP_MS / 1000) * 0.42

  return (
    <div className="relative aspect-[1000/600] w-full select-none">
      <svg
        viewBox={`0 0 ${DIAGRAM.w} ${DIAGRAM.h}`}
        className="absolute inset-0 h-full w-full overflow-visible"
        aria-hidden
        fill="none"
      >
        <Frame />

        {/* MCP tool interface boundary */}
        <ellipse cx={tutor.x} cy={tutor.y} rx={236} ry={206} stroke={HAIR} strokeDasharray="2 6" />
        <text x={tutor.x} y={tutor.y - 214} textAnchor="middle" className="fill-ash font-mono" fontSize={10} letterSpacing="0.14em">
          MCP · TOOL INTERFACE (PROPOSED)
        </text>

        {/* visualization engine → scene, rendered separately */}
        <path d="M825,78 L825,30 L905,30" stroke={HAIR} strokeDasharray="3 4" />
        <text x={912} y={33} className="fill-ash font-mono" fontSize={9.5} letterSpacing="0.12em">
          SCENE
        </text>

        {/* wiring */}
        {paths.map((p) => {
          const order = player.orderOf(p.id)
          const inRoute = order >= 0
          const isReached = inRoute && order <= step
          const stroke = !request ? ASH : isReached ? ACCENT : inRoute ? 'var(--color-accent-dim)' : HAIR
          const opacity = !request ? 0.7 : isReached ? 0.85 : inRoute ? 0.55 : 0.6
          return (
            <g key={p.id}>
              <path
                d={p.out}
                stroke={stroke}
                strokeOpacity={opacity}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
                style={{ transition: 'stroke 0.6s var(--ease-cinema), stroke-opacity 0.6s var(--ease-cinema)' }}
              />
            </g>
          )
        })}

        {/* packets — a short dash out to the module and back */}
        {!reduced && packetFor && (
          <g key={`${runId}-${step}`}>
            <motion.path
              d={packetFor.out}
              stroke={ACCENT}
              strokeWidth={2}
              strokeLinecap="round"
              initial={{ pathLength: 0.06, pathOffset: 0, opacity: 0 }}
              animate={{ pathOffset: 0.94, opacity: [0, 1, 1, 0] }}
              transition={{ duration: halfSec, ease: EASE }}
            />
            <motion.path
              d={packetFor.back}
              stroke={ACCENT}
              strokeWidth={2}
              strokeLinecap="round"
              initial={{ pathLength: 0.06, pathOffset: 0, opacity: 0 }}
              animate={{ pathOffset: 0.94, opacity: [0, 1, 1, 0] }}
              transition={{ duration: halfSec, ease: EASE, delay: halfSec + 0.12 }}
            />
          </g>
        )}

        {/* tutor composing the answer: a single expanding hairline ring */}
        {!reduced && current === 'tutor' && (
          <motion.ellipse
            key={`ring-${runId}`}
            cx={tutor.x}
            cy={tutor.y}
            stroke={ACCENT}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            initial={{ rx: 96, ry: 40, opacity: 0.7 }}
            animate={{ rx: 150, ry: 74, opacity: 0 }}
            transition={{ duration: 1.3, ease: EASE }}
          />
        )}
      </svg>

      <TutorNode
        active={current === 'tutor'}
        engaged={!!request}
        inspected={inspect === 'tutor'}
        onInspect={onInspect}
        onPin={onPin}
      />
      {archModules.map((m) => {
        const order = player.orderOf(m.id)
        return (
          <ModuleNode
            key={m.id}
            m={m}
            order={order}
            state={
              !request
                ? 'idle'
                : current === m.id
                  ? 'current'
                  : player.reached(m.id)
                    ? 'reached'
                    : order >= 0
                      ? 'upcoming'
                      : 'dim'
            }
            inspected={inspect === m.id}
            onInspect={onInspect}
            onPin={onPin}
          />
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ nodes */

type NodeState = 'idle' | 'current' | 'reached' | 'upcoming' | 'dim'

const pos = (m: ArchModule) => ({ left: `${(m.x / DIAGRAM.w) * 100}%`, top: `${(m.y / DIAGRAM.h) * 100}%` })

const ModuleNode = memo(function ModuleNode({
  m,
  order,
  state,
  inspected,
  onInspect,
  onPin,
}: {
  m: ArchModule
  order: number
  state: NodeState
  inspected: boolean
  onInspect: (id: ArchModuleId | null) => void
  onPin: (id: ArchModuleId) => void
}) {
  return (
    <button
      type="button"
      style={pos(m)}
      onMouseEnter={() => onInspect(m.id)}
      onMouseLeave={() => onInspect(null)}
      onFocus={() => onInspect(m.id)}
      onBlur={() => onInspect(null)}
      onClick={() => onPin(m.id)}
      aria-describedby="arch-inspector"
      aria-label={`${m.name}, ${m.status}${order >= 0 ? `, step ${order + 1} of the active route` : ''}`}
      className={cx(
        'absolute flex w-[clamp(118px,15.5%,172px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-1.5 rounded-[3px] border bg-obsidian px-3 py-2.5 text-left',
        'transition-[border-color,opacity,color] duration-500 ease-[var(--ease-cinema)]',
        state === 'current' && 'border-accent text-porcelain',
        state === 'reached' && 'border-accent/55 text-porcelain',
        state === 'upcoming' && 'border-accent-dim/40 text-stone',
        state === 'idle' && 'border-hairline text-porcelain/90 hover:border-stone/50',
        state === 'dim' && 'border-hairline text-stone opacity-40 hover:opacity-90',
        inspected && 'border-stone/70 opacity-100',
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="font-mono text-[0.5625rem] tracking-[0.14em] text-accent/80">{m.code}</span>
        {order >= 0 && state !== 'idle' ? (
          <span className="font-mono text-[0.5625rem] tabular-nums tracking-[0.1em] text-stone">
            {String(order + 1).padStart(2, '0')}
          </span>
        ) : (
          <StatusTag status={m.status} />
        )}
      </span>
      <span className="font-mono text-[0.6875rem] uppercase leading-tight tracking-[0.1em]">{m.name}</span>
    </button>
  )
})

function TutorNode({
  active,
  engaged,
  inspected,
  onInspect,
  onPin,
}: {
  active: boolean
  engaged: boolean
  inspected: boolean
  onInspect: (id: ArchModuleId | null) => void
  onPin: (id: ArchModuleId) => void
}) {
  return (
    <button
      type="button"
      style={pos(tutor)}
      onMouseEnter={() => onInspect('tutor')}
      onMouseLeave={() => onInspect(null)}
      onFocus={() => onInspect('tutor')}
      onBlur={() => onInspect(null)}
      onClick={() => onPin('tutor')}
      aria-describedby="arch-inspector"
      aria-label="AI Tutor, orchestrator, proposed"
      className={cx(
        'absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 rounded-full border bg-obsidian px-7 py-3.5',
        'transition-[border-color] duration-500 ease-[var(--ease-cinema)]',
        active ? 'border-accent' : engaged ? 'border-accent/45' : 'border-stone/40',
        inspected && 'border-stone/80',
      )}
    >
      <span className="font-serif text-[1.45rem] leading-none text-porcelain">
        AI <em className="text-accent">Tutor</em>
      </span>
      <span className="font-mono text-[0.5625rem] uppercase tracking-[0.18em] text-stone">{tutor.code} · orchestrator</span>
    </button>
  )
}

/* ------------------------------------------------------------------ frame */

/** Corner crosshairs + edge ticks — a technical-drawing sheet. */
function Frame() {
  const { w, h } = DIAGRAM
  const corners: [number, number][] = [
    [8, 8],
    [w - 8, 8],
    [8, h - 8],
    [w - 8, h - 8],
  ]
  const ticks = Array.from({ length: 21 }, (_, i) => (i * w) / 20)
  return (
    <g stroke={HAIR}>
      {corners.map(([x, y], i) => (
        <g key={i}>
          <line x1={x - 6} y1={y} x2={x + 6} y2={y} />
          <line x1={x} y1={y - 6} x2={x} y2={y + 6} />
        </g>
      ))}
      {ticks.map((x, i) => (
        <line key={i} x1={x} y1={h} x2={x} y2={h - (i % 5 === 0 ? 8 : 4)} />
      ))}
      <text x={14} y={h - 16} className="fill-ash font-mono" stroke="none" fontSize={9.5} letterSpacing="0.14em">
        FIG. 06 — REQUEST ROUTING
      </text>
    </g>
  )
}
