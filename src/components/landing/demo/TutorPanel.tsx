import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Chip, Slider, cx } from '@/components/ui'
import { EASE } from '@/components/motion'
import { heartPartOrder, heartParts, type HeartPart } from '@/data/heart'
import { elementStyle, molecules, type MoleculeId } from '@/data/molecules'
import { ORBIT_BASE_SECONDS, demoScripts, relativePeriod } from '@/data/demoScripts'
import type { StageState } from './DemoStage'

type Props = {
  state: StageState
  /** Explanation visible (step 05 reached). */
  explained: boolean
  /** Controls live (step 06 reached). */
  interactive: boolean
  reduced: boolean
  onHeartSelect: (p: HeartPart) => void
  onBpm: (v: number) => void
  onIsolate: (v: boolean) => void
  onMolecule: (id: MoleculeId) => void
  onAtomSelect: (i: number) => void
  onOrbit: (patch: Partial<StageState['orbit']>) => void
  onReset: () => void
}

function Block({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('flex flex-col gap-3 border-t border-hairline pt-4', className)}>
      <span className="annot">{label}</span>
      {children}
    </div>
  )
}

/** A scripted question the student can "ask" about the current selection. */
function SuggestedQA({ question, answer, reduced }: { question: string; answer: string; reduced: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="group flex items-start gap-2 text-left text-[0.875rem] leading-snug text-porcelain"
      >
        <span className="mt-[0.2em] font-mono text-[0.625rem] text-accent">Q</span>
        <span className="underline decoration-hairline underline-offset-4 transition-colors group-hover:decoration-accent">{question}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.p
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: EASE }}
            className="flex gap-2 text-[0.8125rem] leading-relaxed text-stone"
          >
            <span className="mt-[0.2em] font-mono text-[0.625rem] text-porcelain">A</span>
            <span>{answer}</span>
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

function HeartContext({ state, reduced, interactive, onHeartSelect, onBpm, onIsolate }: Props) {
  const sel = state.heart.selected
  const info = sel ? heartParts[sel] : null
  return (
    <>
      <Block label="Context">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 items-center rounded-full border border-accent/50 bg-accent/10 px-2.5 font-mono text-[0.625rem] uppercase tracking-[0.12em] text-porcelain">
            {info ? `${info.code} · ${info.label}` : demoScripts.heart.contextDefault}
          </span>
          {info && (
            <span className={cx('font-mono text-[0.5625rem] uppercase tracking-[0.14em]', info.blood === 'oxygenated' ? 'text-sci-blood' : 'text-sci-vein')}>
              {info.blood}
            </span>
          )}
        </div>
        {info ? (
          <>
            <p className="text-[0.8125rem] leading-relaxed text-stone">{info.summary}</p>
            <SuggestedQA key={sel} question={info.question} answer={info.answer} reduced={reduced} />
          </>
        ) : (
          <p className="text-[0.8125rem] leading-relaxed text-ash">Select a part in the specimen or below — the tutor follows what you are looking at.</p>
        )}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select a heart part">
          {heartPartOrder.map((p) => (
            <Chip key={p} active={sel === p} disabled={!interactive} onClick={() => onHeartSelect(p)} className="h-7 px-2.5 text-[0.625rem] disabled:opacity-40" title={heartParts[p].label}>
              {heartParts[p].code}
            </Chip>
          ))}
          <Chip active={state.heart.isolate} disabled={!interactive || !sel} onClick={() => onIsolate(!state.heart.isolate)} className="h-7 px-2.5 text-[0.625rem] disabled:opacity-40">
            Isolate
          </Chip>
        </div>
      </Block>
      <Block label="Parameter">
        <Slider label="Heart rate" value={state.heart.bpm} min={40} max={140} step={1} unit="bpm" format={(v) => v.toFixed(0)} onChange={onBpm} />
        <span className="font-mono text-[0.625rem] text-ash">
          {state.heart.bpm < 60 ? 'resting, athletic' : state.heart.bpm <= 100 ? 'typical resting range' : 'exercise'} · cycle{' '}
          {(60 / state.heart.bpm).toFixed(2)} s
        </span>
      </Block>
    </>
  )
}

function MoleculeContext({ state, interactive, onMolecule, onAtomSelect }: Props) {
  const def = molecules.find((m) => m.id === state.molecule.id) ?? molecules[0]
  const idx = state.molecule.atom
  const atom = idx !== null ? def.atoms[idx] : null
  const neighbours =
    idx !== null
      ? def.bonds
          .filter((b) => b.a === idx || b.b === idx)
          .map((b) => ({ el: def.atoms[b.a === idx ? b.b : b.a].el, order: b.order }))
      : []
  const bondCount = neighbours.reduce((s, n) => s + n.order, 0)
  return (
    <>
      <Block label="Context">
        <span className="inline-flex h-6 w-fit items-center rounded-full border border-accent/50 bg-accent/10 px-2.5 font-mono text-[0.625rem] uppercase tracking-[0.12em] text-porcelain">
          {atom ? `${atom.label ?? atom.el} · ${elementStyle[atom.el].name}` : `${def.name} · ${def.formula}`}
        </span>
        <p className="text-[0.8125rem] leading-relaxed text-stone">
          {atom
            ? `${elementStyle[atom.el].name} here forms ${bondCount} bond${bondCount === 1 ? '' : 's'} — ${neighbours
                .map((n) => `${n.order === 2 ? 'double' : 'single'} to ${n.el}`)
                .join(', ')}.`
            : 'Select an atom to see how many bonds it forms and what it is bonded to.'}
        </p>
        <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto pr-1" role="group" aria-label="Select an atom">
          {def.atoms.map((a, i) => (
            <button
              key={i}
              type="button"
              disabled={!interactive}
              aria-pressed={idx === i}
              aria-label={`Atom ${i + 1}: ${elementStyle[a.el].name}`}
              onClick={() => onAtomSelect(i)}
              className={cx(
                'h-6 min-w-6 rounded border px-1 font-mono text-[0.625rem] transition-colors disabled:opacity-40',
                idx === i ? 'border-accent/60 text-porcelain' : 'border-hairline text-stone hover:text-porcelain',
              )}
            >
              {a.el}
            </button>
          ))}
        </div>
      </Block>
      <Block label="Parameter · molecule">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Switch molecule">
          {molecules.map((m) => (
            <Chip key={m.id} active={m.id === def.id} disabled={!interactive} onClick={() => onMolecule(m.id)} className="disabled:opacity-40">
              {m.name}
            </Chip>
          ))}
        </div>
        <span className="font-mono text-[0.625rem] text-ash">
          {def.formula} · {def.atoms.length} atoms · {def.bonds.length} bonds
        </span>
      </Block>
    </>
  )
}

function OrbitContext({ state, reduced, onOrbit }: Props) {
  const { mass, distance } = state.orbit
  const rel = relativePeriod(mass, distance)
  return (
    <>
      <Block label="Context">
        <span className="inline-flex h-6 w-fit items-center rounded-full border border-accent/50 bg-accent/10 px-2.5 font-mono text-[0.625rem] uppercase tracking-[0.12em] text-porcelain">
          Kepler’s third law · T² ∝ a³ / M
        </span>
        <SuggestedQA
          key="orbit"
          question="Why doesn’t the planet fall into the star?"
          answer="It is falling — constantly. But it also moves sideways so fast that the ground it falls toward keeps curving away. Too slow and it would spiral in; too fast and it would escape."
          reduced={reduced}
        />
      </Block>
      <Block label="Parameters">
        <Slider label="Star mass" value={mass} min={0.5} max={2} step={0.05} unit="M☉" format={(v) => v.toFixed(2)} onChange={(v) => onOrbit({ mass: v })} />
        <Slider label="Orbital distance" value={distance} min={0.6} max={1.6} step={0.05} unit="× a₀" format={(v) => v.toFixed(2)} onChange={(v) => onOrbit({ distance: v })} />
        <div className="flex items-baseline justify-between border-t border-hairline pt-3">
          <span className="annot">Relative period</span>
          <span className="font-mono text-sm tabular-nums text-porcelain">
            {rel.toFixed(2)}
            <span className="ml-1 text-stone">× T₀</span>
          </span>
        </div>
        <span className="font-mono text-[0.625rem] text-ash">≈ {(rel * ORBIT_BASE_SECONDS).toFixed(1)} s per orbit on screen</span>
      </Block>
    </>
  )
}

/** Right-hand tutor panel: explanation, selection context, topic parameter, reset. */
export function TutorPanel(props: Props) {
  const { state, explained, interactive, reduced, onReset } = props
  const script = demoScripts[state.topic]
  return (
    <aside aria-label="Tutor panel" className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <span className="annot flex items-center gap-2">
          <span className={cx('h-1.5 w-1.5 rounded-full', explained ? 'bg-accent' : 'bg-hairline')} />
          Tutor
        </span>
        <button
          type="button"
          onClick={onReset}
          disabled={!interactive}
          className="annot rounded-full border border-hairline px-3 py-1.5 transition-colors hover:border-stone/60 hover:text-porcelain disabled:opacity-40"
        >
          Reset
        </button>
      </div>

      <div className="min-h-[9rem]" aria-live="polite">
        <AnimatePresence mode="wait">
          {explained ? (
            <motion.div
              key={state.topic}
              initial={reduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.9, ease: EASE }}
              className="flex flex-col gap-3"
            >
              {script.explanation.map((p, i) => (
                <p key={i} className={cx('leading-relaxed', i === 0 ? 'text-[0.95rem] text-porcelain' : 'text-[0.8125rem] text-stone')}>
                  {p}
                </p>
              ))}
            </motion.div>
          ) : (
            <motion.p key="wait" initial={false} exit={{ opacity: 0 }} className="text-[0.8125rem] text-ash">
              The explanation appears once the experience is rendered.
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <motion.div
        className={cx('flex flex-col gap-5', !interactive && 'pointer-events-none')}
        animate={{ opacity: interactive ? 1 : 0.35 }}
        transition={{ duration: reduced ? 0 : 0.6, ease: EASE }}
        inert={!interactive}
      >
        {state.topic === 'heart' && <HeartContext {...props} />}
        {state.topic === 'molecule' && <MoleculeContext {...props} />}
        {state.topic === 'orbit' && <OrbitContext {...props} />}
      </motion.div>
    </aside>
  )
}
