import { isFiniteNumber, isRecord } from '../_shared/ai.ts'
import { fromEpochDay } from './blueprint.ts'
import {
  REFERENCE_MATERIAL_SYSTEM_RULE,
  renderReferenceMaterials,
  type PlannedReferenceMaterial,
} from './materials.ts'
import { PLAN_CONTEXT_SYSTEM_RULE, renderPlanKnowledge } from './knowledge.ts'
import { renderPlanningProfile, type PlanningProfile } from './profile.ts'

export const SUBJECT_IDS = ['listening', 'reading', 'writing', 'speaking'] as const
export type SubjectId = (typeof SUBJECT_IDS)[number]

export const isSubjectId = (value: unknown): value is SubjectId =>
  SUBJECT_IDS.some((subject) => subject === value)

export const WEEK_TASK_TYPES = [
  'dictation',
  'listening',
  'reading',
  'writing',
  'speaking',
  'review',
] as const
export type WeekTaskType = (typeof WEEK_TASK_TYPES)[number]

export const isWeekTaskType = (value: unknown): value is WeekTaskType =>
  WEEK_TASK_TYPES.some((type) => type === value)

export interface CatalogEntry {
  id: string
  subject: SubjectId
  title: string
  typeLabel: string
  difficulty: string
  durationMin: number
}

/**
 * 第 1 周只让 AI 填「本周重点」和任务内容。
 * 日期由代码按自然周算好，day 只表示本周第几天（1 = 周一），禁止返回日期。
 */
export const WEEK_SYSTEM_PROMPT = `你是雅思备考规划师。用户已确认备考蓝图，现在只需要你细化第一周的任务。

只输出一个 JSON 对象，不要输出任何解释或 Markdown：
{
  "focus": ["本周重点 1", "本周重点 2", "本周重点 3"],
  "tasks": [
    { "day": 1, "title": "任务标题", "type": "reading", "durationMinutes": 30, "setId": "题集 UUID 或 null" }
  ]
}

硬性规则：
1. focus 为 3–5 条简体中文短句，写本周要突破的能力重点。
2. day 是本周第几天，1 = 周一 …… 7 = 周日；只允许使用用户给出的可用天范围。
   绝对不要输出日期、月份或星期文本。
3. type 只能是 dictation / listening / reading / writing / speaking / review 之一。
4. durationMinutes 为正整数（分钟）。同一天所有任务的时长之和不得超过用户的每日可用时长。
   单条任务时长要合理：排 2 条时各占每日可用时长的一半左右，排 3 条时各占三分之一左右，
   单条最多不超过每日可用时长的一半（当天只排 1 条时不受此限），避免靠后任务被裁剪后当天又只剩 1 条。
5. setId 只能取用户给出的题集目录里的 ID，且题集科目必须与 type 一致；
   type 为 dictation 或 review 时 setId 必须为 null；没有合适题集时也必须为 null。
6. title 为 30 字以内的简体中文，具体到可执行的动作。
7. 每个可安排日生成 2–3 条任务；只有当日可用时长不足 30 分钟时才允许 1 条；不要排到可用天范围之外。
8. 每天至少要覆盖 1 个输入型科目（dictation / listening / reading）和 1 个输出型科目（writing / speaking）；
   当日可用时长不足 30 分钟时，当天只排 1 条，输入型与输出型隔日交替，不强制两类都覆盖。
   可用天数足够时，薄弱项所在的科目每周至少安排 3 次；可用天数不足时按可用天数尽量多排。
9. ${REFERENCE_MATERIAL_SYSTEM_RULE}
10. ${PLAN_CONTEXT_SYSTEM_RULE}`

export interface WeekPromptInput {
  weekNo: number
  theme: string
  weekStart: string
  weekEnd: string
  firstAllowedDay: number
  maxDay: number
  targetBand: number
  dailyMinutes: number
  weakSubjects: SubjectId[]
  catalog: CatalogEntry[]
  referenceMaterials: PlannedReferenceMaterial[]
  profile: PlanningProfile
}

export const buildWeekUserPrompt = (input: WeekPromptInput): string => {
  const {
    weekNo,
    theme,
    weekStart,
    weekEnd,
    firstAllowedDay,
    maxDay,
    targetBand,
    dailyMinutes,
    weakSubjects,
    catalog,
    referenceMaterials,
  } = input

  const weakText = weakSubjects.length ? weakSubjects.join('、') : '未指定'

  const catalogText = catalog.length
    ? catalog
        .map(
          (entry) =>
            `${entry.id} | ${entry.subject} | ${entry.title} | ${entry.typeLabel} | ${entry.difficulty} | ${entry.durationMin}`,
        )
        .join('\n')
    : '（题集目录为空：所有任务的 setId 必须为 null）'

  const lines = [
    `第 ${weekNo} 周主题：${theme}`,
    `本周日期范围（仅供你理解节奏，不要在输出里写日期）：${weekStart} 至 ${weekEnd}`,
    `允许安排的天：day ${firstAllowedDay} 至 day ${maxDay}（1 = 周一，7 = 周日）`,
    `目标分数：Band ${targetBand}`,
    `每日可用时长：${dailyMinutes} 分钟`,
    `薄弱项：${weakText}`,
    '',
    '题集目录（每行：ID | 科目 | 标题 | 类型标签 | 难度 | 时长分钟）：',
    catalogText,
  ]

  lines.push(
    '',
    renderPlanKnowledge(),
    '',
    renderPlanningProfile(input.profile),
    '参考调整：按 <planning_profile> 的当前水平/模考分调整训练内容与难度（水平越低越侧重词汇语法与题型方法、任务更保守；水平越高越侧重专项强化与模考节奏、材料更难），按薄弱项调整各科频次；任务结构、可用天、每日时长、题集 ID 等硬规则仍以本提示为准。',
  )

  if (referenceMaterials.length > 0) {
    lines.push(
      '',
      `用户参考资料：${referenceMaterials.length} 份（见下方 <reference_material> 段，作为重要参考）。`,
      '当前水平画像与用户参考资料是重要参考，用于调整训练重点、任务内容与难度；任务结构、可用天、每日时长、题集 ID 等硬规则仍以本提示为准。',
      '',
      renderReferenceMaterials(referenceMaterials),
    )
  }

  lines.push('', '请安排本周任务。')

  return lines.join('\n')
}

export interface WeekParserContext {
  weekStartEpoch: number
  weekEndEpoch: number
  firstAllowedEpoch: number
  dailyMinutes: number
  catalog: Map<string, CatalogEntry>
}

export interface ParsedWeekTask {
  planDate: string
  title: string
  type: WeekTaskType
  durationMinutes: number
  setId: string | null
  setTitle: string | null
  setSubject: SubjectId | null
  sortOrder: number
}

export interface ParsedWeekPlan {
  focus: string[]
  tasks: ParsedWeekTask[]
}

const MAX_TITLE_LENGTH = 60

const cleanedText = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text ? text : null
}

/**
 * 结构不合法返回 null（不落库、不扣次）；单条任务越界只丢弃该任务。
 * 单条任务超过每日可用时长、或裁剪后无任务则本次失败。
 * 题集 ID 不在目录或科目不匹配时保留任务、去掉绑定，不算失败。
 */
export const parseWeekPlan = (
  value: unknown,
  context: WeekParserContext,
): ParsedWeekPlan | null => {
  if (!isRecord(value)) return null

  if (!Array.isArray(value.focus) || value.focus.length < 3 || value.focus.length > 5) {
    return null
  }
  const focus: string[] = []
  for (const line of value.focus) {
    const text = cleanedText(line)
    if (!text) return null
    focus.push(text)
  }

  if (!Array.isArray(value.tasks) || value.tasks.length === 0) return null

  const tasks: ParsedWeekTask[] = []
  const usedByDay = new Map<number, number>()

  for (const item of value.tasks) {
    if (!isRecord(item)) return null

    if (!isFiniteNumber(item.day) || !Number.isInteger(item.day)) return null
    const day = item.day
    // 第 8 天这类越界日期只丢该任务，不判整体失败
    if (day < 1 || day > 7) continue

    const title = cleanedText(item.title)
    if (!title || title.length > MAX_TITLE_LENGTH) return null

    if (!isWeekTaskType(item.type)) return null
    const type = item.type

    if (
      !isFiniteNumber(item.durationMinutes) ||
      !Number.isInteger(item.durationMinutes) ||
      item.durationMinutes <= 0
    ) {
      return null
    }
    const durationMinutes = item.durationMinutes

    const planEpoch = context.weekStartEpoch + day - 1
    // 越界日期：第 1 周从确认日开始，到本周日且不晚于考试前一天
    if (planEpoch < context.firstAllowedEpoch || planEpoch > context.weekEndEpoch) continue

    // 单个任务就超过每日可用时长，无法裁剪出合法方案，本次生成失败
    if (durationMinutes > context.dailyMinutes) return null

    const used = usedByDay.get(day) ?? 0
    // 单日合计超时长：按返回顺序保留靠前任务，丢弃靠后的
    if (used + durationMinutes > context.dailyMinutes) continue
    usedByDay.set(day, used + durationMinutes)

    let setId: string | null = null
    let setTitle: string | null = null
    let setSubject: SubjectId | null = null

    if (type !== 'dictation' && type !== 'review' && typeof item.setId === 'string') {
      const entry = context.catalog.get(item.setId)
      if (entry && entry.subject === type) {
        setId = entry.id
        setTitle = entry.title
        setSubject = entry.subject
      }
    }

    tasks.push({
      planDate: fromEpochDay(planEpoch),
      title,
      type,
      durationMinutes,
      setId,
      setTitle,
      setSubject,
      sortOrder: tasks.length,
    })
  }

  // 裁剪后一条任务都不剩，说明内容不可用
  if (tasks.length === 0) return null

  return { focus, tasks }
}
