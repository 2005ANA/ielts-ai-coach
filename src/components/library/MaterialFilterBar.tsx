import { RotateCcw, Search, X } from 'lucide-react'
import type { MaterialType } from '../../types'
import { MATERIAL_TYPES } from '../../lib/materialImport'
import { cn } from '../../lib/cn'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'

export type MaterialTypeFilter = MaterialType | 'all'

interface MaterialFilterBarProps {
  typeFilter: MaterialTypeFilter
  query: string
  onTypeChange: (value: MaterialTypeFilter) => void
  onQueryChange: (value: string) => void
  onReset: () => void
}

const TYPE_OPTIONS: readonly { value: MaterialTypeFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  ...MATERIAL_TYPES.map((type) => ({ value: type.id, label: type.label })),
]

export const hasActiveFilters = (typeFilter: MaterialTypeFilter, query: string) =>
  typeFilter !== 'all' || query.trim().length > 0

export function MaterialFilterBar({
  typeFilter,
  query,
  onTypeChange,
  onQueryChange,
  onReset,
}: MaterialFilterBarProps) {
  const active = hasActiveFilters(typeFilter, query)

  return (
    <Card className="p-4 md:p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="material-search" className="sr-only">
            按标题搜索资料
          </label>
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
          />
          <input
            id="material-search"
            type="text"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="按标题搜索资料"
            className="h-11 w-full rounded-xl border border-line bg-slate-50/70 pl-9 pr-12 text-base text-ink placeholder:text-ink-muted focus:border-brand focus:bg-white focus:outline-none"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="清空搜索"
              className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted hover:bg-slate-100 hover:text-ink"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div role="group" aria-label="按资料类型筛选" className="flex flex-wrap gap-2">
          {TYPE_OPTIONS.map((option) => {
            const pressed = option.value === typeFilter
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={pressed}
                onClick={() => onTypeChange(option.value)}
                className={cn(
                  'inline-flex h-9 items-center rounded-full border px-3.5 text-sm transition-colors',
                  pressed
                    ? 'border-brand/30 bg-brand-soft font-medium text-brand'
                    : 'border-line bg-white text-ink-soft hover:border-slate-300 hover:text-ink',
                )}
              >
                {option.label}
              </button>
            )
          })}
        </div>

        {active && (
          <Button variant="ghost" size="sm" onClick={onReset} className="shrink-0 self-start lg:self-auto">
            <RotateCcw size={14} />
            重置
          </Button>
        )}
      </div>
    </Card>
  )
}
