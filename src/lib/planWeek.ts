import type {
  CurrentPlan,
  PlanTask,
  PlanTaskType,
  PlanVersionSummary,
  PlanWeek,
  PlanWeekPendingReason,
  PlanWeekStatus,
} from '../types'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0

const isIsoDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)

const PLAN_TASK_TYPES: readonly PlanTaskType[] = [
  'dictation',
  'listening',
  'reading',
  'writing',
  'speaking',
  'review',
]

export const isPlanTaskType = (value: unknown): value is PlanTaskType =>
  PLAN_TASK_TYPES.some((type) => type === value)

const isNullableText = (value: unknown): value is string | null =>
  value === null || typeof value === 'string'

const isPlanTask = (value: unknown): value is PlanTask => {
  if (!isRecord(value)) return false
  if (!isText(value.id) || !isIsoDate(value.date) || !isText(value.title)) return false
  if (!isPlanTaskType(value.type)) return false
  if (
    typeof value.durationMinutes !== 'number' ||
    !Number.isInteger(value.durationMinutes) ||
    value.durationMinutes <= 0
  ) {
    return false
  }
  return isNullableText(value.setId) && isNullableText(value.setTitle)
}

const isPlanWeekStatus = (value: unknown): value is PlanWeekStatus =>
  value === 'pending' || value === 'ready'

const isPendingReason = (value: unknown): value is PlanWeekPendingReason =>
  value === 'weekend' || value === 'quota'

/**
 * 与服务端返回结构一致：
 * - ready：重点 3–5 条，任务非空且逐条合法，无待生成原因；
 * - pending：待生成，无任务，必须带待生成原因（周末确认或今日额度不足）。
 */
const isPlanWeek = (value: unknown): value is PlanWeek => {
  if (!isRecord(value)) return false
  if (typeof value.weekNo !== 'number' || !Number.isInteger(value.weekNo)) return false
  if (!isIsoDate(value.weekStart) || !isIsoDate(value.weekEnd)) return false
  if (!isText(value.theme)) return false
  if (!Array.isArray(value.focus)) return false

  const status: PlanWeekStatus = value.status === 'pending' ? 'pending' : 'ready'

  if (status === 'pending') {
    if (!isPendingReason(value.pendingReason)) return false
    if (value.focus.length > 5 || !value.focus.every(isText)) return false
    return Array.isArray(value.tasks) && value.tasks.length === 0
  }

  if (value.pendingReason !== null) return false
  if (value.focus.length < 3 || value.focus.length > 5) return false
  if (!value.focus.every(isText)) return false
  if (!Array.isArray(value.tasks) || value.tasks.length === 0) return false
  return value.tasks.every(isPlanTask)
}

const isPlanVersionSummary = (value: unknown): value is PlanVersionSummary => {
  if (!isRecord(value)) return false
  if (!isText(value.id)) return false
  if (
    typeof value.version !== 'number' ||
    !Number.isInteger(value.version) ||
    value.version <= 0
  ) {
    return false
  }
  return isNullableText(value.undoDeadline)
}

/** 首期只展示当前版本的周 1；版本与周缺一不可。 */
export const isCurrentPlan = (value: unknown): value is CurrentPlan => {
  if (!isRecord(value)) return false
  if (!isPlanVersionSummary(value.version)) return false
  if (!isPlanWeek(value.week)) return false
  return value.week.weekNo === 1
}
