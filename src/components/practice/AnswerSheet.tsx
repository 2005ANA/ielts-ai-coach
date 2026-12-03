import type { Question } from '../../types'
import { cn } from '../../lib/cn'
import { Card } from '../ui/Card'

interface AnswerSheetProps {
  questions: Question[]
  answers: Record<string, string | string[]>
  currentId?: string
  onSelect?: (questionId: string) => void
  className?: string
}

const answered = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value.length > 0 : Boolean(value && value.trim())

export function AnswerSheet({ questions, answers, currentId, onSelect, className }: AnswerSheetProps) {
  const done = questions.filter((question) => answered(answers[question.id])).length

  return (
    <Card className={cn('p-4', className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">答题卡</h2>
        <span className="text-xs tabular text-ink-muted">
          {done} / {questions.length}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-6 gap-1.5 sm:grid-cols-8 lg:grid-cols-6">
        {questions.map((question) => {
          const isDone = answered(answers[question.id])
          const isCurrent = currentId === question.id
          return (
            <button
              key={question.id}
              type="button"
              onClick={() => {
                onSelect?.(question.id)
                document.getElementById(`q-${question.id}`)?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'center',
                })
              }}
              aria-label={`跳转到第 ${question.index} 题${isDone ? '，已作答' : '，未作答'}`}
              className={cn(
                'flex h-9 items-center justify-center rounded-lg border text-xs font-medium tabular transition-colors',
                isDone
                  ? 'border-brand/30 bg-brand-soft text-brand'
                  : 'border-line bg-white text-ink-muted hover:border-slate-300 hover:text-ink',
                isCurrent && 'ring-2 ring-brand/40 ring-offset-1',
              )}
            >
              {question.index}
            </button>
          )
        })}
      </div>

      <div className="mt-3 flex items-center gap-4 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded bg-brand-soft ring-1 ring-brand/30" />
          已作答
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded border border-line bg-white" />
          未作答
        </span>
      </div>
    </Card>
  )
}
