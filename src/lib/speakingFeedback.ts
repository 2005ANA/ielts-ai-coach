import type { SpeakingFeedback } from '../types'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isBand = (value: unknown): value is number =>
  isFiniteNumber(value) && value >= 0 && value <= 9

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

export const isSpeakingFeedback = (value: unknown): value is SpeakingFeedback => {
  if (!isRecord(value)) return false
  return (
    isBand(value.overall) &&
    isBand(value.fluency) &&
    isBand(value.lexical) &&
    isBand(value.grammar) &&
    isBand(value.pronunciation) &&
    typeof value.transcript === 'string' &&
    isStringArray(value.highlights) &&
    isStringArray(value.improvements)
  )
}
