import { CalendarDays, Clock3, Target, Trophy } from 'lucide-react'
import type { AttemptRecord } from '../../types'
import { subjectMap } from '../../data/subjects'
import { formatDate, formatDuration, formatPercent } from '../../lib/format'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'
import { ProgressRing } from '../ui/ProgressRing'

interface ResultSummaryProps {
  attempt: AttemptRecord
}

export function ResultSummary({ attempt }: ResultSummaryProps) {
  const subject = subjectMap[attempt.subject]
  const tone = attempt.band >= 7 ? 'emerald' : attempt.band >= 6 ? 'brand' : 'amber'
  const stats = [
    { label: '正确率', value: formatPercent(attempt.accuracy), icon: <Target size={15} /> },
    { label: '答对题数', value: `${attempt.score} / ${attempt.total}`, icon: <Trophy size={15} /> },
    { label: '用时', value: formatDuration(attempt.durationSec), icon: <Clock3 size={15} /> },
    { label: '完成时间', value: formatDate(attempt.finishedAt), icon: <CalendarDays size={15} /> },
  ]

  return (
    <Card className="overflow-hidden">
      <div className="grid gap-6 p-5 md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:p-7">
        <div className="flex flex-col items-center gap-2">
          <ProgressRing
            value={attempt.accuracy * 100}
            size={148}
            stroke={11}
            tone={tone}
            label={attempt.band.toFixed(1)}
            sublabel="Band 预估"
          />
          <Badge tone={attempt.band >= 7 ? 'emerald' : attempt.band >= 6 ? 'brand' : 'amber'}>
            {attempt.band >= 7 ? '表现优秀' : attempt.band >= 6 ? '稳步提升' : '继续加油'}
          </Badge>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={attempt.subject === 'listening' ? 'blue' : 'emerald'}>{subject.name}</Badge>
            <span className="text-xs text-ink-muted">本次练习成绩</span>
          </div>
          <h2 className="mt-2 text-xl font-semibold leading-snug text-ink md:text-2xl">{attempt.title}</h2>
          <p className="mt-1 text-sm text-ink-soft">
            共 {attempt.total} 题，答对 {attempt.score} 题
            {attempt.wrong.length ? `，${attempt.wrong.length} 道错题已附解析。` : '，全部答对。'}
          </p>

          <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stats.map((stat) => (
              <div key={stat.label} className="rounded-xl border border-line bg-slate-50/60 px-3 py-2.5">
                <dt className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                  {stat.icon}
                  {stat.label}
                </dt>
                <dd className="mt-1 truncate text-sm font-semibold tabular text-ink">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <div className="border-t border-line bg-slate-50/50 px-5 py-3 text-xs text-ink-muted md:px-7">
        成绩由本地规则判分生成，不经过任何服务器；Band 为正确率换算的参考值，非官方分数。
      </div>
    </Card>
  )
}
