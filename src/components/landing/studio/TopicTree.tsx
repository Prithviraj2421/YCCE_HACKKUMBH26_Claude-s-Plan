import { useState } from 'react'
import { heartPartOrder, heartParts, type HeartPart } from '@/data/heart'
import { studioDefaultExpanded, studioTopics, type TopicNode } from '@/data/studio'
import { cx } from '@/components/ui'

type Props = {
  selected: HeartPart | null
  onSelect: (p: HeartPart) => void
  onHover: (p: HeartPart | null) => void
}

/**
 * Left rail: the concept hierarchy (expand / collapse) with the loaded
 * specimen's structures listed beneath it. The structure list is also the
 * keyboard-accessible alternative to picking parts on the canvas.
 */
export function TopicTree({ selected, onSelect, onHover }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(studioDefaultExpanded))
  const toggle = (id: string) =>
    setExpanded((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  return (
    <nav aria-label="Concept map" className="flex h-full flex-col gap-6 overflow-y-auto p-5">
      <div>
        <p className="annot mb-3 text-ash">Concepts</p>
        <ul role="tree" aria-label="Topics" className="flex flex-col gap-0.5">
          {studioTopics.map((n) => (
            <TreeItem key={n.id} node={n} depth={0} expanded={expanded} onToggle={toggle} />
          ))}
        </ul>
      </div>
      <div className="rule" />
      <div>
        <p className="annot mb-3 text-ash">Structures · heart</p>
        <ul className="flex flex-col">
          {heartPartOrder.map((p) => {
            const info = heartParts[p]
            const active = p === selected
            return (
              <li key={p}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelect(p)}
                  onMouseEnter={() => onHover(p)}
                  onMouseLeave={() => onHover(null)}
                  onFocus={() => onHover(p)}
                  onBlur={() => onHover(null)}
                  className={cx(
                    'group flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-[0.8125rem] transition-colors duration-300',
                    active ? 'bg-white/[0.04] text-porcelain' : 'text-stone hover:text-porcelain',
                  )}
                >
                  <span
                    aria-hidden
                    className={cx(
                      'h-1.5 w-1.5 shrink-0 rounded-full',
                      info.blood === 'oxygenated' ? 'bg-sci-blood/70' : 'bg-sci-vein/80',
                    )}
                  />
                  <span className={cx('w-6 font-mono text-[0.625rem] tracking-[0.1em]', active ? 'text-accent' : 'text-ash')}>
                    {info.code}
                  </span>
                  <span className="truncate">{info.label}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </nav>
  )
}

function TreeItem({
  node,
  depth,
  expanded,
  onToggle,
}: {
  node: TopicNode
  depth: number
  expanded: Set<string>
  onToggle: (id: string) => void
}) {
  const hasChildren = !!node.children?.length
  const open = expanded.has(node.id)
  const pad = { paddingLeft: `${depth * 14 + 4}px` }

  if (hasChildren) {
    return (
      <li role="treeitem" aria-expanded={open} aria-selected={false}>
        <button
          type="button"
          onClick={() => onToggle(node.id)}
          style={pad}
          className="flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-[0.8125rem] text-stone transition-colors duration-300 hover:text-porcelain"
        >
          <span
            aria-hidden
            className={cx(
              'inline-block h-1.5 w-1.5 border-r border-t border-current transition-transform duration-500 ease-[var(--ease-cinema)]',
              open ? 'rotate-[135deg]' : 'rotate-45',
            )}
          />
          {node.label}
        </button>
        {open && (
          <ul role="group" className="flex flex-col gap-0.5">
            {node.children!.map((c) => (
              <TreeItem key={c.id} node={c} depth={depth + 1} expanded={expanded} onToggle={onToggle} />
            ))}
          </ul>
        )}
      </li>
    )
  }

  const active = node.status === 'active'
  return (
    <li role="treeitem" aria-selected={active} aria-disabled={!active || undefined}>
      <div
        style={pad}
        className={cx(
          'flex items-center justify-between gap-2 rounded-md py-1.5 pr-2 text-[0.8125rem]',
          active ? 'bg-white/[0.04] text-porcelain' : 'text-ash',
        )}
      >
        <span className="flex items-center gap-2">
          <span aria-hidden className={cx('h-px w-2', active ? 'bg-accent' : 'bg-hairline')} />
          {node.label}
        </span>
        {active ? (
          <span className="font-mono text-[0.5625rem] uppercase tracking-[0.14em] text-accent">Open</span>
        ) : (
          <span className="font-mono text-[0.5625rem] uppercase tracking-[0.14em] text-ash">Coming</span>
        )}
      </div>
    </li>
  )
}
