import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  Check,
  FileQuestion,
  FileText,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Timer,
  Volume2,
  Waves,
} from 'lucide-react'
import type { SpeakingAttempt, SpeakingFeedback, SpeakingTopic } from '../types'
import { useAuth } from '../context/AuthContext'
import {
  fetchRecentSpeakingSubmissions,
  fetchSpeakingSubmissionById,
  speakingTopicById,
  speakingTopics,
} from '../data/speaking'
import { correctSpeaking, toUserMessage } from '../lib/api'
import { formatClock, formatDate, formatDuration } from '../lib/format'
import { cn } from '../lib/cn'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button, buttonClass } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Tabs } from '../components/ui/Tabs'

type Part = 1 | 2 | 3
type LoadStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'error'

const partLabels: Record<Part, string> = {
  1: 'Part 1 · 日常问答',
  2: 'Part 2 · 个人陈述',
  3: 'Part 3 · 深入讨论',
}

const scoreTone = (band: number) => (band >= 7 ? 'emerald' : band >= 6 ? 'brand' : 'amber')

export function SpeakingPage() {
  const { user, loading: authLoading } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const submissionId = searchParams.get('submission')
  const requestedTopic = speakingTopicById[searchParams.get('topic') ?? '']
  const firstTopic = requestedTopic ?? speakingTopics[0]

  const [part, setPart] = useState<Part>(firstTopic.part)
  const [topicId, setTopicId] = useState(firstTopic.id)
  const [transcript, setTranscript] = useState('')
  const [feedback, setFeedback] = useState<SpeakingFeedback | null>(null)
  const [lastDuration, setLastDuration] = useState(0)
  const [session, setSession] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [activeAttempt, setActiveAttempt] = useState<SpeakingAttempt | null>(null)
  const [loadStatus, setLoadStatus] = useState<LoadStatus>(submissionId ? 'loading' : 'idle')
  const [loadError, setLoadError] = useState('')
  const [loadVersion, setLoadVersion] = useState(0)
  const [recent, setRecent] = useState<SpeakingAttempt[]>([])
  const [recentLoading, setRecentLoading] = useState(true)
  const [recentError, setRecentError] = useState('')
  const [recentVersion, setRecentVersion] = useState(0)

  const topics = useMemo(() => speakingTopics.filter((item) => item.part === part), [part])
  const topic = topics.find((item) => item.id === topicId) ?? topics[0]

  useEffect(() => {
    let active = true

    if (!submissionId) {
      setLoadStatus('idle')
      setLoadError('')
      return
    }
    if (activeAttempt?.id === submissionId) {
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
        const attempt = await fetchSpeakingSubmissionById(submissionId, user.id)
        if (!active) return
        if (!attempt) {
          setLoadStatus('missing')
          return
        }

        const linkedTopic = speakingTopicById[attempt.topicId]
        if (linkedTopic) {
          setPart(linkedTopic.part)
          setTopicId(linkedTopic.id)
        } else {
          setPart(attempt.part)
          setTopicId(attempt.topicId)
        }
        setTranscript(attempt.feedback.transcript)
        setFeedback(attempt.feedback)
        setLastDuration(attempt.durationSec)
        setActiveAttempt(attempt)
        setSubmitError('')
        setLoadStatus('ready')
      } catch (error) {
        console.error('加载口语记录失败：', error)
        if (!active) return
        setLoadError(toUserMessage(error, 'loadSpeaking'))
        setLoadStatus('error')
      }
    }

    void load()

    return () => {
      active = false
    }
  }, [submissionId, user, authLoading, activeAttempt, loadVersion])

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
    void fetchRecentSpeakingSubmissions(user.id, 4)
      .then((items) => {
        if (active) setRecent(items)
      })
      .catch((error: unknown) => {
        console.error('加载最近口语练习失败：', error)
        if (active) {
          setRecentError(toUserMessage(error, 'recentSpeaking'))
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

  const selectPart = (next: Part) => {
    if (next === part || submitting) return
    const first = speakingTopics.find((item) => item.part === next)
    if (!first) return
    setPart(next)
    setTopicId(first.id)
    setTranscript('')
    setFeedback(null)
    setLastDuration(0)
    setActiveAttempt(null)
    setSubmitError('')
    setSession((value) => value + 1)
    setSearchParams({ topic: first.id }, { replace: true })
  }

  const selectTopic = (next: SpeakingTopic) => {
    if (submitting) return
    setTopicId(next.id)
    setTranscript('')
    setFeedback(null)
    setLastDuration(0)
    setActiveAttempt(null)
    setSubmitError('')
    setSession((value) => value + 1)
    setSearchParams({ topic: next.id }, { replace: true })
  }

  const submitSpeaking = async (durationSec: number) => {
    if (submitting) return

    const text = transcript.trim()
    setLastDuration(durationSec)

    if (!text) {
      setSubmitError('请先输入模拟转写文本，再提交批改')
      return
    }
    if (!user) {
      setSubmitError('请先登录后再使用 AI 批改')
      return
    }

    setSubmitting(true)
    setSubmitError('')
    setFeedback(null)
    setActiveAttempt(null)

    const result = await correctSpeaking({
      topicId: topic.id,
      transcript: text,
      durationSec,
    })

    if (!result.ok) {
      setSubmitError(result.message)
      setSubmitting(false)
      return
    }

    const attempt: SpeakingAttempt = {
      id: result.submissionId,
      topicId: topic.id,
      topicTitle: topic.title,
      part: topic.part,
      durationSec,
      feedback: result.report,
      createdAt: new Date().toISOString(),
    }

    setFeedback(result.report)
    setActiveAttempt(attempt)
    setRecent((prev) =>
      [attempt, ...prev.filter((item) => item.id !== attempt.id)].slice(0, 4),
    )
    setSearchParams({ submission: attempt.id }, { replace: true })
    setSubmitting(false)
    setRecentVersion((version) => version + 1)
  }

  const handleFinish = (durationSec: number) => {
    setLastDuration(durationSec)
    if (transcript.trim()) {
      void submitSpeaking(durationSec)
      return
    }
    setSubmitError('作答计时已结束。请先填入模拟转写文本，再点击“提交 AI 批改”。')
  }

  const resetPractice = () => {
    if (submitting) return
    setFeedback(null)
    setLastDuration(0)
    setActiveAttempt(null)
    setSubmitError('')
    setTranscript('')
    setSession((value) => value + 1)
  }

  const loadAttempt = (attempt: SpeakingAttempt) => {
    if (submitting) return
    const linkedTopic = speakingTopicById[attempt.topicId]
    if (linkedTopic) {
      setPart(linkedTopic.part)
      setTopicId(linkedTopic.id)
    } else {
      setPart(attempt.part)
      setTopicId(attempt.topicId)
    }
    setTranscript(attempt.feedback.transcript)
    setFeedback(attempt.feedback)
    setLastDuration(attempt.durationSec)
    setActiveAttempt(attempt)
    setSubmitError('')
    setSession((value) => value + 1)
    setSearchParams({ submission: attempt.id }, { replace: true })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const backToPractice = () => {
    setSearchParams({ topic: topic.id }, { replace: true })
    setLoadStatus('idle')
    setLoadError('')
    setActiveAttempt(null)
    setFeedback(null)
    setSubmitError('')
  }

  const retrySubmit = () => void submitSpeaking(lastDuration || topic.speakSec)

  const linkedTopic = activeAttempt ? speakingTopicById[activeAttempt.topicId] : undefined
  const feedbackTopic: SpeakingTopic = activeAttempt
    ? linkedTopic ?? {
        id: activeAttempt.topicId,
        part: activeAttempt.part,
        title: activeAttempt.topicTitle,
        titleEn: activeAttempt.topicTitle,
        questions: [],
        prepSec: 0,
        speakSec: 0,
        feedback: activeAttempt.feedback,
      }
    : topic

  const header = (
    <PageHeader
      eyebrow="Speaking"
      title="口语话题演练"
      description="按 Part 1–3 选择话题，模拟准备与作答计时；把转写文本提交给 AI 后，会得到流利度、词汇、语法与发音四维反馈。全程不会录制或上传任何声音。"
      backTo="/bank/speaking"
      backLabel="返回口语题库"
      actions={<Badge tone="violet">模拟录音 · AI 文本批改</Badge>}
    />
  )

  if (loadStatus === 'loading') {
    return (
      <div>
        {header}
        <div className="flex min-h-[40dvh] flex-col items-center justify-center text-center">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-violet-500" />
          <p className="mt-4 text-sm text-ink-muted">正在加载口语反馈…</p>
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
          title="没有找到这份口语记录"
          description="记录不存在、尚未完成批改，或不属于当前登录账号。请从最近口语练习重新进入。"
          action={
            <Button variant="secondary" onClick={backToPractice}>
              返回口语练习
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
          title="口语记录加载失败"
          description={loadError || '网络可能不稳定，请稍后重试。'}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button variant="secondary" onClick={() => setLoadVersion((version) => version + 1)}>
                重新加载
              </Button>
              <Button variant="ghost" onClick={backToPractice}>
                返回口语练习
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

      <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <Card className="p-5">
            <Tabs
              items={[
                { value: '1', label: 'Part 1', count: speakingTopics.filter((t) => t.part === 1).length },
                { value: '2', label: 'Part 2', count: speakingTopics.filter((t) => t.part === 2).length },
                { value: '3', label: 'Part 3', count: speakingTopics.filter((t) => t.part === 3).length },
              ]}
              value={String(part)}
              onChange={(value) => selectPart(Number(value) as Part)}
              fullWidth
            />
            <p className="mt-3 text-xs text-ink-muted">{partLabels[part]}</p>

            <ul className="mt-3 space-y-1.5">
              {topics.map((item) => {
                const selected = item.id === topic.id
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => selectTopic(item)}
                      disabled={submitting}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                        selected
                          ? 'border-violet-200 bg-violet-soft/60'
                          : 'border-transparent hover:border-line hover:bg-slate-50',
                      )}
                    >
                      <span className="min-w-0">
                        <span className={cn('block truncate text-sm font-medium', selected ? 'text-violetline' : 'text-ink')}>
                          {item.title}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-ink-muted">{item.titleEn}</span>
                      </span>
                      {selected && <Check size={14} className="shrink-0 text-violetline" />}
                    </button>
                  </li>
                )
              })}
            </ul>
          </Card>

          <Card className="p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-violetline">本题话题</p>
            <h2 className="mt-1.5 text-lg font-semibold text-ink">{topic.title}</h2>
            <p className="mt-0.5 text-xs text-ink-muted">{topic.titleEn}</p>

            {topic.cueCard ? (
              <>
                <p className="mt-4 text-xs font-medium text-ink">You should say:</p>
                <ul className="mt-2 space-y-1.5">
                  {topic.cueCard.map((line) => (
                    <li key={line} className="flex gap-2 text-sm leading-relaxed text-ink-soft">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" />
                      {line}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 rounded-lg bg-violet-soft/50 px-3 py-2 text-xs leading-relaxed text-violetline">
                  准备 {formatDuration(topic.prepSec)}，作答 {formatDuration(topic.speakSec)}。
                </p>
              </>
            ) : (
              <ul className="mt-4 space-y-2">
                {topic.questions.map((question, index) => (
                  <li key={question} className="flex gap-2 text-sm leading-relaxed text-ink-soft">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-violet-soft text-[11px] font-semibold text-violetline">
                      {index + 1}
                    </span>
                    {question}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>

        <div className="min-w-0 space-y-5">
          <RecorderMock
            key={`${topic.id}-${session}`}
            topic={topic}
            busy={submitting}
            onFinish={handleFinish}
            onReset={resetPractice}
          />

          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <FileText size={16} className="text-violetline" />
                模拟转写文本
              </h3>
              <span className="text-xs tabular text-ink-muted">{transcript.trim().length} 字符</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              阶段一不录音：请把刚才的作答、自己的练习稿或示例文本粘贴到这里。提交后会发送到 AI 批改服务。
            </p>
            <textarea
              value={transcript}
              onChange={(event) => setTranscript(event.target.value)}
              rows={6}
              disabled={submitting}
              placeholder="例如：My hometown is a medium-sized city in the south-east of China…"
              className="mt-3 w-full resize-y rounded-xl border border-line bg-white p-4 text-base leading-relaxed text-ink outline-none transition-colors placeholder:text-ink-muted focus:border-violet-400 focus:ring-4 focus:ring-violet-100 disabled:cursor-not-allowed disabled:bg-slate-50"
            />
            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setTranscript(topic.feedback.transcript)}
                disabled={submitting}
              >
                <Sparkles size={15} />
                填入示例转写
              </Button>
              <Button
                onClick={() => void submitSpeaking(lastDuration || topic.speakSec)}
                disabled={!transcript.trim() || submitting || !user}
                className="sm:min-w-[160px]"
              >
                {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                {submitting ? 'AI 正在批改…' : '提交 AI 批改'}
              </Button>
            </div>
            {!authLoading && !user && (
              <p className="mt-3 text-xs text-ink-muted">登录后才能提交 AI 批改并保存历史报告。</p>
            )}
          </Card>

          {submitting && (
            <Card className="flex items-center gap-3 border-violet-100 bg-violet-soft/30 p-4">
              <Loader2 size={20} className="shrink-0 animate-spin text-violetline" />
              <div>
                <p className="text-sm font-medium text-ink">AI 正在批改你的口语…</p>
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
                  onClick={retrySubmit}
                  disabled={!transcript.trim() || submitting || !user}
                >
                  重试
                </Button>
              </div>
            </Card>
          )}

          {feedback ? (
            <FeedbackPanel
              topic={feedbackTopic}
              feedback={feedback}
              durationSec={lastDuration}
              submittedAt={activeAttempt?.createdAt}
              onRetry={resetPractice}
            />
          ) : (
            <Card className="p-5">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Lightbulb size={16} className="text-amber-500" />
                作答提示
              </h3>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {[
                  '先直接回答问题，再补一个具体原因或例子。',
                  'Part 2 用“时间线 + 细节 + 感受”组织两分钟陈述。',
                  '卡壳时用 Well / I mean / Let me think 争取思考时间。',
                  '结尾用 So overall / That is why 收束观点。',
                ].map((tip) => (
                  <li key={tip} className="rounded-xl border border-line bg-slate-50/60 px-3 py-2.5 text-xs leading-relaxed text-ink-soft">
                    {tip}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Waves size={16} className="text-violetline" />
                最近口语练习
              </h3>
              <Badge tone="violet">{recent.length} 次</Badge>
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
                  正在加载口语记录…
                </li>
              ) : (
                recent.map((attempt) => (
                  <li key={attempt.id}>
                    <button
                      type="button"
                      onClick={() => loadAttempt(attempt)}
                      disabled={submitting}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                        activeAttempt?.id === attempt.id
                          ? 'border-violet-200 bg-violet-soft/50'
                          : 'border-line hover:bg-slate-50',
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ink">{attempt.topicTitle}</span>
                        <span className="mt-0.5 block text-[11px] text-ink-muted">
                          Part {attempt.part} · {formatDuration(attempt.durationSec)} · {formatDate(attempt.createdAt)}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-lg bg-violet-soft px-2 py-1 text-xs font-semibold tabular text-violetline">
                        {attempt.feedback.overall.toFixed(1)}
                      </span>
                    </button>
                  </li>
                ))
              )}
              {!recentLoading && !recentError && !recent.length && (
                <li className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-ink-muted">
                  完成一次 AI 批改后，记录会出现在这里。
                </li>
              )}
            </ul>
            <Link to="/profile" className={cn(buttonClass('ghost', 'sm'), 'mt-3 w-full')}>
              查看全部学习记录
              <ArrowRight size={14} />
            </Link>
          </Card>
        </div>
      </div>
    </div>
  )
}

type RecorderPhase = 'idle' | 'prep' | 'speaking' | 'done'

const waveBars = [34, 58, 42, 74, 52, 86, 46, 68, 38, 76, 56, 90, 48, 66, 36, 80, 54, 70, 44, 62, 32, 78, 50, 84]

function RecorderMock({
  topic,
  busy,
  onFinish,
  onReset,
}: {
  topic: SpeakingTopic
  busy: boolean
  onFinish: (durationSec: number) => void
  onReset: () => void
}) {
  const [phase, setPhase] = useState<RecorderPhase>('idle')
  const [remaining, setRemaining] = useState(0)
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (phase !== 'prep' && phase !== 'speaking') return
    const timer = window.setInterval(() => {
      setRemaining((value) => Math.max(0, value - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [phase])

  useEffect(() => {
    if (phase === 'prep' && remaining === 0) {
      setPhase('speaking')
      setRemaining(topic.speakSec)
      return
    }
    if (phase === 'speaking' && remaining === 0) {
      setElapsed(topic.speakSec)
      setPhase('done')
      onFinish(topic.speakSec)
    }
  }, [phase, remaining, topic.speakSec, onFinish])

  const start = () => {
    if (busy) return
    setElapsed(0)
    if (topic.prepSec > 0) {
      setPhase('prep')
      setRemaining(topic.prepSec)
    } else {
      setPhase('speaking')
      setRemaining(topic.speakSec)
    }
  }

  const finish = () => {
    if (phase !== 'speaking' || busy) return
    const duration = Math.max(1, topic.speakSec - remaining)
    setElapsed(duration)
    setPhase('done')
    onFinish(duration)
  }

  const reset = () => {
    if (busy) return
    setPhase('idle')
    setRemaining(0)
    setElapsed(0)
    onReset()
  }

  const total = phase === 'prep' ? topic.prepSec : topic.speakSec
  const display = phase === 'idle' ? (topic.prepSec > 0 ? topic.prepSec : topic.speakSec) : remaining

  return (
    <Card className="overflow-hidden border-violet-100">
      <div className="bg-gradient-to-br from-violet-600 via-violet-600 to-indigo-600 px-5 py-6 text-white md:px-7 md:py-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-violet-100">
            <Mic size={16} />
            <span>模拟录音室</span>
            <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px]">Part {topic.part}</span>
          </div>
          <span className="text-xs text-violet-100/80">
            {phase === 'idle' && (topic.prepSec > 0 ? `准备 ${formatDuration(topic.prepSec)}` : `作答 ${formatDuration(topic.speakSec)}`)}
            {phase === 'prep' && '准备中 · 整理思路'}
            {phase === 'speaking' && '作答中 · 请持续开口'}
            {phase === 'done' && '本次作答已结束'}
          </span>
        </div>

        <div className="mt-5 flex flex-col items-center">
          <div className="text-5xl font-semibold tabular tracking-tight md:text-6xl">{formatClock(display)}</div>
          <p className="mt-1.5 text-xs text-violet-100/80">
            {phase === 'prep' ? '准备结束后自动开始作答' : phase === 'speaking' ? `建议作答 ${formatDuration(topic.speakSec)}` : '计时仅用于模拟，不会录制声音'}
          </p>

          <div className="mt-5 flex h-14 items-center gap-1" aria-hidden="true">
            {waveBars.map((height, index) => (
              <span
                key={index}
                className={cn(
                  'w-1 rounded-full bg-white/70 transition-all duration-300',
                  phase === 'speaking' ? 'animate-pulse' : 'opacity-30',
                )}
                style={{
                  height: `${height}%`,
                  animationDelay: `${index * 60}ms`,
                  animationDuration: '900ms',
                }}
              />
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {phase === 'idle' && (
              <Button variant="secondary" size="md" onClick={start} disabled={busy} className="border-0 bg-white text-violetline hover:bg-violet-50">
                <Play size={16} />
                {topic.prepSec > 0 ? '开始准备' : '开始作答'}
              </Button>
            )}
            {phase === 'prep' && (
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  setPhase('speaking')
                  setRemaining(topic.speakSec)
                }}
                disabled={busy}
                className="border-0 bg-white text-violetline hover:bg-violet-50"
              >
                <ArrowRight size={16} />
                跳过准备，直接作答
              </Button>
            )}
            {phase === 'speaking' && (
              <Button variant="secondary" size="md" onClick={finish} disabled={busy} className="border-0 bg-white text-violetline hover:bg-violet-50">
                <Square size={15} />
                结束并生成反馈
              </Button>
            )}
            {phase === 'done' && (
              <>
                <span className="rounded-xl bg-white/15 px-3 py-2 text-sm text-white">
                  <Timer size={14} className="mr-1 inline" />
                  作答 {formatDuration(elapsed)}
                </span>
                <Button variant="secondary" size="md" onClick={reset} disabled={busy} className="border-0 bg-white text-violetline hover:bg-violet-50">
                  <RotateCcw size={15} />
                  再练一次
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-violet-100 bg-violet-soft/30 px-5 py-3 text-xs text-ink-muted md:px-7">
        <span className="inline-flex items-center gap-1.5">
          <MicOff size={14} />
          阶段一为模拟录音：不请求麦克风权限，也不保存音频。
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Volume2 size={14} />
          建议在安静环境朗读题目后作答
        </span>
      </div>
    </Card>
  )
}

function FeedbackPanel({
  topic,
  feedback,
  durationSec,
  submittedAt,
  onRetry,
}: {
  topic: SpeakingTopic
  feedback: SpeakingFeedback
  durationSec: number
  submittedAt?: string
  onRetry: () => void
}) {
  const scores = [
    { key: 'fluency', label: '流利度', value: feedback.fluency },
    { key: 'lexical', label: '词汇资源', value: feedback.lexical },
    { key: 'grammar', label: '语法范围', value: feedback.grammar },
    { key: 'pronunciation', label: '发音', value: feedback.pronunciation },
  ]

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-4 border-b border-line bg-slate-50/60 p-5 sm:flex-row sm:items-center sm:justify-between md:p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-white shadow-card">
            <span className="text-2xl font-semibold tabular text-ink">{feedback.overall.toFixed(1)}</span>
            <span className="text-[10px] uppercase tracking-wide text-ink-muted">Band</span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={scoreTone(feedback.overall)}>
                {feedback.overall >= 7 ? '表达较自然' : feedback.overall >= 6 ? '基本连贯' : '继续练习'}
              </Badge>
              {submittedAt && <span className="text-xs text-ink-muted">{formatDate(submittedAt)}</span>}
            </div>
            <h2 className="mt-1 text-lg font-semibold text-ink">{topic.title}</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Part {topic.part} · 作答 {formatDuration(durationSec)}
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onRetry} className="self-start sm:self-auto">
          <RotateCcw size={15} />
          再练一次
        </Button>
      </div>

      <div className="grid gap-5 p-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:p-6">
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-ink">分项评分</h3>
          {scores.map((score) => (
            <div key={score.key}>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium text-ink">{score.label}</span>
                <span className="tabular font-semibold text-ink">{score.value.toFixed(1)}</span>
              </div>
              <ProgressBar value={score.value} max={9} tone={scoreTone(score.value)} size="sm" />
            </div>
          ))}
          <div className="rounded-xl border border-line bg-slate-50 px-3 py-2.5">
            <p className="text-[11px] font-medium text-ink-muted">模拟转写</p>
            <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-ink-soft">
              {feedback.transcript.trim() || '（本次未返回转写文本）'}
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <Check size={15} className="text-emerald-600" />
              表达亮点
            </h3>
            <ul className="mt-2 space-y-1.5">
              {feedback.highlights.map((item) => (
                <li key={item} className="flex gap-2 rounded-lg bg-accent-soft/40 px-3 py-2 text-xs leading-relaxed text-ink-soft">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-emerald-400" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <Lightbulb size={15} className="text-amber-500" />
              下一步建议
            </h3>
            <ul className="mt-2 space-y-1.5">
              {feedback.improvements.map((item) => (
                <li key={item} className="flex gap-2 rounded-lg bg-warn-soft/50 px-3 py-2 text-xs leading-relaxed text-ink-soft">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber-400" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="border-t border-line bg-slate-50/50 px-5 py-3 text-xs text-ink-muted md:px-6">
        反馈由 AI 根据转写文本生成；发音维度基于文字推测，仅供参考，不代表官方分数。
      </div>
    </Card>
  )
}
