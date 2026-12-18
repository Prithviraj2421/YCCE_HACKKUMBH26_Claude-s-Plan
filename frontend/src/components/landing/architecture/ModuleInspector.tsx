import { archCopy, moduleById, type ArchModuleId } from '@/data/architecture'
import { StatusTag } from './StatusTag'

/** One-line read-out under the diagram for the hovered / focused module. */
export function ModuleInspector({ id }: { id: ArchModuleId | null }) {
  const m = id ? moduleById[id] : null
  return (
    <div
      id="arch-inspector"
      aria-live="polite"
      className="flex min-h-[3.25rem] flex-col gap-2 border-t border-hairline pt-4 md:flex-row md:items-baseline md:gap-6"
    >
      {m ? (
        <>
          <span className="flex shrink-0 items-center gap-3 font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-porcelain">
            <span className="text-accent/80">{m.code}</span>
            {m.name}
            <StatusTag status={m.status} />
          </span>
          <span className="text-[0.9rem] leading-relaxed text-stone">
            {m.description}
            <span className="ml-2 font-mono text-[0.6875rem] text-ash">tool: {m.tool}</span>
          </span>
        </>
      ) : (
        <span className="font-mono text-[0.6875rem] text-ash">{archCopy.hint}</span>
      )}
    </div>
  )
}
