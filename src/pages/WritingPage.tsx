import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  Check,
  ChevronRight,
  FileQuestion,
  FileText,
  Lightbulb,
  Loader2,
  PenLine,
  RotateCcw,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react'
import type { WritingSubmission, WritingTaskPrompt } from '../types'
import { useAuth } from '../context/AuthContext'
import {
  fetchRecentWritingSubmissions,
  fetchWritingSubmissionById,
  sampleEssays,
  writingPromptById,
  writingPrompts,
} from '../data/writing'
import { correctWriting, toUserMessage } from '../lib/api'
import { countWords, formatDate, formatDuration } from '../lib/format'
import { cn } from '../lib/cn'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Tabs } from '../components/ui/Tabs'

type Task = 'task1' | 'task2'
type LoadStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'error'

const taskMeta: Record<Task, { label: string; short: string; tone: 'amber' | 'violet' }> = {
  task1: { label: 'Task 1 · 图表描述', short: 'Task 1', tone: 'amber' },
  task2: { label: 'Task 2 · 议论文', short: 'Task 2', tone: 'violet' },
}

const bandTone = (band: number) => (band >= 7 ? 'emerald' : band >= 6 ? 'brand' : 'amber')

export function WritingPage() {
  const { user, loading: authLoading } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const submissionId = searchParams.get('submission')
  const requestedPrompt = writingPromptById[searchParams.get('prompt') ?? '']

  const [task, setTask] = useState<Task>(requestedPrompt?.task ?? 'task2')
  const [promptId, setPromptId] = useState(
    requestedPrompt?.id ?? writingPrompts.find((item) => item.task === 'task2')!.id,
  )
  const [essay, setEssay] = useState('')
  const [activeSubmission, setActiveSubmission] = useState<WritingSubmission | null>(null)
  const [loadStatus, setLoadStatus] = useState<LoadStatus>(submissionId ? 'loading' : 'idle')
  const [loadError, setLoadError] = useState('')
  const [loadVersion, setLoadVersion] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [recent, setRecent] = useState<WritingSubmission[]>([])
  const [recentLoading, setRecentLoading] = useState(true)
  const [recentError, setRecentError] = useState('')
  const [recentVersion, setRecentVersion] = useState(0)

  const prompt =
    writingPromptById[promptId] ?? writingPrompts.find((item) => item.task === task)!
  const words = countWords(essay)
  const taskPrompts = useMemo(
    () => writingPrompts.filter((item) => item.task === task),
    [task],
  )

  useEffect(() => {
    let active = true

    if (!submissionId) {
      setLoadStatus('idle')
      setLoadError('')
      return
    }
    if (activeSubmission?.id === submissionId) {
      setLoadStatus('ready')
      return
    }
    if (authLoading) {
      setLoadStatus('loading')
      return
    }
    if (!user) {
      setLoadStatus('missing')
      return
    }

    setLoadStatus('loading')
    setLoadError('')

    const load = async () => {
      try {
        const submission = await fetchWritingSubmissionById(submissionId, user.id)
        if (!active) return
        if (!submission) {
          setLoadStatus('missing')
          return
        }

        setTask(submission.task)
        setPromptId(submission.promptId)
        setEssay(submission.essay)
        setActiveSubmission(submission)
        setLoadStatus('ready')
      } catch (error) {
        console.error('加载写作记录失败：', error)
        if (!active) return
        setLoadError(toUserMessage(error, 'loadWriting'))
        setLoadStatus('error')
      }
    }

    void load()

    return () => {
      active = false
    }
  }, [submissionId, user, authLoading, activeSubmission, loadVersion])

  useEffect(() => {
    let active = true

    if (authLoading) return

    if (!user) {
      setRecent([])
      setRecentError('')
      setRecentLoading(false)
      return
    }

    setRecentLoading(true)
    setRecentError('')
    void fetchRecentWritingSubmissions(user.id, 5)
      .then((items) => {
        if (active) setRecent(items)
      })
      .catch((error: unknown) => {
        console.error('加载最近批改失败：', error)
        if (active) {
          setRecentError(toUserMessage(error, 'recentWriting'))
          setRecent([])
        }
      })
      .finally(() => {
        if (active) setRecentLoading(false)
      })

    return () => {
      active = false
    }
  }, [user, authLoading, recentVersion])

  const selectTask = (next: Task) => {
    if (submitting) return
    setTask(next)
    setPromptId(writingPrompts.find((item) => item.task === next)!.id)
    setEssay('')
    setActiveSubmission(null)
    setSubmitError('')
    setSearchParams({}, { replace: true })
  }

  const selectPrompt = (next: WritingTaskPrompt) => {
    if (submitting) return
    setPromptId(next.id)
    if (next.id !== activeSubmission?.promptId) {
      setEssay('')
      setActiveSubmission(null)
    }
    setSubmitError('')
    setSearchParams({}, { replace: true })
  }

  const loadSubmission = (submission: WritingSubmission) => {
    if (submitting) return
    setTask(submission.task)
    setPromptId(submission.promptId)
    setEssay(submission.essay)
    setActiveSubmission(submission)
    setSubmitError('')
    setSearchParams({ submission: submission.id }, { replace: true })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleSubmit = async () => {
    if (!words || submitting) return

    setSubmitting(true)
    setSubmitError('')

    const result = await correctWriting({
      task: prompt.task,
      promptId: prompt.id,
      content: essay,
    })

    if (!result.ok) {
      setSubmitError(result.message)
      setSubmitting(false)
      return
    }

    const submission: WritingSubmission = {
      id: result.submissionId,
      promptId: prompt.id,
      task: prompt.task,
      promptTitle: prompt.title,
      essay,
      wordCount: words,
      report: result.report,
      submittedAt: new Date().toISOString(),
    }

    setActiveSubmission(submission)
    setRecent((prev) =>
      [submission, ...prev.filter((item) => item.id !== submission.id)].slice(0, 5),
    )
    setSearchParams({ submission: submission.id }, { replace: true })
    setSubmitting(false)
    setRecentVersion((version) => version + 1)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const resetEditor = () => {
    if (submitting) return
    setActiveSubmission(null)
    setEssay('')
    setSubmitError('')
    setSearchParams({}, { replace: true })
  }

  const header = (
    <PageHeader
      eyebrow="Writing"
      title="写作练习与 AI 批改"
      description="选择 Task 1 或 Task 2 题目，提交后由 AI 给出四项评分、优点、改进建议与逐句升级。批改结果会保存到你的账号。"
      backTo="/bank/writing"
      backLabel="返回写作题库"
      actions={<Badge tone="amber">Task 1 / Task 2 · AI 批改</Badge>}
    />
  )

  if (loadStatus === 'loading') {
    return (
      <div>
        {header}
        <div className="flex min-h-[40dvh] flex-col items-center justify-center text-center">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" />
          <p className="mt-4 text-sm text-ink-muted">正在加载批改报告…</p>
        </div>
      </div>
    )
  }

  if (loadStatus === 'missing') {
    return (
      <div>
        {header}
        <EmptyState
          className="mt-6"
          icon={<FileQuestion size={22} />}
          title="没有找到这份批改记录"
          description="记录不存在、尚未完成批改，或不属于当前登录账号。请从最近批改或个人中心重新进入。"
          action={
            <Button variant="secondary" onClick={resetEditor}>
              返回写作
            </Button>
          }
        />
      </div>
    )
  }

  if (loadStatus === 'error') {
    return (
      <div>
        {header}
        <EmptyState
          className="mt-6"
          icon={<AlertCircle size={22} />}
          title="批改记录加载失败"
          description={loadError || '网络可能不稳定，请稍后重试。'}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button variant="secondary" onClick={() => setLoadVersion((version) => version + 1)}>
                重新加载
              </Button>
              <Button variant="ghost" onClick={resetEditor}>
                返回写作
              </Button>
            </div>
          }
        />
      </div>
    )
  }

  return (
    <div>
      {header}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {activeSubmission && (
            <CorrectionReport
              submission={activeSubmission}
              onEdit={resetEditor}
            />
          )}

          {submitting && (
            <Card className="flex items-center gap-3 border-brand/20 bg-brand-soft/30 p-4">
              <Loader2 size={20} className="shrink-0 animate-spin text-brand" />
              <div>
                <p className="text-sm font-medium text-ink">AI 正在批改你的作文…</p>
                <p className="mt-0.5 text-xs text-ink-soft">
                  通常需要 10–30 秒，请保持页面打开，不要重复提交。
                </p>
              </div>
            </Card>
          )}

          {submitError && !submitting && (
            <Card className="border-rose-100 bg-rose-50/60 p-4">
              <div className="flex items-start gap-3">
                <AlertCircle size={20} className="mt-0.5 shrink-0 text-rose-500" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">批改失败</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{submitError}</p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleSubmit()}
                  disabled={!words || submitting}
                >
                  重试
                </Button>
              </div>
            </Card>
          )}

          <Card className="p-5 md:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-warn-soft text-amber-600">
                  <PenLine size={18} />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-ink">选择题目</h2>
                  <p className="text-xs text-ink-muted">同一时间只练习一篇，切换题目会清空草稿。</p>
                </div>
              </div>
              <Tabs
                items={[
                  { value: 'task1', label: 'Task 1', count: writingPrompts.filter((p) => p.task === 'task1').length },
                  { value: 'task2', label: 'Task 2', count: writingPrompts.filter((p) => p.task === 'task2').length },
                ]}
                value={task}
                onChange={selectTask}
              />
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {taskPrompts.map((item) => {
                const selected = item.id === prompt.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectPrompt(item)}
                    disabled={submitting}
                    className={cn(
                      'rounded-xl border px-3.5 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                      selected
                        ? 'border-brand bg-brand-soft/60'
                        : 'border-line bg-white hover:border-slate-300 hover:bg-slate-50',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={cn('text-sm font-semibold', selected ? 'text-brand' : 'text-ink')}>
                        {item.title}
                      </span>
                      {selected && <Check size={15} className="shrink-0 text-brand" />}
                    </div>
                    <p className="mt-1 text-[11px] text-ink-muted">
                      {taskMeta[item.task].short} · {item.minWords} 词以上 · 建议 {item.durationMin} 分钟
                    </p>
                  </button>
                )
              })}
            </div>

            <div className="mt-4 rounded-xl border border-line bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={taskMeta[prompt.task].tone}>{taskMeta[prompt.task].label}</Badge>
                <span className="text-xs text-ink-muted">
                  建议时长 {formatDuration(prompt.durationMin * 60)}
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink">{prompt.prompt}</p>
              {prompt.chartHint && (
                <p className="mt-2 rounded-lg border border-amber-100 bg-warn-soft/60 px-3 py-2 text-xs leading-relaxed text-ink-soft">
                  <span className="font-medium text-amber-700">图表提示（模拟）：</span>
                  {prompt.chartHint}
                </p>
              )}
            </div>
          </Card>

          <Card className="p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink">我的作文</h2>
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <span className={cn('tabular font-medium', words >= prompt.minWords ? 'text-emerald-600' : 'text-ink-soft')}>
                  {words} 词
                </span>
                <span>/ 建议 {prompt.minWords}+</span>
              </div>
            </div>

            <textarea
              value={essay}
              onChange={(event) => setEssay(event.target.value)}
              rows={16}
              disabled={submitting}
              placeholder="在这里输入英文作文。提交后会发送到 AI 批改服务，通常需要 10–30 秒。"
              className="mt-3 w-full resize-y rounded-xl border border-line bg-white p-4 text-base leading-relaxed text-ink outline-none transition-colors placeholder:text-ink-muted focus:border-brand focus:ring-4 focus:ring-brand/10 disabled:cursor-not-allowed disabled:bg-slate-50"
            />

            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setEssay(sampleEssays[task])}
                  disabled={submitting}
                >
                  <Sparkles size={15} />
                  载入示例作文
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setEssay('')} disabled={!essay || submitting}>
                  <Trash2 size={15} />
                  清空
                </Button>
              </div>
              <Button
                onClick={() => void handleSubmit()}
                disabled={!words || submitting}
                className="sm:min-w-[140px]"
              >
                {submitting ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />}
                {submitting ? '批改中…' : '开始批改'}
              </Button>
            </div>
            <p className="mt-3 text-xs text-ink-muted">
              提交后作文与批改报告会保存到你的账号，可在最近批改中回看。AI 评分仅用于练习参考，不代表官方分数。
            </p>
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <Card className="p-5">
            <h3 className="text-sm font-semibold text-ink">评分维度</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-ink-soft">
              {[
                ['任务完成 / 回应', '是否覆盖题目要求、立场是否清楚'],
                ['连贯与衔接', '段落结构与过渡表达'],
                ['词汇资源', '词汇多样性与搭配准确度'],
                ['语法多样性', '句式变化与语法准确度'],
              ].map(([title, desc]) => (
                <li key={title} className="flex gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                  <span>
                    <span className="font-medium text-ink">{title}</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">{desc}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">最近批改</h3>
              <Badge tone="neutral">最近 {recent.length} 篇</Badge>
            </div>
            {recentError && (
              <div
                role="alert"
                className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-rose-100 bg-rose-50/60 px-3 py-2 text-xs text-rose-700"
              >
                <span className="min-w-0 flex-1">{recentError}</span>
                <button
                  type="button"
                  onClick={() => setRecentVersion((version) => version + 1)}
                  className="font-medium text-brand hover:text-brand-dark"
                >
                  重试
                </button>
              </div>
            )}
            <ul className="mt-3 space-y-2">
              {recentLoading ? (
                <li className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-line px-3 py-6 text-xs text-ink-muted">
                  <Loader2 size={14} className="animate-spin" />
                  正在加载批改记录…
                </li>
              ) : (
                recent.map((submission) => (
                  <li key={submission.id}>
                    <button
                      type="button"
                      onClick={() => loadSubmission(submission)}
                      disabled={submitting}
                      className={cn(
                        'w-full rounded-xl border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                        activeSubmission?.id === submission.id
                          ? 'border-brand bg-brand-soft/50'
                          : 'border-line hover:bg-slate-50',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-ink">{submission.promptTitle}</span>
                        <span className="shrink-0 text-xs font-semibold tabular text-brand">
                          {submission.report.overall.toFixed(1)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        {taskMeta[submission.task].short} · {submission.wordCount} 词 · {formatDate(submission.submittedAt)}
                      </p>
                    </button>
                  </li>
                ))
              )}
              {!recentLoading && !recentError && !recent.length && (
                <li className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-ink-muted">
                  还没有批改记录，完成第一篇作文后会出现在这里。
                </li>
              )}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  )
}

function CorrectionReport({
  submission,
  onEdit,
}: {
  submission: WritingSubmission
  onEdit: () => void
}) {
  const { report } = submission
  return (
    <Card className="overflow-hidden border-amber-100">
      <div className="flex flex-col gap-4 bg-gradient-to-br from-amber-50 via-white to-white p-5 sm:flex-row sm:items-center sm:justify-between md:p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-white shadow-card">
            <span className="text-2xl font-semibold tabular text-ink">{report.overall.toFixed(1)}</span>
            <span className="text-[10px] uppercase tracking-wide text-ink-muted">Band</span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={bandTone(report.overall)}>
                {report.overall >= 7 ? '表现优秀' : report.overall >= 6 ? '稳步提升' : '继续打磨'}
              </Badge>
              <span className="text-xs text-ink-muted">{formatDate(submission.submittedAt)}</span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-ink">{submission.promptTitle}</h2>
            <p className="text-xs text-ink-muted">
              {taskMeta[submission.task].short} · {submission.wordCount} 词
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onEdit} className="self-start sm:self-auto">
          <RotateCcw size={15} />
          重新写这篇
        </Button>
      </div>

      <div className="grid gap-5 p-5 md:grid-cols-2 md:p-6">
        <div className="space-y-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <TrendingUp size={15} className="text-amber-500" />
            四项评分
          </h3>
          {report.criteria.map((criterion) => (
            <div key={criterion.key}>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium text-ink">{criterion.label}</span>
                <span className="tabular font-semibold text-ink">{criterion.band.toFixed(1)}</span>
              </div>
              <ProgressBar value={criterion.band} max={9} tone={bandTone(criterion.band)} size="sm" />
              {criterion.comment && (
                <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{criterion.comment}</p>
              )}
            </div>
          ))}
          <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-ink-soft">
            {report.summary}
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <Check size={15} className="text-emerald-600" />
              做得好的地方
            </h3>
            <ul className="mt-2 space-y-1.5">
              {report.strengths.map((item) => (
                <li key={item} className="flex gap-2 text-xs leading-relaxed text-ink-soft">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-emerald-400" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <Lightbulb size={15} className="text-amber-500" />
              优先改进
            </h3>
            <ul className="mt-2 space-y-2">
              {report.improvements.map((item) => (
                <li key={item.quote} className="rounded-xl border border-amber-100 bg-warn-soft/40 px-3 py-2">
                  <p className="text-xs font-medium text-amber-800">{item.quote}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{item.suggestion}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {report.upgradedSentences.length > 0 && (
        <div className="border-t border-line bg-slate-50/50 p-5 md:p-6">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <ChevronRight size={15} className="text-brand" />
            逐句升级建议
          </h3>
          <div className="mt-3 grid gap-2.5 md:grid-cols-2">
            {report.upgradedSentences.map((item) => (
              <div key={item.after} className="rounded-xl border border-line bg-white p-3">
                <p className="text-xs text-ink-muted line-through decoration-rose-300">{item.before}</p>
                <p className="mt-1 text-sm font-medium leading-relaxed text-ink">{item.after}</p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">{item.reason}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  )
}
