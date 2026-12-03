import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  Lightbulb,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Square,
  Timer,
  Volume2,
  Waves,
} from 'lucide-react'
import type { SpeakingAttempt, SpeakingFeedback, SpeakingTopic } from '../types'
import { useAppState } from '../context/AppStateContext'
import { speakingTopicById, speakingTopics } from '../data/speaking'
import { formatClock, formatDate, formatDuration } from '../lib/format'
import { cn } from '../lib/cn'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button, buttonClass } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Tabs } from '../components/ui/Tabs'

type Part = 1 | 2 | 3

const partLabels: Record<Part, string> = {
  1: 'Part 1 · 日常问答',
  2: 'Part 2 · 个人陈述',
  3: 'Part 3 · 深入讨论',
}

const scoreTone = (band: number) => (band >= 7 ? 'emerald' : band >= 6 ? 'brand' : 'amber')

export function SpeakingPage() {
  const { speakingAttempts, addSpeakingAttempt } = useAppState()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedTopic = speakingTopicById[searchParams.get('topic') ?? '']
  const firstTopic = requestedTopic ?? speakingTopics[0]

  const [part, setPart] = useState<Part>(firstTopic.part)
  const [topicId, setTopicId] = useState(firstTopic.id)
  const [feedback, setFeedback] = useState<SpeakingFeedback | null>(null)
  const [lastDuration, setLastDuration] = useState(0)
  const [session, setSession] = useState(0)

  const topics = useMemo(() => speakingTopics.filter((item) => item.part === part), [part])
  const topic = topics.find((item) => item.id === topicId) ?? topics[0]

  const selectPart = (next: Part) => {
    if (next === part) return
    const first = speakingTopics.find((item) => item.part === next)
    if (!first) return
    setPart(next)
    setTopicId(first.id)
    setFeedback(null)
    setLastDuration(0)
    setSession((value) => value + 1)
    setSearchParams({ topic: first.id }, { replace: true })
  }

  const selectTopic = (next: SpeakingTopic) => {
    setTopicId(next.id)
    setFeedback(null)
    setLastDuration(0)
    setSession((value) => value + 1)
    setSearchParams({ topic: next.id }, { replace: true })
  }

  const handleFinish = (durationSec: number) => {
    setLastDuration(durationSec)
    setFeedback(topic.feedback)
    const attempt: SpeakingAttempt = {
      id: `sp-${Date.now().toString(36)}`,
      topicId: topic.id,
      topicTitle: topic.title,
      part: topic.part,
      durationSec,
      feedback: topic.feedback,
      createdAt: new Date().toISOString(),
    }
    addSpeakingAttempt(attempt)
  }

  const resetPractice = () => {
    setFeedback(null)
    setLastDuration(0)
    setSession((value) => value + 1)
  }

  return (
    <div>
      <PageHeader
        eyebrow="Speaking"
        title="口语话题演练"
        description="按 Part 1–3 选择话题，模拟准备与作答计时，结束后获得本地生成的流利度与表达反馈。不会录制或上传任何声音。"
        backTo="/bank/speaking"
        backLabel="返回口语题库"
        actions={<Badge tone="violet">模拟录音 · 不调用麦克风</Badge>}
      />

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
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors',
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
            onFinish={handleFinish}
            onReset={resetPractice}
          />

          {feedback ? (
            <FeedbackPanel
              topic={topic}
              feedback={feedback}
              durationSec={lastDuration}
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
              <Badge tone="violet">{speakingAttempts.length} 次</Badge>
            </div>
            <ul className="mt-3 space-y-2">
              {speakingAttempts.slice(0, 4).map((attempt) => (
                <li key={attempt.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{attempt.topicTitle}</p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      Part {attempt.part} · {formatDuration(attempt.durationSec)} · {formatDate(attempt.createdAt)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-violet-soft px-2 py-1 text-xs font-semibold tabular text-violetline">
                    {attempt.feedback.overall.toFixed(1)}
                  </span>
                </li>
              ))}
              {!speakingAttempts.length && (
                <li className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-ink-muted">
                  完成一次模拟作答后，记录会出现在这里。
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
  onFinish,
  onReset,
}: {
  topic: SpeakingTopic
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
    if (phase !== 'speaking') return
    const duration = Math.max(1, topic.speakSec - remaining)
    setElapsed(duration)
    setPhase('done')
    onFinish(duration)
  }

  const reset = () => {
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
              <Button variant="secondary" size="md" onClick={start} className="border-0 bg-white text-violetline hover:bg-violet-50">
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
                className="border-0 bg-white text-violetline hover:bg-violet-50"
              >
                <ArrowRight size={16} />
                跳过准备，直接作答
              </Button>
            )}
            {phase === 'speaking' && (
              <Button variant="secondary" size="md" onClick={finish} className="border-0 bg-white text-violetline hover:bg-violet-50">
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
                <Button variant="secondary" size="md" onClick={reset} className="border-0 bg-white text-violetline hover:bg-violet-50">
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
  onRetry,
}: {
  topic: SpeakingTopic
  feedback: SpeakingFeedback
  durationSec: number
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
            <Badge tone={scoreTone(feedback.overall)}>
              {feedback.overall >= 7 ? '表达较自然' : feedback.overall >= 6 ? '基本连贯' : '继续练习'}
            </Badge>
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
            <p className="mt-1 text-xs leading-relaxed text-ink-soft">{feedback.transcript}</p>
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
        反馈为本地预置内容，用于展示评分维度；阶段一不进行语音识别或自动评分。
      </div>
    </Card>
  )
}
