import type { PlanBlueprint, PlanBlueprintStage, PlanBlueprintWeek } from '../types'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0

const isStage = (value: unknown): value is PlanBlueprintStage => {
  if (!isRecord(value)) return false
  if (!isText(value.name) || !isText(value.goal)) return false
  if (!Array.isArray(value.focus) || value.focus.length < 2 || value.focus.length > 4) {
    return false
  }
  if (!value.focus.every(isText)) return false
  return isFiniteNumber(value.weeks) && Number.isInteger(value.weeks) && value.weeks > 0
}

const isWeek = (value: unknown, totalWeeks: number): value is PlanBlueprintWeek => {
  if (!isRecord(value)) return false
  if (
    !isFiniteNumber(value.week) ||
    !Number.isInteger(value.week) ||
    value.week < 1 ||
    value.week > totalWeeks
  ) {
    return false
  }
  return isText(value.theme)
}

/** 与服务端 parseBlueprint 同规则：结构不合法（含周主题重复）直接拒绝展示。 */
export const isPlanBlueprint = (value: unknown): value is PlanBlueprint => {
  if (!isRecord(value)) return false
  if (!isFiniteNumber(value.totalWeeks) || !Number.isInteger(value.totalWeeks)) return false
  if (value.totalWeeks < 1) return false
  if (!Array.isArray(value.stages) || value.stages.length === 0) return false
  if (!Array.isArray(value.weeks) || value.weeks.length !== value.totalWeeks) return false

  const stageCount = value.stages.length
  const stageCountValid =
    value.totalWeeks === 1
      ? stageCount === 1
      : stageCount >= 2 && stageCount <= 5 && stageCount <= value.totalWeeks
  if (!stageCountValid) return false
  if (!value.stages.every(isStage)) return false

  const weeksSum = value.stages.reduce((sum, stage) => sum + stage.weeks, 0)
  if (weeksSum !== value.totalWeeks) return false

  const seen = new Set<number>()
  const themes = new Set<string>()
  for (const item of value.weeks) {
    if (!isWeek(item, value.totalWeeks)) return false
    if (seen.has(item.week)) return false
    const theme = item.theme.trim()
    if (themes.has(theme)) return false
    seen.add(item.week)
    themes.add(theme)
  }

  return true
}
