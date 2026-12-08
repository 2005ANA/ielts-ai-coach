import { isFiniteNumber, isRecord } from '../_shared/ai.ts'

const MS_PER_DAY = 86_400_000
const UTC8_OFFSET_MS = 8 * 60 * 60 * 1000

/** 严格解析 YYYY-MM-DD，非法日期返回 null。 */
export const toEpochDay = (iso: string): number | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utc = Date.UTC(year, month - 1, day)
  const check = new Date(utc)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return Math.floor(utc / MS_PER_DAY)
}

export const fromEpochDay = (epochDay: number): string => {
  const date = new Date(epochDay * MS_PER_DAY)
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** 0 = 周日；1970-01-01 是周四，所以加 4 对齐。 */
const weekdayOf = (epochDay: number): number => ((epochDay + 4) % 7 + 7) % 7

const mondayOfWeek = (epochDay: number): number => epochDay - ((weekdayOf(epochDay) + 6) % 7)

export const utc8TodayEpochDay = (now: Date = new Date()): number =>
  Math.floor((now.getTime() + UTC8_OFFSET_MS) / MS_PER_DAY)

/** 0 = 周日，1–6 = 周一至周六；确认蓝图的日期分支用这个判断。 */
export const utc8Weekday = (now: Date = new Date()): number => weekdayOf(utc8TodayEpochDay(now))

export interface PlanSkeleton {
  startMonday: string
  totalWeeks: number
  totalDays: number
}

/**
 * 日期骨架由代码计算，AI 只填内容。
 * 周一至周四从本周一开始，周五至周日从下周一开始；最后一周在考试前一天截止。
 * 考试超过 365 天时只排前 13 周，到期后重新规划。
 */
export const buildPlanSkeleton = (
  examDate: string,
  now: Date = new Date(),
): PlanSkeleton | null => {
  const examEpoch = toEpochDay(examDate)
  if (examEpoch === null) return null

  const todayEpoch = utc8TodayEpochDay(now)
  const totalDays = examEpoch - todayEpoch
  if (totalDays <= 0) return null

  const todayWeekday = weekdayOf(todayEpoch)
  const thisMonday = mondayOfWeek(todayEpoch)
  const startMonday = todayWeekday >= 1 && todayWeekday <= 4 ? thisMonday : thisMonday + 7

  const cutoffMonday = mondayOfWeek(examEpoch - 1)
  const naturalWeeks =
    cutoffMonday >= startMonday ? Math.floor((cutoffMonday - startMonday) / 7) + 1 : 1
  const totalWeeks = totalDays > 365 ? Math.min(naturalWeeks, 13) : naturalWeeks

  return {
    startMonday: fromEpochDay(startMonday),
    totalWeeks,
    totalDays,
  }
}

export interface BlueprintStage {
  name: string
  goal: string
  focus: string[]
  weeks: number
}

export interface BlueprintWeek {
  week: number
  theme: string
}

export interface Blueprint {
  stages: BlueprintStage[]
  weeks: BlueprintWeek[]
  totalWeeks: number
}

const cleanedText = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text ? text : null
}

/**
 * 结构不合法一律返回 null，不落库、不扣次：
 * - 单周只允许 1 个阶段；多周 2–5 个阶段且不超过总周数；
 * - 各阶段周数之和等于总周数；
 * - weeks 恰好 1..totalWeeks 且不重复、主题非空且互不重复。
 */
export const parseBlueprint = (value: unknown, totalWeeks: number): Blueprint | null => {
  if (!isRecord(value)) return null
  if (!Array.isArray(value.stages) || value.stages.length === 0) return null
  if (!Array.isArray(value.weeks) || value.weeks.length !== totalWeeks) return null

  const stageCount = value.stages.length
  const stageCountValid =
    totalWeeks === 1
      ? stageCount === 1
      : stageCount >= 2 && stageCount <= 5 && stageCount <= totalWeeks
  if (!stageCountValid) return null

  const stages: BlueprintStage[] = []
  for (const item of value.stages) {
    if (!isRecord(item)) return null

    const name = cleanedText(item.name)
    const goal = cleanedText(item.goal)
    if (!name || !goal) return null

    if (!Array.isArray(item.focus) || item.focus.length < 2 || item.focus.length > 4) {
      return null
    }
    const focus: string[] = []
    for (const line of item.focus) {
      const text = cleanedText(line)
      if (!text) return null
      focus.push(text)
    }

    if (!isFiniteNumber(item.weeks) || !Number.isInteger(item.weeks) || item.weeks <= 0) {
      return null
    }

    stages.push({ name, goal, focus, weeks: item.weeks })
  }

  const weeksSum = stages.reduce((sum, stage) => sum + stage.weeks, 0)
  if (weeksSum !== totalWeeks) return null

  const weeks: BlueprintWeek[] = []
  const seen = new Set<number>()
  const themes = new Set<string>()
  for (const item of value.weeks) {
    if (!isRecord(item)) return null
    if (
      !isFiniteNumber(item.week) ||
      !Number.isInteger(item.week) ||
      item.week < 1 ||
      item.week > totalWeeks
    ) {
      return null
    }
    if (seen.has(item.week)) return null

    const theme = cleanedText(item.theme)
    if (!theme || themes.has(theme)) return null

    seen.add(item.week)
    themes.add(theme)
    weeks.push({ week: item.week, theme })
  }

  weeks.sort((a, b) => a.week - b.week)

  return { stages, weeks, totalWeeks }
}
