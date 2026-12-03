import { Check, Lightbulb, X } from 'lucide-react'
import type { Question } from '../../types'
import { formatAnswer, isCorrect } from '../../lib/score'
import { cn } from '../../lib/cn'

interface ExplanationCardProps {
  question: Question
  given: string | string[] | undefined
}

const answerText = (value: string | string[]) =>
  Array.isArray(value) ? value.join(' / ') : value

export function ExplanationCard({ question, given }: ExplanationCardProps) {
  const correct = isCorrect(question, given)

  return (
    <div
      className={cn(
        'rounded-2xl border bg-white p-4 md:p-5',
        correct ? 'border-emerald-100' : 'border-rose-100',
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
            correct ? 'bg-accent-soft text-emerald-600' : 'bg-danger-soft text-danger',
          )}
        >
          {correct ? <Check size={15} /> : <X size={15} />}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
            <span className="font-medium text-ink">第 {question.index} 题</span>
            <span>·</span>
            <span>{question.tag}</span>
            <span
              className={cn(
                'ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium',
                correct ? 'bg-accent-soft text-emerald-600' : 'bg-danger-soft text-danger',
              )}
            >
              {correct ? '正确' : '错误'}
            </span>
          </div>

          <p className="mt-2 text-[15px] leading-relaxed text-ink">{question.stem}</p>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <p className="text-[11px] text-ink-muted">你的答案</p>
              <p className={cn('mt-0.5 text-sm font-medium', correct ? 'text-emerald-700' : 'text-rose-700')}>
                {formatAnswer(given)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <p className="text-[11px] text-ink-muted">正确答案</p>
              <p className="mt-0.5 text-sm font-medium text-ink">{answerText(question.answer)}</p>
            </div>
          </div>

          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-100 bg-warn-soft/70 px-3 py-2.5">
            <Lightbulb size={15} className="mt-0.5 shrink-0 text-amber-500" />
            <p className="text-sm leading-relaxed text-ink-soft">{question.explanation}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
