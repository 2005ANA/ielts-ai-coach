import { Link, useParams } from 'react-router-dom'
import { ArrowRight, CheckCircle2, FileQuestion, RotateCcw } from 'lucide-react'
import { useAppState } from '../context/AppStateContext'
import { listeningById } from '../data/listening'
import { readingById } from '../data/reading'
import { isCorrect } from '../lib/score'
import { PageHeader } from '../components/layout/PageHeader'
import { ResultSummary } from '../components/practice/ResultSummary'
import { ExplanationCard } from '../components/practice/ExplanationCard'
import { Button, buttonClass } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { NotFoundPage } from './NotFoundPage'

export function ResultPage() {
  const { attemptId } = useParams()
  const { attempts } = useAppState()
  const attempt = attempts.find((item) => item.id === attemptId)

  if (!attempt) return <NotFoundPage />

  const set =
    attempt.subject === 'listening'
      ? listeningById[attempt.setId]
      : readingById[attempt.setId]

  const wrongCount = set
    ? set.questions.filter((question) => !isCorrect(question, attempt.answers[question.id])).length
    : attempt.wrong.length

  return (
    <div>
      <PageHeader
        eyebrow="练习结果"
        title="本次练习报告"
        description="逐题查看你的作答、正确答案与解析。所有判分均在浏览器本地完成。"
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

      {wrongCount === 0 && (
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
            />
          ))}
        </div>
      ) : (
        <EmptyState
          className="mt-5"
          icon={<FileQuestion size={22} />}
          title="找不到原题内容"
          description="这份记录对应的套题不在本地假数据中，仍可在答题记录里查看分数。"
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
