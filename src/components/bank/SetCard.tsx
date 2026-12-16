import { Link } from 'react-router-dom'
import { ArrowRight, Clock3, ListChecks, Sparkles } from 'lucide-react'
import type { QuestionSet } from '../../types'
import { difficultyMeta, subjectStyles } from '../../lib/subjectStyle'
import { Badge } from '../ui/Badge'
import { cn } from '../../lib/cn'

interface SetCardProps {
  set: QuestionSet
  tone: keyof typeof subjectStyles
}

export function SetCard({ set, tone }: SetCardProps) {
  const style = subjectStyles[tone]
  const difficulty = difficultyMeta[set.difficulty]

  return (
    <Link
      to={`/${set.subject}/${set.id}`}
      className="group flex flex-col rounded-2xl border border-line bg-white p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-float"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={set.subject === 'listening' ? 'blue' : 'emerald'}>{set.typeLabel}</Badge>
        <Badge tone={difficulty.tone}>{difficulty.label}</Badge>
        {set.source === 'ai_practice' && (
          <Badge tone="violet">
            <Sparkles size={12} />
            AI 生成，答案仅供参考
          </Badge>
        )}
      </div>

      <h3 className="mt-3 text-[17px] font-semibold leading-snug text-ink">{set.title}</h3>
      <p className={cn('mt-0.5 text-xs font-medium uppercase tracking-wide', style.text)}>{set.titleEn}</p>
      <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-ink-soft">{set.description}</p>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1">
          <ListChecks size={14} />
          {set.questions.length} 题
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock3 size={14} />
          {set.durationMin} 分钟
        </span>
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-line pt-4">
        <span className="text-sm font-medium text-ink transition-colors group-hover:text-brand">开始练习</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-50 text-ink-muted transition-colors group-hover:bg-brand group-hover:text-white">
          <ArrowRight size={15} />
        </span>
      </div>
    </Link>
  )
}
