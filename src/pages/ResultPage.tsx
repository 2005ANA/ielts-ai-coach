import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertCircle, ArrowRight, CheckCircle2, FileQuestion, RotateCcw, Sparkles } from 'lucide-react'
import type { AttemptRecord, QuestionSet } from '../types'
import { useAuth } from '../context/AuthContext'
import { reportQuestionIssue } from '../data/aiQuestions'
import { fetchAttemptById } from '../data/attempts'
import { fetchListeningSetById } from '../data/listening'
import { fetchReadingSetById } from '../data/reading'
import { toUserMessage } from '../lib/api'
import { questionFromWrong, rehydrateAttempt } from '../lib/attempts'
import { PageHeader } from '../components/layout/PageHeader'
import { ResultSummary } from '../components/practice/ResultSummary'
import { ExplanationCard } from '../components/practice/ExplanationCard'
import { PracticeComparison } from '../components/practice/PracticeComparison'
import { Button, buttonClass } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'

type LoadStatus = 'loading' | 'ready' | 'missing' | 'error'

export function ResultPage() {
  const { attemptId = '' } = useParams()
  const { user, loading: authLoading } = useAuth()

  const [status, setStatus] = useState<LoadStatus>('loading')
  const [attempt, setAttempt] = useState<AttemptRecord | null>(null)
  const [set, setSet] = useState<QuestionSet | null>(null)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    let active = true

    setStatus('loading')
    setAttempt(null)
    setSet(null)
    setErrorMessage('')

    if (!attemptId) {
      setStatus('missing')
      return
    }
    if (authLoading) return
    if (!user) {
      setStatus('missing')
      return
    }

    const load = async () => {
      try {
        const stored = await fetchAttemptById(attemptId, user.id)
        if (!active) return
        if (!stored) {
          setStatus('missing')
          return
        }

        let questionSet: QuestionSet | null = null
        try {
          questionSet =
            stored.subject === 'listening'
              ? await fetchListeningSetById(stored.setId)
              : await fetchReadingSetById(stored.setId)
        } catch (error) {
          console.error('加载原题失败：', error)
        }
        if (!active) return

        setSet(questionSet)
        setAttempt(rehydrateAttempt(stored, questionSet))
        setStatus('ready')
      } catch (error) {
        console.error('加载练习结果失败：', error)
        if (!active) return
        setErrorMessage(toUserMessage(error, 'loadResult'))
        setStatus('error')
      }
    }

    void load()

    return () => {
      active = false
    }
  }, [attemptId, user, authLoading])

  if (status === 'loading') {
    return (
      <div className="flex min-h-[60dvh] flex-col items-center justify-center text-center">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" />
        <p className="mt-4 text-sm text-ink-muted">正在加载练习结果…</p>
      </div>
    )
  }

  if (status === 'missing') {
    return (
      <div>
        <PageHeader
          eyebrow="练习结果"
          title="查看练习报告"
          description="按练习记录回看分数与逐题解析。"
          backTo="/profile"
          backLabel="返回个人中心"
          actions={
            <Link to="/bank/listening" className={buttonClass('primary', 'md')}>
              去题库练习
              <ArrowRight size={16} />
            </Link>
          }
        />
        <EmptyState
          className="mt-6"
          icon={<FileQuestion size={22} />}
          title="没有找到这份练习记录"
          description="记录不存在、已被删除，或不属于当前登录账号。请从练习记录或题库重新进入。"
          action={
            <Link to="/profile" className={buttonClass('secondary', 'md')}>
              查看学习记录
              <ArrowRight size={16} />
            </Link>
          }
        />
      </div>
    )
  }

  if (status === 'error' || !attempt) {
    return (
      <div>
        <PageHeader
          eyebrow="练习结果"
          title="查看练习报告"
          description="按练习记录回看分数与逐题解析。"
          backTo="/profile"
          backLabel="返回个人中心"
        />
        <EmptyState
          className="mt-6"
          icon={<AlertCircle size={22} />}
          title="练习记录加载失败"
          description={errorMessage || '网络可能不稳定，请稍后重试。'}
          action={
            <Link to="/profile" className={buttonClass('secondary', 'md')}>
              返回个人中心
              <ArrowRight size={16} />
            </Link>
          }
        />
      </div>
    )
  }

  const wrongCount = attempt.wrong.length
  const setQuestionIds = new Set((set?.questions ?? []).map((question) => question.id))
  const detachedWrong = attempt.wrong.filter((wrong) => !setQuestionIds.has(wrong.questionId))
  const isAiPractice = set?.source === 'ai_practice'

  return (
    <div>
      <PageHeader
        eyebrow="练习结果"
        title="本次练习报告"
        description="逐题查看你的作答、正确答案与解析。分数与作答来自你的练习记录。"
        backTo={`/bank/${attempt.subject}`}
        backLabel="返回题库"
        actions={
          <>
            <Link to={`/${attempt.subject}/${attempt.setId}`} className={buttonClass('primary', 'md')}>
              <RotateCcw size={16} />
              再练一次
            </Link>
            <Link to={`/bank/${attempt.subject}`} className={buttonClass('secondary', 'md')}>
              换一套题
            </Link>
          </>
        }
      />

      <ResultSummary attempt={attempt} />

      {isAiPractice && set && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-violet-100 bg-violet-soft/50 px-4 py-3 text-sm text-violetline">
          <Sparkles size={16} className="mt-0.5 shrink-0" />
          <span>
            AI 生成，答案仅供参考。答案与解析由 AI 生成，如发现题目或答案问题，可点击每题下方的“报告题目问题”。
          </span>
        </div>
      )}

      {isAiPractice && set && user && (
        <PracticeComparison
          userId={user.id}
          currentAttemptId={attempt.id}
          currentSet={set}
          currentAttempt={attempt}
        />
      )}

      <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-ink">逐题解析</h2>
          <p className="mt-1 text-sm text-ink-soft">
            共 {attempt.total} 题，{wrongCount === 0 ? '全部答对' : `其中 ${wrongCount} 题需要复盘`}。
          </p>
        </div>
        <Button variant="soft" size="sm" className="self-start md:self-auto" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          回到顶部
        </Button>
      </div>

      {wrongCount === 0 && set && (
        <Card className="mt-4 flex items-center gap-3 border-emerald-100 bg-accent-soft/50 p-4">
          <CheckCircle2 size={20} className="shrink-0 text-emerald-600" />
          <p className="text-sm text-ink-soft">
            这套题全部答对。可以尝试同一科目的其他套题，或回到个人中心查看正确率趋势。
          </p>
        </Card>
      )}

      {set ? (
        <div className="mt-5 space-y-3">
          {set.questions.map((question) => (
            <ExplanationCard
              key={question.id}
              question={question}
              given={attempt.answers[question.id]}
              onReportIssue={
                isAiPractice
                  ? () =>
                      reportQuestionIssue({
                        setId: set.id,
                        setTitle: set.title,
                        questionId: question.id,
                        questionIndex: question.index,
                        stem: question.stem,
                      })
                  : undefined
              }
            />
          ))}
          {detachedWrong.map((wrong) => (
            <ExplanationCard
              key={wrong.questionId}
              question={questionFromWrong(wrong)}
              given={attempt.answers[wrong.questionId]}
              onReportIssue={
                isAiPractice
                  ? () =>
                      reportQuestionIssue({
                        setId: set.id,
                        setTitle: set.title,
                        questionId: wrong.questionId,
                        questionIndex: wrong.index,
                        stem: wrong.stem,
                      })
                  : undefined
              }
            />
          ))}
        </div>
      ) : wrongCount > 0 ? (
        <>
          <Card className="mt-4 flex items-center gap-3 border-amber-100 bg-warn-soft/40 p-4">
            <FileQuestion size={20} className="shrink-0 text-amber-500" />
            <p className="text-sm text-ink-soft">
              原题已从题库移除，无法显示完整题干与解析，以下按练习记录中的错题信息展示。
            </p>
          </Card>
          <div className="mt-5 space-y-3">
            {attempt.wrong.map((wrong) => (
              <ExplanationCard
                key={wrong.questionId}
                question={questionFromWrong(wrong)}
                given={attempt.answers[wrong.questionId]}
              />
            ))}
          </div>
        </>
      ) : (
        <EmptyState
          className="mt-5"
          icon={<FileQuestion size={22} />}
          title="找不到原题内容"
          description="这份记录对应的套题已不在题库中，仍可在个人中心查看分数与正确率。"
          action={
            <Link to="/profile" className={buttonClass('secondary', 'md')}>
              查看学习记录
              <ArrowRight size={16} />
            </Link>
          }
        />
      )}
    </div>
  )
}
