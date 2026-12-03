import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRight, Clock3, Layers3, ListChecks, Sparkles } from 'lucide-react'
import type { Difficulty, QuestionType, SubjectId } from '../types'
import { subjectMap } from '../data/subjects'
import { listeningSets } from '../data/listening'
import { readingSets } from '../data/reading'
import { writingPrompts } from '../data/writing'
import { speakingTopics } from '../data/speaking'
import { subjectStyles } from '../lib/subjectStyle'
import { formatDuration } from '../lib/format'
import { PageHeader } from '../components/layout/PageHeader'
import { FilterBar } from '../components/bank/FilterBar'
import { SetCard } from '../components/bank/SetCard'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { SubjectIcon } from '../components/ui/SubjectIcon'
import { NotFoundPage } from './NotFoundPage'
import { cn } from '../lib/cn'

const subjectIds: SubjectId[] = ['listening', 'reading', 'writing', 'speaking']

const typeLabels: Record<QuestionType, string> = {
  fill: '填空题',
  single: '单选题',
  multiple: '多选题',
  tfng: '判断题',
}

const difficultyOptions: { value: Difficulty | 'all'; label: string }[] = [
  { value: 'all', label: '全部难度' },
  { value: 'easy', label: '基础' },
  { value: 'medium', label: '进阶' },
  { value: 'hard', label: '挑战' },
]

const taskLabels = { task1: 'Task 1', task2: 'Task 2' } as const

export function BankPage() {
  const { subject: subjectParam } = useParams()
  const subjectId = subjectIds.includes(subjectParam as SubjectId) ? (subjectParam as SubjectId) : null
  const [difficulty, setDifficulty] = useState<Difficulty | 'all'>('all')
  const [type, setType] = useState<QuestionType | 'all'>('all')

  useEffect(() => {
    setDifficulty('all')
    setType('all')
  }, [subjectId])

  const sets = useMemo(() => {
    if (subjectId === 'listening') return listeningSets
    if (subjectId === 'reading') return readingSets
    return []
  }, [subjectId])

  const filteredSets = useMemo(
    () =>
      sets.filter((set) => {
        const matchDifficulty = difficulty === 'all' || set.difficulty === difficulty
        const matchType = type === 'all' || set.questions.some((question) => question.type === type)
        return matchDifficulty && matchType
      }),
    [sets, difficulty, type],
  )

  if (!subjectId) return <NotFoundPage />

  const subject = subjectMap[subjectId]
  const style = subjectStyles[subject.color]
  const typeOptions = [
    { value: 'all' as const, label: '全部题型', count: sets.length },
    ...(Object.keys(typeLabels) as QuestionType[])
      .map((key) => ({
        value: key,
        label: typeLabels[key],
        count: sets.filter((set) => set.questions.some((question) => question.type === key)).length,
      }))
      .filter((option) => option.count > 0),
  ]

  return (
    <div>
      <PageHeader
        backTo="/"
        backLabel="返回首页"
        eyebrow={subject.nameEn}
        title={`${subject.name}题库`}
        description={subject.description}
        actions={
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-xs text-ink-soft">
            <Sparkles size={13} className="text-brand" />
            全部为本地示例数据
          </span>
        }
      />

      <div
        className={cn(
          'mb-6 flex flex-col gap-4 overflow-hidden rounded-2xl border bg-gradient-to-br from-white to-slate-50 p-5 md:flex-row md:items-center md:justify-between',
          style.border,
        )}
      >
        <div className="flex items-center gap-4">
          <span className={cn('flex h-12 w-12 items-center justify-center rounded-2xl', style.tile)}>
            <SubjectIcon subject={subjectId} size={24} />
          </span>
          <div>
            <p className="text-sm font-semibold text-ink">{subject.tagline}</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              {subject.setCount} 组练习 · {subject.durationLabel} · 电脑 / 平板适配
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge tone={subject.color === 'blue' ? 'blue' : subject.color === 'emerald' ? 'emerald' : subject.color === 'amber' ? 'amber' : 'violet'}>
            <Layers3 size={12} />
            {subject.nameEn}
          </Badge>
          <Badge tone="neutral">
            <ListChecks size={12} />
            即时判分
          </Badge>
        </div>
      </div>

      {(subjectId === 'listening' || subjectId === 'reading') && (
        <>
          <FilterBar
            className="mb-5"
            groups={[
              {
                label: '难度',
                value: difficulty,
                onChange: (value) => setDifficulty(value as Difficulty | 'all'),
                options: difficultyOptions.map((option) => ({
                  ...option,
                  count:
                    option.value === 'all'
                      ? sets.length
                      : sets.filter((set) => set.difficulty === option.value).length,
                })),
              },
              {
                label: '题型',
                value: type,
                onChange: (value) => setType(value as QuestionType | 'all'),
                options: typeOptions,
              },
            ]}
            onReset={() => {
              setDifficulty('all')
              setType('all')
            }}
          />

          {filteredSets.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredSets.map((set) => (
                <SetCard key={set.id} set={set} tone={subject.color} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<ListChecks size={22} />}
              title="没有符合条件的套题"
              description="换一个难度或题型试试，或者重置筛选条件。"
              action={
                <button
                  type="button"
                  onClick={() => {
                    setDifficulty('all')
                    setType('all')
                  }}
                  className="text-sm font-medium text-brand hover:text-brand-dark"
                >
                  重置筛选
                </button>
              }
            />
          )}
        </>
      )}

      {subjectId === 'writing' && (
        <div className="space-y-8">
          {(['task1', 'task2'] as const).map((task) => (
            <section key={task}>
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-ink">{taskLabels[task]}</h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {task === 'task1' ? '图表描述 · 建议 20 分钟' : '议论文 · 建议 40 分钟'}
                  </p>
                </div>
                <Badge tone="amber">{writingPrompts.filter((prompt) => prompt.task === task).length} 个题目</Badge>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {writingPrompts
                  .filter((prompt) => prompt.task === task)
                  .map((prompt) => (
                    <Link
                      key={prompt.id}
                      to={`/writing?prompt=${prompt.id}`}
                      className="group flex flex-col rounded-2xl border border-line bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-amber-200 hover:shadow-float"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="amber">{taskLabels[prompt.task]}</Badge>
                        <span className="text-xs text-ink-muted">{prompt.minWords} 词以上</span>
                      </div>
                      <h3 className="mt-3 text-[17px] font-semibold text-ink">{prompt.title}</h3>
                      <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-ink-soft">{prompt.prompt}</p>
                      {prompt.chartHint && (
                        <p className="mt-2 line-clamp-2 rounded-lg bg-warn-soft px-2.5 py-1.5 text-xs text-amber-700">
                          图表提示：{prompt.chartHint}
                        </p>
                      )}
                      <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-muted">
                        <span className="inline-flex items-center gap-1">
                          <Clock3 size={13} />
                          {prompt.durationMin} 分钟
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-amber-600">
                          去写作
                          <ArrowRight size={13} />
                        </span>
                      </div>
                    </Link>
                  ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {subjectId === 'speaking' && (
        <div className="space-y-8">
          {([1, 2, 3] as const).map((part) => {
            const topics = speakingTopics.filter((topic) => topic.part === part)
            return (
              <section key={part}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-ink">Part {part}</h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {part === 1
                        ? '日常问答 · 每题 60 秒'
                        : part === 2
                          ? '个人陈述 · 1 分钟准备 + 2 分钟作答'
                          : '深入讨论 · 每题 90 秒'}
                    </p>
                  </div>
                  <Badge tone="violet">{topics.length} 个话题</Badge>
                </div>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {topics.map((topic) => (
                    <Link
                      key={topic.id}
                      to={`/speaking?topic=${topic.id}`}
                      className="group flex flex-col rounded-2xl border border-line bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-violet-200 hover:shadow-float"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="violet">Part {topic.part}</Badge>
                        <span className="text-xs text-ink-muted">{formatDuration(topic.speakSec)}</span>
                      </div>
                      <h3 className="mt-3 text-[17px] font-semibold text-ink">{topic.title}</h3>
                      <p className="mt-0.5 text-xs font-medium uppercase tracking-wide text-violetline">
                        {topic.titleEn}
                      </p>
                      <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-ink-soft">
                        {topic.cueCard?.join(' · ') ?? topic.questions[0]}
                      </p>
                      <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-muted">
                        <span>{topic.cueCard ? ' cue card' : `${topic.questions.length} 个问题`}</span>
                        <span className="inline-flex items-center gap-1 font-medium text-violetline">
                          去练习
                          <ArrowRight size={13} />
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}

      <Card className="mt-8 flex flex-col gap-2 bg-slate-50/60 px-5 py-4 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
        <span>阶段一不接入任何 API 或后端，所有题目与成绩均来自本地假数据。</span>
        <Link to="/admin" className="font-medium text-brand hover:text-brand-dark">
          查看题库后台
        </Link>
      </Card>
    </div>
  )
}
