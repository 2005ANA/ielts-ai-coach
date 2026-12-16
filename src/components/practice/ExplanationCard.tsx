import { useState } from 'react'
import { Check, Flag, Lightbulb, X } from 'lucide-react'
import type { Question } from '../../types'
import { formatAnswer, isCorrect } from '../../lib/score'
import { cn } from '../../lib/cn'

interface ExplanationCardProps {
  question: Question
  given: string | string[] | undefined
  onReportIssue?: () => boolean
}

const answerText = (value: string | string[]) =>
  Array.isArray(value) ? value.join(' / ') : value

export function ExplanationCard({ question, given, onReportIssue }: ExplanationCardProps) {
  const correct = isCorrect(question, given)
  const [reportState, setReportState] = useState<'idle' | 'reported' | 'failed'>('idle')

  const handleReport = () => {
    if (!onReportIssue) return
    setReportState(onReportIssue() ? 'reported' : 'failed')
  }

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

          {onReportIssue && (
            <div className="mt-2 flex items-center justify-end">
              {reportState === 'reported' ? (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
                  <Check size={13} />
                  已记录，我们会尽快核查
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleReport}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-xs text-ink-muted transition-colors hover:border-rose-200 hover:text-danger"
                >
                  <Flag size={12} />
                  {reportState === 'failed' ? '记录失败，点击重试' : '报告题目问题'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
