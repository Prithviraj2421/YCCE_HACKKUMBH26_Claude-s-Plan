import type { ReactNode } from 'react'
import { circulationTour, heartParts } from '@/data/heart'
import { Chip, cx } from '@/components/ui'
import type { StudioState } from './useStudioState'

const BPM_MIN = 40
const BPM_MAX = 140
const BPM_STEP = 8

/** Bottom bar: heartbeat, bpm, view toggles and the circulation timeline. */
export function StudioControls({ s }: { s: StudioState }) {
  const last = circulationTour.length - 1
  const step = s.tourStep
  const pct = step < 0 ? 0 : (step / last) * 100
  const caption = step >= 0 ? circulationTour[step].caption : 'Scrub to follow blood through the heart.'

  return (
    <div className="flex flex-col gap-4 border-t border-hairline px-4 py-4 md:px-5 xl:flex-row xl:items-center xl:gap-6">
      {/* heartbeat */}
      <div className="flex items-center gap-3">
        <IconButton
          label={s.playing ? 'Pause heartbeat' : 'Play heartbeat'}
          onClick={() => s.setPlaying(!s.playing)}
        >
          {s.playing ? <PauseGlyph /> : <PlayGlyph />}
        </IconButton>
        <div className="flex items-center gap-1" role="group" aria-label="Heart rate">
          <StepButton label="Decrease heart rate" disabled={s.bpm <= BPM_MIN} onClick={() => s.setBpm(Math.max(BPM_MIN, s.bpm - BPM_STEP))}>
            −
          </StepButton>
          <output aria-live="polite" className="w-[4.5rem] text-center font-mono text-xs tabular-nums text-porcelain">
            {s.bpm}
            <span className="ml-1 text-stone">bpm</span>
          </output>
          <StepButton label="Increase heart rate" disabled={s.bpm >= BPM_MAX} onClick={() => s.setBpm(Math.min(BPM_MAX, s.bpm + BPM_STEP))}>
            +
          </StepButton>
        </div>
      </div>

      <span aria-hidden className="hidden h-6 w-px bg-hairline xl:block" />

      {/* view toggles */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="View options">
        <Chip active={s.labels} onClick={() => s.setLabels(!s.labels)}>
          Labels
        </Chip>
        <Chip active={s.flow} onClick={() => s.setFlow(!s.flow)}>
          Flow
        </Chip>
        <Chip
          active={s.isolate}
          onClick={() => s.setIsolate(!s.isolate)}
          title={s.selected ? undefined : 'Select a structure to isolate it'}
        >
          Isolate
        </Chip>
      </div>

      <span aria-hidden className="hidden h-6 w-px bg-hairline xl:block" />

      {/* circulation timeline */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <IconButton label={s.touring ? 'Pause circulation tour' : 'Play circulation tour'} onClick={s.toggleTour}>
          {s.touring ? <PauseGlyph /> : <PlayGlyph />}
        </IconButton>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="annot truncate text-[0.625rem]">
              {step >= 0 ? (
                <>
                  <span className="text-accent">{String(step + 1).padStart(2, '0')}</span>
                  <span className="text-ash"> / {String(last + 1).padStart(2, '0')} · </span>
                  {heartParts[circulationTour[step].part].label}
                </>
              ) : (
                'Circulation'
              )}
            </span>
          </div>
          <div className="relative">
            <input
              type="range"
              min={0}
              max={last}
              step={1}
              value={Math.max(0, step)}
              onChange={(e) => s.scrub(parseInt(e.target.value, 10))}
              onPointerDown={() => {
                if (step < 0) s.scrub(0)
              }}
              aria-label="Circulation timeline"
              aria-valuetext={step >= 0 ? `Stage ${step + 1}: ${heartParts[circulationTour[step].part].label}` : 'Not started'}
              className="drishya-range relative z-10 h-4 w-full cursor-pointer appearance-none bg-transparent"
              style={{ ['--pct' as string]: `${pct}%` }}
            />
            <div aria-hidden className="pointer-events-none absolute inset-x-[6px] top-[11px] flex justify-between">
              {circulationTour.map((t, i) => (
                <span key={t.part} className={cx('h-1.5 w-px', i <= step ? 'bg-accent/80' : 'bg-hairline')} />
              ))}
            </div>
          </div>
          <p className="truncate text-[0.75rem] text-stone" aria-hidden>
            {caption}
          </p>
        </div>
      </div>
    </div>
  )
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-hairline text-porcelain transition-colors duration-300 hover:border-stone/60"
    >
      {children}
    </button>
  )
}

function StepButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="grid h-7 w-7 place-items-center rounded-full font-mono text-sm text-stone transition-colors duration-300 hover:text-porcelain disabled:opacity-30"
    >
      {children}
    </button>
  )
}

const PlayGlyph = () => (
  <svg aria-hidden width="10" height="10" viewBox="0 0 10 10">
    <path d="M2 1.2 8.6 5 2 8.8Z" fill="currentColor" />
  </svg>
)
const PauseGlyph = () => (
  <svg aria-hidden width="10" height="10" viewBox="0 0 10 10">
    <rect x="2" y="1.5" width="1.6" height="7" fill="currentColor" />
    <rect x="6.4" y="1.5" width="1.6" height="7" fill="currentColor" />
  </svg>
)
