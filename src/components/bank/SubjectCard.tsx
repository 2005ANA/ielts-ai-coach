import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import type { SubjectMeta } from '../../types'
import { subjectStyles } from '../../lib/subjectStyle'
import { SubjectIcon } from '../ui/SubjectIcon'
import { cn } from '../../lib/cn'

export function SubjectCard({ subject }: { subject: SubjectMeta }) {
  const style = subjectStyles[subject.color]

  return (
    <Link
      to={`/bank/${subject.id}`}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-white p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-float"
    >
      <div
        className={cn(
          'pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-gradient-to-br opacity-[0.09] blur-md transition-opacity group-hover:opacity-[0.16]',
          style.gradient,
        )}
      />

      <div className="flex items-start justify-between gap-3">
        <span className={cn('flex h-11 w-11 items-center justify-center rounded-xl', style.tile)}>
          <SubjectIcon subject={subject.id} size={22} />
        </span>
        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-line text-ink-muted transition-colors group-hover:border-brand group-hover:text-brand">
          <ArrowUpRight size={16} />
        </span>
      </div>

      <div className="mt-4">
        <div className="flex items-baseline gap-2">
          <h3 className="text-lg font-semibold text-ink">{subject.name}</h3>
          <span className="text-xs font-medium uppercase tracking-wider text-ink-muted">{subject.nameEn}</span>
        </div>
        <p className={cn('mt-0.5 text-xs font-medium', style.text)}>{subject.tagline}</p>
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-ink-soft">{subject.description}</p>
      </div>

      <div className="mt-auto flex items-center justify-between border-t border-line pt-3.5 text-xs text-ink-muted">
        <span>{subject.setCount} 组练习</span>
        <span>{subject.durationLabel}</span>
      </div>
    </Link>
  )
}
