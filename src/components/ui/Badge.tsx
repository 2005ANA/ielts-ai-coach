import type { HTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

export type BadgeTone =
  | 'neutral'
  | 'brand'
  | 'blue'
  | 'emerald'
  | 'amber'
  | 'violet'
  | 'danger'

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-ink-soft',
  brand: 'bg-brand-soft text-brand',
  blue: 'bg-blue-50 text-blue-600',
  emerald: 'bg-accent-soft text-emerald-600',
  amber: 'bg-warn-soft text-amber-600',
  violet: 'bg-violet-soft text-violetline',
  danger: 'bg-danger-soft text-danger',
}

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone
}

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        tones[tone],
        className,
      )}
      {...props}
    />
  )
}
