import type { SubjectColor, SubjectId } from '../types'

interface SubjectStyle {
  tile: string
  text: string
  soft: string
  border: string
  gradient: string
  dot: string
}

export const subjectStyles: Record<SubjectColor, SubjectStyle> = {
  blue: {
    tile: 'bg-blue-50 text-blue-600',
    text: 'text-blue-600',
    soft: 'bg-brand-soft',
    border: 'border-blue-100',
    gradient: 'from-blue-500 to-indigo-500',
    dot: 'bg-blue-500',
  },
  emerald: {
    tile: 'bg-accent-soft text-emerald-600',
    text: 'text-emerald-600',
    soft: 'bg-accent-soft',
    border: 'border-emerald-100',
    gradient: 'from-emerald-500 to-teal-500',
    dot: 'bg-emerald-500',
  },
  amber: {
    tile: 'bg-warn-soft text-amber-600',
    text: 'text-amber-600',
    soft: 'bg-warn-soft',
    border: 'border-amber-100',
    gradient: 'from-amber-400 to-orange-500',
    dot: 'bg-amber-500',
  },
  violet: {
    tile: 'bg-violet-soft text-violetline',
    text: 'text-violetline',
    soft: 'bg-violet-soft',
    border: 'border-violet-100',
    gradient: 'from-violet-500 to-purple-500',
    dot: 'bg-violet-500',
  },
}

export const subjectColorById: Record<SubjectId, SubjectColor> = {
  listening: 'blue',
  reading: 'emerald',
  writing: 'amber',
  speaking: 'violet',
}

export const difficultyMeta = {
  easy: { label: '基础', tone: 'emerald' as const },
  medium: { label: '进阶', tone: 'amber' as const },
  hard: { label: '挑战', tone: 'danger' as const },
}
