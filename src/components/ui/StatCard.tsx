import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

interface StatCardProps {
  label: string
  value: ReactNode
  suffix?: string
  hint?: string
  icon?: ReactNode
  tone?: 'brand' | 'emerald' | 'amber' | 'violet'
  className?: string
}

const tones = {
  brand: 'bg-brand-soft text-brand',
  emerald: 'bg-accent-soft text-emerald-600',
  amber: 'bg-warn-soft text-amber-600',
  violet: 'bg-violet-soft text-violetline',
}

export function StatCard({ label, value, suffix, hint, icon, tone = 'brand', className }: StatCardProps) {
  return (
    <div className={cn('rounded-2xl border border-line bg-white p-4 shadow-card md:p-5', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-ink-soft">{label}</span>
        {icon && (
          <span className={cn('flex h-8 w-8 items-center justify-center rounded-lg', tones[tone])}>
            {icon}
          </span>
        )}
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <span className="text-2xl font-semibold tabular text-ink md:text-[26px]">{value}</span>
        {suffix && <span className="text-sm text-ink-muted">{suffix}</span>}
      </div>
      {hint && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
    </div>
  )
}
