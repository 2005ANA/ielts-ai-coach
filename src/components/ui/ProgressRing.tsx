import { cn } from '../../lib/cn'

interface ProgressRingProps {
  value: number
  size?: number
  stroke?: number
  tone?: 'brand' | 'emerald' | 'amber'
  label?: string
  sublabel?: string
  className?: string
}

const toneColor = {
  brand: '#2563eb',
  emerald: '#10b981',
  amber: '#f59e0b',
}

export function ProgressRing({
  value,
  size = 132,
  stroke = 10,
  tone = 'brand',
  label,
  sublabel,
  className,
}: ProgressRingProps) {
  const clamped = Math.min(100, Math.max(0, value))
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (clamped / 100) * circumference

  return (
    <div
      className={cn('relative inline-flex items-center justify-center', className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label ?? ''} ${Math.round(clamped)}%`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#eef2f8"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={toneColor[tone]}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 700ms ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {label && <span className="text-2xl font-semibold tabular text-ink">{label}</span>}
        {sublabel && <span className="mt-0.5 text-xs text-ink-muted">{sublabel}</span>}
      </div>
    </div>
  )
}
