import { cn } from '../../lib/cn'
import { Button } from '../ui/Button'

interface SubmitBarProps {
  answered: number
  total: number
  onSubmit: () => void
  className?: string
  compact?: boolean
}

export function SubmitBar({ answered, total, onSubmit, className, compact }: SubmitBarProps) {
  const remaining = total - answered

  return (
    <div
      className={cn(
        'rounded-2xl border border-line bg-white/95 p-4 shadow-card backdrop-blur',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-ink-soft">
          已答 <span className="font-semibold tabular text-ink">{answered}</span> / {total}
        </span>
        <span className={cn('text-xs tabular', remaining ? 'text-amber-600' : 'text-emerald-600')}>
          {remaining ? `还剩 ${remaining} 题` : '全部完成'}
        </span>
      </div>
      <Button fullWidth className="mt-3" size={compact ? 'md' : 'lg'} onClick={onSubmit}>
        交卷并查看成绩
      </Button>
    </div>
  )
}
