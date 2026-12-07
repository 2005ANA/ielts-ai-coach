import type { Question } from '../../types'
import { cn } from '../../lib/cn'

interface QuestionFormProps {
  questions: Question[]
  answers: Record<string, string | string[]>
  onChange: (questionId: string, value: string | string[]) => void
  className?: string
}

interface QuestionGroup {
  name: string
  hint?: string
  items: Question[]
}

const groupQuestions = (questions: Question[]): QuestionGroup[] => {
  const groups: QuestionGroup[] = []
  questions.forEach((question) => {
    const name = question.group ?? '题目'
    const current = groups[groups.length - 1]
    if (current && current.name === name) {
      current.items.push(question)
      current.hint = current.hint ?? question.groupHint
      return
    }
    groups.push({ name, hint: question.groupHint, items: [question] })
  })
  return groups
}

const emptyValue = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value : (value ?? '')

const isAnswered = (question: Question, value: string | string[] | undefined) => {
  if (Array.isArray(value)) return value.length > 0
  return Boolean(value && value.trim())
}

function QuestionItem({
  question,
  value,
  onChange,
}: {
  question: Question
  value: string | string[] | undefined
  onChange: (id: string, next: string | string[]) => void
}) {
  const answered = isAnswered(question, value)

  return (
    <div
      id={`q-${question.id}`}
      className={cn(
        'scroll-mt-28 rounded-2xl border bg-white p-4 transition-colors md:p-5',
        answered ? 'border-brand/25' : 'border-line',
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-semibold tabular',
            answered ? 'bg-brand text-white' : 'bg-slate-100 text-ink-soft',
          )}
        >
          {question.index}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-relaxed text-ink">{question.stem}</p>
          <p className="mt-1 text-xs text-ink-muted">{question.tag}</p>

          {question.type === 'fill' && (
            <input
              type="text"
              value={emptyValue(value) as string}
              onChange={(event) => onChange(question.id, event.target.value)}
              aria-label={`第 ${question.index} 题答案`}
              placeholder="在此输入答案"
              autoComplete="off"
              spellCheck={false}
              className="mt-3 h-11 w-full max-w-md rounded-xl border border-line bg-slate-50/70 px-3 text-base text-ink placeholder:text-ink-muted focus:border-brand focus:bg-white focus:outline-none"
            />
          )}

          {question.type === 'multiple' && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {(question.options ?? []).map((option) => {
                const list = Array.isArray(value) ? value : []
                const active = list.includes(option.label)
                return (
                  <button
                    key={option.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      const next = active
                        ? list.filter((item) => item !== option.label)
                        : [...list, option.label]
                      onChange(question.id, next)
                    }}
                    className={cn(
                      'flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors',
                      active
                        ? 'border-brand/40 bg-brand-soft text-ink'
                        : 'border-line bg-white text-ink-soft hover:border-slate-300 hover:text-ink',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border text-[11px] font-semibold',
                        active
                          ? 'border-brand bg-brand text-white'
                          : 'border-line bg-slate-50 text-ink-muted',
                      )}
                    >
                      {option.label}
                    </span>
                    <span className="leading-relaxed">{option.text}</span>
                  </button>
                )
              })}
            </div>
          )}

          {(question.type === 'single' || question.type === 'tfng') && (
            <div className="mt-3 grid gap-2">
              {(question.type === 'tfng'
                ? [
                    { label: 'TRUE', text: 'TRUE' },
                    { label: 'FALSE', text: 'FALSE' },
                    { label: 'NOT GIVEN', text: 'NOT GIVEN' },
                  ]
                : (question.options ?? [])
              ).map((option) => {
                const active = emptyValue(value) === option.label
                return (
                  <label
                    key={option.label}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors pointer-coarse:min-h-11',
                      active
                        ? 'border-brand/40 bg-brand-soft text-ink'
                        : 'border-line bg-white text-ink-soft hover:border-slate-300 hover:text-ink',
                    )}
                  >
                    <input
                      type="radio"
                      name={`question-${question.id}`}
                      value={option.label}
                      checked={active}
                      onChange={() => onChange(question.id, option.label)}
                      className="sr-only"
                    />
                    <span
                      className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold',
                        active
                          ? 'border-brand bg-brand text-white'
                          : 'border-line bg-slate-50 text-ink-muted',
                      )}
                    >
                      {option.label}
                    </span>
                    <span className="leading-relaxed">{option.text}</span>
                  </label>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function QuestionForm({ questions, answers, onChange, className }: QuestionFormProps) {
  const groups = groupQuestions(questions)

  return (
    <div className={cn('space-y-6', className)}>
      {groups.map((group) => (
        <section key={group.name}>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">{group.name}</h2>
            {group.hint && (
              <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                {group.hint}
              </span>
            )}
          </div>
          <div className="space-y-3">
            {group.items.map((question) => (
              <QuestionItem
                key={question.id}
                question={question}
                value={answers[question.id]}
                onChange={onChange}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
