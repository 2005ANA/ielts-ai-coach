import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Headphones, ListChecks } from 'lucide-react'
import type { QuestionSet } from '../types'
import { fetchListeningSetById, listeningById } from '../data/listening'
import { useAppState } from '../context/AppStateContext'
import { buildAttemptRecord } from '../lib/score'
import { useCountdown } from '../hooks/useCountdown'
import { PageHeader } from '../components/layout/PageHeader'
import { CountdownTimer } from '../components/practice/CountdownTimer'
import { AudioPlayerMock } from '../components/practice/AudioPlayerMock'
import { QuestionForm } from '../components/practice/QuestionForm'
import { AnswerSheet } from '../components/practice/AnswerSheet'
import { SubmitBar } from '../components/practice/SubmitBar'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Modal } from '../components/ui/Modal'
import { NotFoundPage } from './NotFoundPage'

const answeredValue = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value.length > 0 : Boolean(value && value.trim())

export function ListeningPage() {
  const { setId = '' } = useParams()
  const seedSet = listeningById[setId]
  const [set, setSet] = useState<QuestionSet | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    setSet(null)

    fetchListeningSetById(setId)
      .then((remoteSet) => {
        if (active) setSet(remoteSet ?? seedSet ?? null)
      })
      .catch((error: unknown) => {
        console.error('加载听力题集失败：', error)
        if (active) setSet(seedSet ?? null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [setId, seedSet])

  if (loading) {
    return (
      <div className="flex min-h-[60dvh] flex-col items-center justify-center text-center">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" />
        <p className="mt-4 text-sm text-ink-muted">正在加载听力题集…</p>
      </div>
    )
  }

  if (!set) return <NotFoundPage />

  return <ListeningSession set={set} />
}

function ListeningSession({ set }: { set: QuestionSet }) {
  const navigate = useNavigate()
  const { addAttempt } = useAppState()

  const [answers, setAnswers] = useState<Record<string, string | string[]>>({})
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [activeSection, setActiveSection] = useState<string | undefined>(undefined)
  const submittedRef = useRef(false)
  const startedAtRef = useRef(Date.now())

  const totalSeconds = (set?.durationMin ?? 10) * 60

  const submit = useCallback(() => {
    if (!set || submittedRef.current) return
    submittedRef.current = true
    const durationSec = Math.min(
      totalSeconds,
      Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)),
    )
    const attempt = buildAttemptRecord(set, answers, durationSec)
    addAttempt(attempt)
    navigate(`/results/${attempt.id}`)
  }, [set, answers, totalSeconds, addAttempt, navigate])

  const countdown = useCountdown(totalSeconds, { autoStart: true, onComplete: submit })

  const answeredCount = set.questions.filter((question) => answeredValue(answers[question.id])).length
  const remaining = set.questions.length - answeredCount

  const handleChange = (questionId: string, value: string | string[]) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }))
  }

  const requestSubmit = () => {
    if (remaining > 0) {
      setConfirmOpen(true)
      return
    }
    submit()
  }

  return (
    <div className="pb-24 lg:pb-0">
      <PageHeader
        backTo="/bank/listening"
        backLabel="返回听力题库"
        eyebrow="Listening Practice"
        title={set.title}
        description={set.description}
        actions={
          <div className="flex items-center gap-2">
            <CountdownTimer
              remaining={countdown.remaining}
              running={countdown.running}
              urgent={countdown.isUrgent}
              onToggle={countdown.toggle}
            />
            <Button className="hidden lg:inline-flex" onClick={requestSubmit}>
              交卷
            </Button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge tone="blue">{set.typeLabel}</Badge>
        <Badge tone="neutral">
          <ListChecks size={12} />
          {set.questions.length} 题
        </Badge>
        <Badge tone="neutral">{set.durationMin} 分钟</Badge>
        <span className="ml-auto inline-flex items-center gap-1 text-xs text-ink-muted">
          <Headphones size={13} />
          音频为模拟播放，不依赖网络
        </span>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-5">
          {set.audio && (
            <AudioPlayerMock
              durationSec={set.audio.durationSec}
              sections={set.audio.sections}
              activeSection={activeSection}
              onSectionChange={setActiveSection}
            />
          )}
          <QuestionForm questions={set.questions} answers={answers} onChange={handleChange} />
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <AnswerSheet questions={set.questions} answers={answers} />
          <SubmitBar answered={answeredCount} total={set.questions.length} onSubmit={requestSubmit} className="hidden lg:block" />
          <Card className="hidden bg-slate-50/70 p-4 text-xs leading-relaxed text-ink-muted lg:block">
            完成作答后点击交卷，系统会按本地规则判分并生成逐题解析。时间归零会自动交卷。
          </Card>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-3 shadow-[0_-8px_24px_-16px_rgba(15,23,42,0.25)] backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-[1280px] items-center gap-3">
          <div className="text-sm text-ink-soft">
            已答 <span className="font-semibold tabular text-ink">{answeredCount}</span> / {set.questions.length}
          </div>
          <Button className="ml-auto" onClick={requestSubmit}>
            交卷
          </Button>
        </div>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="还有题目未作答"
        description={`当前还有 ${remaining} 道题未作答，交卷后将无法修改答案。`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              继续检查
            </Button>
            <Button onClick={submit}>仍然交卷</Button>
          </>
        }
      >
        <p className="rounded-xl bg-warn-soft px-3 py-2.5 text-sm text-amber-700">
          未作答的题目会按错误计入成绩，但仍可在结果页查看正确答案与解析。
        </p>
      </Modal>
    </div>
  )
}
