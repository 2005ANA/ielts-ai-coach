import { useEffect, useState } from 'react'
import { AlertCircle, Loader2, TrendingUp } from 'lucide-react'
import {
  fetchAiPracticeComparison,
  type AccuracyBucket,
  type AiPracticeComparisonParams,
  type TagAccuracyComparison,
} from '../../data/aiQuestions'
import { formatPercent } from '../../lib/format'
import { Card } from '../ui/Card'
import { ProgressBar } from '../ui/ProgressBar'

interface BucketColumn {
  label: string
  bucket: AccuracyBucket
  tone: 'brand' | 'amber' | 'emerald'
  emptyText: string
}

function BucketBlock({ label, bucket, tone, emptyText }: BucketColumn) {
  return (
    <div className="rounded-xl border border-line bg-slate-50/60 px-3 py-2.5">
      <p className="text-[11px] text-ink-muted">{label}</p>
      {bucket.total > 0 ? (
        <>
          <p className="mt-1 text-base font-semibold tabular text-ink">
            {formatPercent(bucket.accuracy)}
          </p>
          <p className="mt-0.5 text-[11px] tabular text-ink-muted">
            {bucket.correct}/{bucket.total} 题
          </p>
          <ProgressBar
            className="mt-1.5"
            value={bucket.accuracy * 100}
            tone={tone}
            size="sm"
          />
        </>
      ) : (
        <p className="mt-1.5 text-xs text-ink-muted">{emptyText}</p>
      )}
    </div>
  )
}

function ComparisonRow({ row }: { row: TagAccuracyComparison }) {
  return (
    <div>
      <p className="text-sm font-medium text-ink">{row.tag}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <BucketBlock label="本次同类题" bucket={row.current} tone="brand" emptyText="本次暂无样本" />
        <BucketBlock
          label="历史正确率（非 AI 题集）"
          bucket={row.history}
          tone="amber"
          emptyText="暂无历史样本"
        />
        <BucketBlock
          label="AI 同类题累计"
          bucket={row.aiPractice}
          tone="emerald"
          emptyText="暂无 AI 同类题样本"
        />
      </div>
    </div>
  )
}

export function PracticeComparison(props: AiPracticeComparisonParams) {
  const { userId, currentAttemptId, currentSet, currentAttempt } = props
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [rows, setRows] = useState<TagAccuracyComparison[]>([])

  useEffect(() => {
    let active = true
    setStatus('loading')

    fetchAiPracticeComparison({ userId, currentAttemptId, currentSet, currentAttempt })
      .then((data) => {
        if (!active) return
        setRows(data)
        setStatus('ready')
      })
      .catch((error: unknown) => {
        console.error('加载同类题正确率对比失败：', error)
        if (active) setStatus('error')
      })

    return () => {
      active = false
    }
  }, [userId, currentAttemptId, currentSet, currentAttempt])

  if (status === 'loading') {
    return (
      <Card className="mt-4 flex items-center gap-2 px-4 py-3 text-sm text-ink-muted">
        <Loader2 size={15} className="animate-spin" />
        正在统计同类题正确率…
      </Card>
    )
  }

  if (status === 'error') {
    return (
      <Card className="mt-4 flex items-center gap-2 border-amber-100 bg-warn-soft/40 px-4 py-3 text-sm text-ink-soft">
        <AlertCircle size={15} className="shrink-0 text-amber-500" />
        暂时无法加载历史对比，本次成绩仍可正常查看
      </Card>
    )
  }

  if (rows.length === 0) return null

  return (
    <Card className="mt-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
          <TrendingUp size={16} className="text-brand" />
          同类题正确率对比
        </h2>
        <span className="text-xs text-ink-muted">按本题集题型统计</span>
      </div>
      <div className="mt-4 space-y-4">
        {rows.map((row) => (
          <ComparisonRow key={row.tag} row={row} />
        ))}
      </div>
    </Card>
  )
}
