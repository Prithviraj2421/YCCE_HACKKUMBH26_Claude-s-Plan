import { studioPath } from '@/data/studio'

/** Tiny app-window chrome: three hairline dots and a mono path. */
export function WindowChrome() {
  return (
    <div className="flex h-10 items-center gap-4 border-b border-hairline px-4">
      <div aria-hidden className="flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-2 w-2 rounded-full border border-hairline" />
        ))}
      </div>
      <p className="min-w-0 truncate font-mono text-[0.6875rem] tracking-[0.04em] text-ash">
        {studioPath.map((seg, i) => (
          <span key={seg}>
            {i > 0 && <span className="px-1.5 text-hairline">/</span>}
            <span className={i === studioPath.length - 1 ? 'text-stone' : undefined}>{seg}</span>
          </span>
        ))}
      </p>
      <span className="ml-auto hidden font-mono text-[0.625rem] uppercase tracking-[0.14em] text-ash sm:inline">
        Preview build
      </span>
    </div>
  )
}
