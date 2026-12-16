import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AlertCircle, BookOpen, ListChecks, Sparkles } from 'lucide-react'
import type { QuestionSet } from '../types'
import { fetchReadingSetById, readingById } from '../data/reading'
import { createAttempt } from '../data/attempts'
import { useAppState } from '../context/AppStateContext'
import { useAuth } from '../context/AuthContext'
import { toUserMessage } from '../lib/api'
import { buildAttemptRecord } from '../lib/score'
import { useCountdown } from '../hooks/useCountdown'
import { PageHeader } from '../components/layout/PageHeader'
import { CountdownTimer } from '../components/practice/CountdownTimer'
import { QuestionForm } from '../components/practice/QuestionForm'
import { AnswerSheet } from '../components/practice/AnswerSheet'
import { SubmitBar } from '../components/practice/SubmitBar'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Modal } from '../components/ui/Modal'
import { Tabs } from '../components/ui/Tabs'
import { NotFoundPage } from './NotFoundPage'
import { cn } from '../lib/cn'

const answeredValue = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value.length > 0 : Boolean(value && value.trim())

type MobileView = 'passage' | 'questions'

export function ReadingPage() {
  const { setId = '' } = useParams()
  const [set, setSet] = useState<QuestionSet | null>(null)
  const [persisted, setPersisted] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setSet(null)
    setPersisted(false)
    setLoadError('')

    fetchReadingSetById(setId)
      .then((remoteSet) => {
        if (!active) return
        setSet(remoteSet ?? readingById[setId] ?? null)
        setPersisted(Boolean(remoteSet))
      })
      .catch((error: unknown) => {
        console.error('加载阅读题集失败：', error)
        if (active) {
          setLoadError(toUserMessage(error, 'loadSet'))
          setSet(readingById[setId] ?? null)
          setPersisted(false)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [setId, reloadKey])

  if (loading) {
    return (
      <div className="flex min-h-[60dvh] flex-col items-center justify-center text-center">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" />
        <p className="mt-4 text-sm text-ink-muted">正在加载阅读题集…</p>
      </div>
    )
  }

  if (!set) {
    if (!loadError) return <NotFoundPage />

    return (
      <div className="mx-auto max-w-xl py-10">
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <AlertCircle size={26} className="text-rose-500" />
          <p className="text-sm text-ink-soft">{loadError}</p>
          <Button variant="secondary" size="sm" onClick={() => setReloadKey((key) => key + 1)}>
            重试
          </Button>
        </Card>
      </div>
    )
  }

  return (
    <>
      {loadError && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-100 bg-warn-soft/40 px-4 py-2.5 text-sm text-ink-soft"
        >
          <AlertCircle size={16} className="shrink-0 text-amber-500" />
          <span className="min-w-0 flex-1">{loadError} 当前展示的是本机示例题集。</span>
          <Button variant="ghost" size="sm" onClick={() => setReloadKey((key) => key + 1)}>
            重试
          </Button>
        </div>
      )}
      <ReadingSession set={set} persisted={persisted} />
    </>
  )
}

function ReadingSession({ set, persisted }: { set: QuestionSet; persisted: boolean }) {
  const navigate = useNavigate()
  const { addAttempt } = useAppState()
  const { user } = useAuth()

  const [answers, setAnswers] = useState<Record<string, string | string[]>>({})
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [view, setView] = useState<MobileView>('passage')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const submittedRef = useRef(false)
  const startedAtRef = useRef(Date.now())

  const totalSeconds = (set?.durationMin ?? 20) * 60

  const submit = useCallback(async () => {
    if (!set || submittedRef.current) return
    submittedRef.current = true
    setSubmitError(null)
    const durationSec = Math.min(
      totalSeconds,
      Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)),
    )
    const record = buildAttemptRecord(set, answers, durationSec)

    if (!persisted) {
      // 阶段一本地题集没有数据库行，无法满足 attempts.set_id 外键；T08 前先保留本地记录
      addAttempt(record)
      navigate(`/results/${record.id}`)
      return
    }

    if (!user) {
      submittedRef.current = false
      setSubmitError('登录状态已失效，请重新登录后再交卷')
      return
    }

    setSubmitting(true)
    try {
      const attemptId = await createAttempt(record, user.id)
      // T08 前的临时兼容：结果页仍从本地记录读取，T08 会改为按 attemptId 查数据库
      addAttempt({ ...record, id: attemptId })
      navigate(`/results/${attemptId}`)
    } catch (error) {
      console.error('交卷失败：', error)
      submittedRef.current = false
      setSubmitError(toUserMessage(error, 'saveAttempt'))
    } finally {
      setSubmitting(false)
    }
  }, [set, answers, totalSeconds, persisted, user, addAttempt, navigate])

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
        backTo="/bank/reading"
        backLabel="返回阅读题库"
        eyebrow="Reading Practice"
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
            <Button className="hidden lg:inline-flex" onClick={requestSubmit} disabled={submitting}>
              {submitting ? '保存中…' : '交卷'}
            </Button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge tone="emerald">{set.typeLabel}</Badge>
        <Badge tone="neutral">
          <ListChecks size={12} />
          {set.questions.length} 题
        </Badge>
        <Badge tone="neutral">{set.durationMin} 分钟</Badge>
        <span className="ml-auto inline-flex items-center gap-1 text-xs text-ink-muted">
          <BookOpen size={13} />
          阅读文章与题目同屏或切换，适配平板
        </span>
      </div>

      {set.source === 'ai_practice' && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-violet-100 bg-violet-soft/50 px-3 py-2.5 text-sm text-violetline">
          <Sparkles size={16} className="mt-0.5 shrink-0" />
          <span>AI 生成，答案仅供参考。如发现题目或答案问题，交卷后可在结果页点击“报告题目问题”。</span>
        </div>
      )}

      {submitError && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-100 bg-danger-soft/40 px-3 py-2.5 text-sm text-danger">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          <span>{submitError}</span>
        </div>
      )}

      <div className="mb-4 lg:hidden">
        <Tabs
          fullWidth
          value={view}
          onChange={setView}
          items={[
            { value: 'passage', label: '阅读文章' },
            { value: 'questions', label: `题目（${answeredCount}/${set.questions.length}）` },
          ]}
        />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card
          className={cn(
            'overflow-hidden lg:sticky lg:top-24 lg:flex lg:max-h-[calc(100dvh-7rem)] lg:flex-col',
            view === 'questions' && 'hidden lg:flex',
          )}
        >
          <div className="shrink-0 border-b border-line bg-slate-50/60 px-5 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-600">Reading Passage</p>
            <h2 className="mt-1 text-lg font-semibold leading-snug text-ink">{set.passage?.title ?? set.title}</h2>
            <p className="mt-1 text-xs text-ink-muted">建议先通读文章，再带着题目定位答案。</p>
          </div>
          <div className="space-y-5 overflow-y-auto p-5">
            {set.passage?.paragraphs.map((paragraph) => (
              <section key={paragraph.id}>
                <h3 className="text-sm font-semibold text-ink">{paragraph.heading}</h3>
                <p className="mt-1.5 text-[15px] leading-7 text-ink-soft">{paragraph.text}</p>
              </section>
            ))}
          </div>
        </Card>

        <div className={cn('min-w-0 space-y-5', view === 'passage' && 'hidden lg:block')}>
          <QuestionForm questions={set.questions} answers={answers} onChange={handleChange} />
          <AnswerSheet questions={set.questions} answers={answers} />
          <SubmitBar answered={answeredCount} total={set.questions.length} onSubmit={requestSubmit} className="hidden lg:block" />
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-3 shadow-[0_-8px_24px_-16px_rgba(15,23,42,0.25)] backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-[1280px] items-center gap-3">
          <div className="text-sm text-ink-soft">
            已答 <span className="font-semibold tabular text-ink">{answeredCount}</span> / {set.questions.length}
          </div>
          <Button className="ml-auto" onClick={requestSubmit} disabled={submitting}>
            {submitting ? '保存中…' : '交卷'}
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
