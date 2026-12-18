import { useId, useState, type KeyboardEvent } from 'react'
import { cx } from '@/components/ui'
import { TopicTree } from './TopicTree'
import { TutorPanel } from './TutorPanel'
import type { StudioState } from './useStudioState'

const TABS = [
  { id: 'tutor', label: 'Tutor' },
  { id: 'concepts', label: 'Concepts' },
] as const
type Tab = (typeof TABS)[number]['id']

/** Narrow screens: tree and tutor collapse into tabs below the canvas. */
export function MobilePanels({ s }: { s: StudioState }) {
  const [tab, setTab] = useState<Tab>('tutor')
  const base = useId()
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next = tab === 'tutor' ? 'concepts' : 'tutor'
    setTab(next)
    document.getElementById(`${base}-tab-${next}`)?.focus()
  }
  return (
    <div className="border-t border-hairline">
      <div role="tablist" aria-label="Studio panels" className="flex border-b border-hairline" onKeyDown={onKey}>
        {TABS.map((t) => {
          const active = t.id === tab
          return (
            <button
              key={t.id}
              id={`${base}-tab-${t.id}`}
              role="tab"
              type="button"
              aria-selected={active}
              aria-controls={`${base}-panel-${t.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={cx(
                'annot relative flex-1 py-3.5 transition-colors duration-300',
                active ? 'text-porcelain' : 'text-ash hover:text-stone',
              )}
            >
              {t.label}
              {active && <span aria-hidden className="absolute inset-x-6 bottom-0 h-px bg-accent" />}
            </button>
          )
        })}
      </div>
      <div
        id={`${base}-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`${base}-tab-${tab}`}
        className={tab === 'tutor' ? 'h-[420px]' : 'max-h-[480px] overflow-y-auto'}
      >
        {tab === 'tutor' ? (
          <TutorPanel selected={s.selected} messages={s.messages} composing={s.composing} />
        ) : (
          <TopicTree selected={s.selected} onSelect={s.select} onHover={s.setHovered} />
        )}
      </div>
    </div>
  )
}
