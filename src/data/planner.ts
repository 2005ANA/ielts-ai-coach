import type {
  CurrentPlan,
  PlanTask,
  PlanWeekPendingReason,
  PlanWeekStatus,
  StudyGoal,
} from '../types'
import { AI_DAILY_LIMIT, USER_ERROR_MESSAGES } from '../lib/api'
import { mapStudyGoalRow, type StudyGoalRow } from '../lib/mappers'
import { isPlanTaskType } from '../lib/planWeek'
import { supabase } from '../lib/supabase'

const GOAL_COLUMNS =
  'user_id, exam_date, target_band, daily_minutes, weak_subjects, current_level, mock_band, updated_at'
const LEGACY_GOAL_COLUMNS = 'user_id, exam_date, target_band, daily_minutes, weak_subjects, updated_at'

interface PostgrestLikeError {
  code?: string
  message?: string
}

/** 0012 迁移未执行时新列不存在（42703），回退旧列读取/保存，避免老环境打不开规划页。 */
const isMissingColumnError = (error: PostgrestLikeError | null): boolean =>
  error?.code === '42703' || /column .*does not exist/i.test(error?.message ?? '')

export async function fetchStudyGoal(userId: string): Promise<StudyGoal | null> {
  let { data, error } = await supabase
    .from('study_goals')
    .select(GOAL_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle<StudyGoalRow>()

  if (error && isMissingColumnError(error)) {
    const fallback = await supabase
      .from('study_goals')
      .select(LEGACY_GOAL_COLUMNS)
      .eq('user_id', userId)
      .maybeSingle<StudyGoalRow>()
    data = fallback.data
    error = fallback.error
  }

  if (error) {
    console.error('加载备考目标失败：', error.message)
    throw new Error('加载备考目标失败，请稍后重试')
  }

  if (!data) return null

  // RLS 已限制本人可读，这里再判一次，避免未来策略调整后越权展示
  if (data.user_id !== userId) return null

  return mapStudyGoalRow(data)
}

export type StudyGoalInput = Omit<StudyGoal, 'updatedAt'>

export async function saveStudyGoal(goal: StudyGoalInput): Promise<StudyGoal> {
  const basePayload = {
    user_id: goal.userId,
    exam_date: goal.examDate,
    target_band: goal.targetBand,
    daily_minutes: goal.dailyMinutes,
    weak_subjects: goal.weakSubjects,
  }

  let { data, error } = await supabase
    .from('study_goals')
    .upsert(
      {
        ...basePayload,
        current_level: goal.currentLevel,
        mock_band: goal.mockBand,
      },
      { onConflict: 'user_id' },
    )
    .select(GOAL_COLUMNS)
    .single<StudyGoalRow>()

  if (error && isMissingColumnError(error)) {
    console.warn('study_goals 缺少当前水平字段，已按旧结构保存：', error.message)
    const fallback = await supabase
      .from('study_goals')
      .upsert(basePayload, { onConflict: 'user_id' })
      .select(LEGACY_GOAL_COLUMNS)
      .single<StudyGoalRow>()
    data = fallback.data
    error = fallback.error
  }

  if (error) {
    console.error('保存备考目标失败：', error.message)
    throw new Error('保存备考目标失败，请稍后重试')
  }

  if (!data || data.user_id !== goal.userId) {
    throw new Error('保存备考目标失败：数据库未返回本人记录')
  }

  return mapStudyGoalRow(data)
}

const UTC8_OFFSET_MS = 8 * 60 * 60 * 1000

/** 以 UTC+8 为自然日边界，与 Edge Function 的每日额度口径一致。 */
const startOfUtc8Day = (now: Date): string => {
  const shifted = new Date(now.getTime() + UTC8_OFFSET_MS)
  shifted.setUTCHours(0, 0, 0, 0)
  return new Date(shifted.getTime() - UTC8_OFFSET_MS).toISOString()
}

export interface AiQuotaSnapshot {
  remainingToday: number
}

/** 只读查询本人今日已用的 AI 次数；写用量由 Edge Function 负责。 */
export async function fetchAiQuota(userId: string): Promise<AiQuotaSnapshot> {
  const { count, error } = await supabase
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', startOfUtc8Day(new Date()))

  if (error) {
    console.error('加载今日 AI 额度失败：', error.message)
    throw new Error('加载今日 AI 额度失败，请稍后重试')
  }

  const used = count ?? 0
  return { remainingToday: Math.max(0, AI_DAILY_LIMIT - used) }
}

interface PlanVersionRow {
  id: string
  user_id: string
  version: number
  undo_deadline: string | null
}

interface PlanWeekRow {
  id: string
  user_id: string
  week_no: number
  week_start: string
  week_end: string
  theme: string
  focus: unknown
  status: string
  pending_reason: string | null
}

interface PlanTaskRow {
  id: string
  user_id: string
  plan_date: string
  title: string
  type: string
  duration_minutes: number
  set_id: string | null
  set_title: string | null
}

/** 读取本人当前蓝图版本与第 1 周；RLS 已限制本人可见，这里再校验一次 user_id。 */
export async function fetchCurrentPlan(userId: string): Promise<CurrentPlan | null> {
  const { data: versionRow, error: versionError } = await supabase
    .from('plan_versions')
    .select('id, user_id, version, undo_deadline')
    .eq('user_id', userId)
    .eq('is_current', true)
    .maybeSingle<PlanVersionRow>()

  if (versionError) {
    console.error('加载蓝图版本失败：', versionError.message)
    throw new Error(USER_ERROR_MESSAGES.loadPlan)
  }

  if (!versionRow || versionRow.user_id !== userId) return null

  const { data: weekRow, error: weekError } = await supabase
    .from('plan_weeks')
    .select('id, user_id, week_no, week_start, week_end, theme, focus, status, pending_reason')
    .eq('version_id', versionRow.id)
    .eq('week_no', 1)
    .maybeSingle<PlanWeekRow>()

  if (weekError) {
    console.error('加载第 1 周失败：', weekError.message)
    throw new Error(USER_ERROR_MESSAGES.loadPlan)
  }

  if (!weekRow || weekRow.user_id !== userId) return null

  const status: PlanWeekStatus = weekRow.status === 'pending' ? 'pending' : 'ready'
  const pendingReason: PlanWeekPendingReason | null =
    weekRow.pending_reason === 'weekend' || weekRow.pending_reason === 'quota'
      ? weekRow.pending_reason
      : null

  const tasks: PlanTask[] = []

  if (status === 'ready') {
    const { data: taskRows, error: taskError } = await supabase
      .from('plan_tasks')
      .select('id, user_id, plan_date, title, type, duration_minutes, set_id, set_title')
      .eq('week_id', weekRow.id)
      .order('plan_date')
      .order('sort_order')
      .returns<PlanTaskRow[]>()

    if (taskError) {
      console.error('加载第 1 周任务失败：', taskError.message)
      throw new Error(USER_ERROR_MESSAGES.loadPlan)
    }

    for (const row of taskRows ?? []) {
      if (row.user_id !== userId) continue
      if (!isPlanTaskType(row.type)) continue
      tasks.push({
        id: row.id,
        date: row.plan_date,
        title: row.title,
        type: row.type,
        durationMinutes: row.duration_minutes,
        setId: row.set_id,
        setTitle: row.set_title,
      })
    }
  }

  const focus = Array.isArray(weekRow.focus)
    ? weekRow.focus.filter((line): line is string => typeof line === 'string')
    : []

  return {
    version: {
      id: versionRow.id,
      version: versionRow.version,
      undoDeadline: versionRow.undo_deadline,
    },
    week: {
      weekNo: 1,
      weekStart: weekRow.week_start,
      weekEnd: weekRow.week_end,
      theme: weekRow.theme,
      focus,
      tasks,
      status,
      pendingReason,
    },
  }
}
