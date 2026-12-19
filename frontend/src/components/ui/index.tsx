import type { ButtonHTMLAttributes, ReactNode } from 'react'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export { cx }

/* ------------------------------------------------------------------ Button */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'quiet'
  href?: string
  children: ReactNode
  /** show the trailing arrow glyph */
  arrow?: boolean
}
/**
 * primary: porcelain pill on dark, the one CTA per screen.
 * ghost: hairline outline.  quiet: text-only with underline on hover.
 */
export function Button({ variant = 'primary', href, children, arrow, className, ...rest }: BtnProps) {
  const base =
    'group relative inline-flex items-center gap-3 whitespace-nowrap text-[0.9rem] font-medium tracking-[-0.005em] transition-[background,color,border-color,transform] duration-500 ease-[var(--ease-cinema)] select-none'
  const styles = {
    primary:
      'h-12 rounded-full bg-porcelain pl-6 pr-5 text-obsidian hover:bg-[#2b2e31] active:scale-[0.98]',
    ghost:
      'h-11 rounded-full border border-hairline bg-transparent px-5 text-porcelain hover:border-stone/60 hover:bg-black/[0.03]',
    quiet: 'h-9 px-0 text-stone hover:text-porcelain',
  }[variant]
  const inner = (
    <>
      <span>{children}</span>
      {arrow && (
        <span
          aria-hidden
          className="relative inline-block h-[1px] w-4 bg-current transition-[width] duration-500 ease-[var(--ease-cinema)] group-hover:w-6 after:absolute after:right-0 after:top-[-3px] after:h-[7px] after:w-[7px] after:rotate-45 after:border-r after:border-t after:border-current"
        />
      )}
    </>
  )
  if (href)
    return (
      <a href={href} className={cx(base, styles, className)}>
        {inner}
      </a>
    )
  return (
    <button className={cx(base, styles, className)} {...rest}>
      {inner}
    </button>
  )
}

/* -------------------------------------------------------------- Annotation */
/** Small mono scientific label. Optional index like "01". */
export function Annotation({ index, children, className }: { index?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('annot flex items-center gap-3', className)}>
      {index && <span className="text-accent">{index}</span>}
      {index && <span className="h-px w-6 bg-hairline" />}
      <span>{children}</span>
    </div>
  )
}

/* -------------------------------------------------------- SectionHeading */
/**
 * Editorial heading: mono eyebrow + serif headline (+ optional lede).
 * Use <em> inside title for the italic serif emphasis.
 */
export function SectionHeading({
  index,
  eyebrow,
  title,
  lede,
  align = 'left',
  className,
}: {
  index?: string
  eyebrow: string
  title: ReactNode
  lede?: ReactNode
  align?: 'left' | 'center'
  className?: string
}) {
  return (
    <header className={cx('flex flex-col gap-6', align === 'center' && 'items-center text-center', className)}>
      <Annotation index={index}>{eyebrow}</Annotation>
      <h2 className="font-serif text-headline text-porcelain [&_em]:italic [&_em]:text-accent">{title}</h2>
      {lede && <p className="max-w-[46ch] text-[1.05rem] leading-relaxed text-stone">{lede}</p>}
    </header>
  )
}

/* -------------------------------------------------------------- DemoBadge */
/**
 * Honest labelling. Every scripted / simulated demo carries one of these so
 * nothing is mistaken for a live backend.
 */
export function DemoBadge({ children = 'Interactive demo · scripted, no live AI', className }: { children?: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        'annot inline-flex items-center gap-2 rounded-full border border-hairline bg-obsidian/60 px-3 py-1.5 text-[0.625rem] backdrop-blur-sm',
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-accent/80" />
      {children}
    </span>
  )
}

/* ----------------------------------------------------------- Chip / Toggle */
export function Chip({
  active,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      aria-pressed={active}
      className={cx(
        'h-8 rounded-full border px-3.5 font-mono text-[0.6875rem] uppercase tracking-[0.12em] transition-colors duration-300',
        active
          ? 'border-accent/60 bg-accent/10 text-porcelain'
          : 'border-hairline text-stone hover:border-stone/50 hover:text-porcelain',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

/* -------------------------------------------------------------- Slider */
/** Thin precision slider, accessible native range input. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  unit,
  onChange,
  format,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (v: number) => void
  format?: (v: number) => string
}) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <label className="flex w-full flex-col gap-2.5">
      <span className="flex items-baseline justify-between">
        <span className="annot">{label}</span>
        <span className="font-mono text-xs tabular-nums text-porcelain">
          {format ? format(value) : value.toFixed(2)}
          {unit && <span className="ml-1 text-stone">{unit}</span>}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="drishya-range h-4 w-full cursor-pointer appearance-none bg-transparent"
        style={{ ['--pct' as string]: `${pct}%` }}
      />
    </label>
  )
}

/** Thin container with the site's max width and gutters. */
export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('mx-auto w-full max-w-[1440px] px-6 md:px-10 lg:px-14', className)}>{children}</div>
}
