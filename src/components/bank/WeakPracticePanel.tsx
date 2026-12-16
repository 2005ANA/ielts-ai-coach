import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import type { QuestionSet } from '../../types'
import {
  fetchAiPracticeSets,
  fetchWeakReadingTypes,
  generateAiQuestions,
} from '../../data/aiQuestions'
import { toUserMessage } from '../../lib/api'
import { formatPercent } from '../../lib/format'
import type { WeakQuestionType } from '../../lib/score'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { ProgressBar } from '../ui/ProgressBar'

interface WeakPracticePanelProps {
  userId: string
  onCreated?: () => void
}

type GenerationState =
  | { status: 'idle' }
  | { status: 'generating'; tag: string }
  | {
      status: 'success'
      tag: string
      setId: string
      title: string
      questionCount: number
      remainingToday?: number
    }
  | { status: 'error'; tag: string; message: string }

const weakTone = (accuracy: number) =>
  accuracy >= 0.75 ? 'emerald' : accuracy >= 0.55 ? 'brand' : 'amber'

export function WeakPracticePanel({ userId, onCreated }: WeakPracticePanelProps) {
  const [weakTypes, setWeakTypes] = useState<WeakQuestionType[]>([])
  const [weakLoading, setWeakLoading] = useState(true)
  const [weakError, setWeakError] = useState<string | null>(null)
  const [weakReloadKey, setWeakReloadKey] = useState(0)

  const [aiSets, setAiSets] = useState<QuestionSet[]>([])
  const [aiSetsReloadKey, setAiSetsReloadKey] = useState(0)

  const [generation, setGeneration] = useState<GenerationState>({ status: 'idle' })
  const generatingRef = useRef(false)

  useEffect(() => {
    let active = true
    setWeakLoading(true)
    setWeakError(null)

    fetchWeakReadingTypes(userId)
      .then((data) => {
        if (active) setWeakTypes(data)
      })
      .catch((error: unknown) => {
        console.error('加载薄弱题型失败：', error)
        if (active) setWeakError(toUserMessage(error, 'loadStats'))
      })
      .finally(() => {
        if (active) setWeakLoading(false)
      })

    return () => {
      active = false
    }
  }, [userId, weakReloadKey])

  useEffect(() => {
    let active = true

    fetchAiPracticeSets()
      .then((data) => {
        if (active) setAiSets(data)
      })
      .catch((error: unknown) => {
        console.error('加载 AI 同类练习题集失败：', error)
      })

    return () => {
      active = false
    }
  }, [userId, aiSetsReloadKey])

  const handleGenerate = useCallback(
    async (tag: string) => {
      if (generatingRef.current) return
      generatingRef.current = true
      setGeneration({ status: 'generating', tag })

      try {
        const result = await generateAiQuestions(tag)
        if (result.ok) {
          setGeneration({
            status: 'success',
            tag,
            setId: result.setId,
            title: result.title,
            questionCount: result.questionCount,
            remainingToday: result.remainingToday,
          })
          setWeakReloadKey((key) => key + 1)
          setAiSetsReloadKey((key) => key + 1)
          onCreated?.()
        } else {
          setGeneration({ status: 'error', tag, message: result.message })
        }
      } catch (error) {
        console.error('生成同类题失败：', error)
        setGeneration({ status: 'error', tag, message: '生成同类题失败，请稍后重试' })
      } finally {
        generatingRef.current = false
      }
    },
    [onCreated],
  )

  const generating = generation.status === 'generating'

  if (weakLoading && weakTypes.length === 0) {
    return (
      <Card className="mb-6 flex flex-col items-center justify-center p-8 text-center">
        <Loader2 size={24} className="animate-spin text-brand" />
        <p className="mt-3 text-sm text-ink-muted">正在分析你的阅读错题…</p>
      </Card>
    )
  }

  if (weakError && weakTypes.length === 0) {
    return (
      <Card className="mb-6 flex flex-col items-center gap-3 p-8 text-center">
        <AlertCircle size={24} className="text-rose-500" />
        <p className="text-sm text-ink-soft">{weakError}</p>
        <Button variant="secondary" size="sm" onClick={() => setWeakReloadKey((key) => key + 1)}>
          重试
        </Button>
      </Card>
    )
  }

  if (weakTypes.length === 0) {
    return (
      <Card className="mb-6 flex items-start gap-3 border-violet-100 bg-violet-soft/30 p-5">
        <Sparkles size={18} className="mt-0.5 shrink-0 text-violetline" />
        <div>
          <p className="text-sm font-semibold text-ink">先去做几套题，才有错题可以练</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            完成阅读练习后，这里会按你的错题题型列出薄弱项，并支持一键生成 5 道同类阅读单选题。
          </p>
        </div>
      </Card>
    )
  }

  return (
    <div className="mb-6 space-y-4">
      <Card className="p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Sparkles size={16} className="text-violetline" />
              薄弱题型 · AI 同类练习
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              根据你最近的阅读错题，针对所选题型生成 5 道同类阅读单选题。每次成功生成扣 1 次 AI 额度（与写作 / 口语 / 计划共用），失败不扣。
            </p>
          </div>
          <Badge tone="violet">{weakTypes.length} 类薄弱题型</Badge>
        </div>

        <ul className="mt-4 space-y-3">
          {weakTypes.slice(0, 5).map((item) => {
            const rowGenerating = generation.status === 'generating' && generation.tag === item.tag
            return (
              <li
                key={item.tag}
                className="rounded-xl border border-line bg-slate-50/40 px-4 py-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="truncate font-medium text-ink">{item.tag}</span>
                      <span className="shrink-0 text-xs tabular text-ink-muted">
                        {formatPercent(item.accuracy)} · {item.correct}/{item.total} 题
                      </span>
                    </div>
                    <ProgressBar
                      className="mt-1.5"
                      value={item.accuracy * 100}
                      tone={weakTone(item.accuracy)}
                      size="sm"
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="soft"
                    disabled={generating}
                    onClick={() => void handleGenerate(item.tag)}
                  >
                    {rowGenerating ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        生成中…
                      </>
                    ) : (
                      <>
                        <Sparkles size={14} />
                        生成同类题
                      </>
                    )}
                  </Button>
                </div>
                {rowGenerating && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-violetline">
                    <Loader2 size={13} className="animate-spin" />
                    AI 正在生成 5 道阅读题…（通常 10–30 秒，成功后扣 1 次额度）
                  </p>
                )}
              </li>
            )
          })}
        </ul>

        {generation.status === 'success' && (
          <div className="mt-4 rounded-xl border border-emerald-100 bg-accent-soft/50 px-4 py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                  <CheckCircle2 size={16} className="shrink-0" />
                  已生成《{generation.title}》
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  共 {generation.questionCount} 道阅读单选 · AI 生成，答案仅供参考
                  {generation.remainingToday !== undefined
                    ? ` · 今日剩余 ${generation.remainingToday} 次 AI 额度`
                    : ''}
                </p>
              </div>
              <Link
                to={`/reading/${generation.setId}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3 text-sm font-medium text-white transition-colors hover:bg-brand-dark"
              >
                去做这套题
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        )}

        {generation.status === 'error' && (
          <div className="mt-4 rounded-xl border border-rose-100 bg-danger-soft/40 px-4 py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2">
                <AlertCircle size={16} className="mt-0.5 shrink-0 text-danger" />
                <div className="min-w-0">
                  <p className="text-sm text-ink">{generation.message}</p>
                  <p className="mt-1 text-xs text-ink-muted">本次未扣次数。</p>
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={generating}
                onClick={() => void handleGenerate(generation.tag)}
              >
                <RefreshCw size={14} />
                重试
              </Button>
            </div>
          </div>
        )}
      </Card>

      {aiSets.length > 0 && (
        <Card className="p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Sparkles size={16} className="text-violetline" />
              最近生成的 AI 同类练习
            </h2>
            <Badge tone="violet">AI 生成</Badge>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {aiSets.slice(0, 4).map((set) => (
              <Link
                key={set.id}
                to={`/reading/${set.id}`}
                className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 transition-all hover:border-violet-200 hover:shadow-card"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink group-hover:text-violetline">
                    {set.title}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {set.questions.length} 题 · AI 生成，答案仅供参考
                  </p>
                </div>
                <ArrowRight
                  size={15}
                  className="shrink-0 text-ink-muted transition-colors group-hover:text-violetline"
                />
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
