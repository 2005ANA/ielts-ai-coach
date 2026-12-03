import { Clock3, Pause, Play } from 'lucide-react'
import { cn } from '../../lib/cn'
import { formatClock } from '../../lib/format'

interface CountdownTimerProps {
  remaining: number
  running: boolean
  urgent?: boolean
  showToggle?: boolean
  onToggle?: () => void
  className?: string
}

export function CountdownTimer({
  remaining,
  running,
  urgent,
  showToggle = true,
  onToggle,
  className,
}: CountdownTimerProps) {
  return (
    <div
      className={cn(
        'inline-flex items-center gap-2 rounded-xl border px-3 py-1.5',
        urgent
          ? 'border-amber-200 bg-warn-soft text-amber-600'
          : 'border-line bg-white text-ink',
        className,
      )}
      aria-live="polite"
    >
      <Clock3 size={16} className={urgent ? 'text-amber-500' : 'text-ink-muted'} />
      <span className="text-lg font-semibold leading-none tabular">{formatClock(remaining)}</span>
      {showToggle && onToggle && (
        <button
          type="button"
          onClick={onToggle}
          aria-label={running ? '暂停计时' : '继续计时'}
          className="ml-0.5 flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-black/5 hover:text-ink"
        >
          {running ? <Pause size={15} /> : <Play size={15} />}
        </button>
      )}
      {remaining === 0 && <span className="text-xs font-medium">时间到</span>}
    </div>
  )
}
