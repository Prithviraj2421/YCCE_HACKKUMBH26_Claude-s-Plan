import { Chip, Slider } from '@/components/ui'
import { molecules, type MoleculeId, type SurfaceFn } from '@/components/three/specimens'
import { elementStyle } from '@/data/molecules'
import { moleculeOptions, surfaceOptions, type StemDomainId } from '@/data/stem'

export type DomainControlsProps = {
  domain: StemDomainId
  molecule: MoleculeId
  onMolecule: (m: MoleculeId) => void
  atom: number | null
  onAtom: (i: number | null) => void
  gearSpeed: number
  onGearSpeed: (v: number) => void
  exploded: number
  onExploded: (v: number) => void
  surface: SurfaceFn
  onSurface: (f: SurfaceFn) => void
}

/** Per-domain instrument controls shown beneath the stage. */
export function DomainControls(p: DomainControlsProps) {
  switch (p.domain) {
    case 'science':
      return <ScienceControls {...p} />
    case 'technology':
      return (
        <p className="annot leading-relaxed">
          One source node · visited nodes light level by level, in order of distance · the traversal loops
        </p>
      )
    case 'engineering':
      return (
        <div className="grid w-full gap-6 sm:grid-cols-2 sm:gap-10">
          <Slider label="Input speed" value={p.gearSpeed} min={0} max={2} step={0.05} unit="×" onChange={p.onGearSpeed} />
          <Slider
            label="Exploded view"
            value={p.exploded}
            min={0}
            max={1}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}`}
            unit="%"
            onChange={p.onExploded}
          />
        </div>
      )
    case 'mathematics': {
      const current = surfaceOptions.find((s) => s.id === p.surface) ?? surfaceOptions[0]
      return (
        <div className="flex w-full flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Surface function">
            {surfaceOptions.map((s) => (
              <Chip key={s.id} active={s.id === p.surface} onClick={() => p.onSurface(s.id)}>
                {s.label}
              </Chip>
            ))}
          </div>
          <p className="flex flex-col gap-1 md:items-end" aria-live="polite">
            <span className="font-mono text-[0.95rem] tracking-[-0.01em] text-porcelain">{current.formula}</span>
            <span className="annot text-ash">{current.note}</span>
          </p>
        </div>
      )
    }
  }
}

function ScienceControls({ molecule, onMolecule, atom, onAtom }: DomainControlsProps) {
  const def = molecules.find((m) => m.id === molecule) ?? molecules[0]
  const count = def.atoms.length
  const a = atom !== null ? def.atoms[atom] : undefined
  const step = (dir: 1 | -1) => onAtom(atom === null ? (dir === 1 ? 0 : count - 1) : (atom + dir + count) % count)

  return (
    <div className="flex w-full flex-col gap-5 md:flex-row md:items-center md:justify-between">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Molecule">
        {moleculeOptions.map((m) => (
          <Chip
            key={m.id}
            active={m.id === molecule}
            onClick={() => {
              onMolecule(m.id)
              onAtom(null)
            }}
          >
            {m.label}
          </Chip>
        ))}
        <span className="annot ml-2 text-ash">{def.formula}</span>
      </div>

      <div className="flex items-center gap-4">
        <p className="min-w-[13ch] text-right" aria-live="polite">
          {a ? (
            <>
              <span className="block font-serif text-[1.35rem] leading-none text-porcelain">{elementStyle[a.el].name}</span>
              <span className="annot">
                {a.label ?? a.el} · atom {String((atom ?? 0) + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
              </span>
            </>
          ) : (
            <span className="annot">Select an atom</span>
          )}
        </p>
        <div className="flex gap-1.5">
          <StepButton label="Previous atom" onClick={() => step(-1)} glyph="‹" />
          <StepButton label="Next atom" onClick={() => step(1)} glyph="›" />
        </div>
      </div>
    </div>
  )
}

function StepButton({ label, glyph, onClick }: { label: string; glyph: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid h-9 w-9 place-items-center rounded-full border border-hairline font-mono text-stone transition-colors duration-300 hover:border-stone/50 hover:text-porcelain"
    >
      <span aria-hidden>{glyph}</span>
    </button>
  )
}
