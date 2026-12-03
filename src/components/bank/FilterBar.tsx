import { RotateCcw } from 'lucide-react'
import { cn } from '../../lib/cn'

export interface FilterOption {
  value: string
  label: string
  count?: number
}

export interface FilterGroup {
  label: string
  value: string
  options: FilterOption[]
  onChange: (value: string) => void
}

interface FilterBarProps {
  groups: FilterGroup[]
  onReset?: () => void
  className?: string
}

export function FilterBar({ groups, onReset, className }: FilterBarProps) {
  return (
    <div className={cn('rounded-2xl border border-line bg-white p-4 shadow-card md:p-5', className)}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-8">
        {groups.map((group) => (
          <div key={group.label} className="min-w-0">
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-ink-muted">{group.label}</p>
            <div className="flex flex-wrap gap-2">
              {group.options.map((option) => {
                const active = option.value === group.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => group.onChange(option.value)}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors',
                      active
                        ? 'border-brand/30 bg-brand-soft font-medium text-brand'
                        : 'border-line bg-white text-ink-soft hover:border-slate-300 hover:text-ink',
                    )}
                  >
                    {option.label}
                    {typeof option.count === 'number' && (
                      <span className={cn('text-[11px] tabular', active ? 'text-brand/70' : 'text-ink-muted')}>
                        {option.count}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        ))}

        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 self-end rounded-full px-3 text-sm text-ink-muted hover:bg-slate-50 hover:text-ink lg:ml-auto"
          >
            <RotateCcw size={14} />
            重置
          </button>
        )}
      </div>
    </div>
  )
}
