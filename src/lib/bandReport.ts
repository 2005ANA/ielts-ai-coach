import type { BandCriterion, BandReport } from '../types'

const CRITERION_KEYS: readonly BandCriterion['key'][] = [
  'task',
  'coherence',
  'lexical',
  'grammar',
]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isBand = (value: unknown): value is number =>
  isFiniteNumber(value) && value >= 0 && value <= 9

const isCriterionKey = (value: unknown): value is BandCriterion['key'] =>
  CRITERION_KEYS.some((key) => key === value)

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

const isCriterion = (value: unknown): value is BandCriterion => {
  if (!isRecord(value)) return false
  return (
    isCriterionKey(value.key) &&
    typeof value.label === 'string' &&
    isBand(value.band) &&
    typeof value.comment === 'string'
  )
}

const isImprovement = (value: unknown): value is { quote: string; suggestion: string } => {
  if (!isRecord(value)) return false
  return typeof value.quote === 'string' && typeof value.suggestion === 'string'
}

const isUpgradedSentence = (
  value: unknown,
): value is { before: string; after: string; reason: string } => {
  if (!isRecord(value)) return false
  return (
    typeof value.before === 'string' &&
    typeof value.after === 'string' &&
    typeof value.reason === 'string'
  )
}

export const isBandReport = (value: unknown): value is BandReport => {
  if (!isRecord(value)) return false
  return (
    isBand(value.overall) &&
    typeof value.summary === 'string' &&
    Array.isArray(value.criteria) &&
    value.criteria.length === CRITERION_KEYS.length &&
    value.criteria.every(isCriterion) &&
    isStringArray(value.strengths) &&
    Array.isArray(value.improvements) &&
    value.improvements.every(isImprovement) &&
    Array.isArray(value.upgradedSentences) &&
    value.upgradedSentences.every(isUpgradedSentence)
  )
}
