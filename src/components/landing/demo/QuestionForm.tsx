import { useId } from 'react'
import { Button, Chip } from '@/components/ui'
import { demoScripts, demoTopicOrder } from '@/data/demoScripts'

type Props = {
  value: string
  onChange: (v: string) => void
  onRun: (question: string) => void
  running: boolean
  onSkip: () => void
}

/** Large minimal question input with suggestion chips. Enter submits. */
export function QuestionForm({ value, onChange, onRun, running, onSkip }: Props) {
  const id = useId()
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        onRun(value)
      }}
    >
      <label htmlFor={id} className="annot">
        Ask a question
      </label>
      <div className="flex flex-col gap-4 border-b border-hairline pb-4 transition-colors focus-within:border-stone/70 md:flex-row md:items-end">
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={140}
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent font-serif text-[clamp(1.6rem,3.4vw,2.9rem)] leading-tight tracking-[-0.02em] text-porcelain placeholder:text-ash focus:outline-none focus-visible:outline-none"
          placeholder="How does the human heart work?"
        />
        <div className="flex shrink-0 items-center gap-3">
          {running && (
            <Button type="button" variant="quiet" onClick={onSkip}>
              Skip
            </Button>
          )}
          <Button type="submit" arrow disabled={!value.trim()} className="disabled:opacity-50">
            Run
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Suggested questions">
        <span className="annot mr-1 text-ash">Try</span>
        {demoTopicOrder.map((t) => {
          const q = demoScripts[t].question
          return (
            <Chip
              key={t}
              type="button"
              active={value.trim() === q}
              onClick={() => {
                onChange(q)
                onRun(q)
              }}
              className="h-auto min-h-8 whitespace-normal py-1.5 text-left normal-case tracking-[0.02em]"
            >
              {q}
            </Chip>
          )
        })}
      </div>
    </form>
  )
}
