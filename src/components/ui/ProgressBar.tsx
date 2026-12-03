import { cn } from '../../lib/cn'

interface ProgressBarProps {
  value: number
  max?: number
  tone?: 'brand' | 'emerald' | 'amber' | 'danger'
  size?: 'sm' | 'md'
  label?: string
  className?: string
}

const tones = {
  brand: 'bg-brand',
  emerald: 'bg-accent',
  amber: 'bg-warn',
  danger: 'bg-danger',
}

export function ProgressBar({ value, max = 100, tone = 'brand', size = 'md', label, className }: ProgressBarProps) {
  const percent = Math.min(100, Math.max(0, (value / max) * 100))

  return (
    <div className={cn('w-full', className)}>
      {label && (
        <div className="mb-1.5 flex items-center justify-between text-xs text-ink-muted">
          <span>{label}</span>
          <span className="tabular">{Math.round(percent)}%</span>
        </div>
      )}
      <div
        className={cn('w-full overflow-hidden rounded-full bg-slate-100', size === 'sm' ? 'h-1.5' : 'h-2.5')}
        role="progressbar"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-500', tones[tone])}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}
