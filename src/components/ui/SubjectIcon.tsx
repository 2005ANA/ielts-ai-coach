import { BookOpen, Headphones, Mic, PenLine } from 'lucide-react'
import type { SubjectId } from '../../types'

const icons = {
  listening: Headphones,
  reading: BookOpen,
  writing: PenLine,
  speaking: Mic,
}

interface SubjectIconProps {
  subject: SubjectId
  size?: number
  strokeWidth?: number
}

export function SubjectIcon({ subject, size = 22, strokeWidth = 1.8 }: SubjectIconProps) {
  const Icon = icons[subject]
  return <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" />
}
