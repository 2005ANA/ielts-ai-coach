import type { StudyGoal } from '../types'
import { AI_DAILY_LIMIT } from '../lib/api'
import { mapStudyGoalRow, type StudyGoalRow } from '../lib/mappers'
import { supabase } from '../lib/supabase'

const GOAL_COLUMNS = 'user_id, exam_date, target_band, daily_minutes, weak_subjects, updated_at'

export async function fetchStudyGoal(userId: string): Promise<StudyGoal | null> {
  const { data, error } = await supabase
    .from('study_goals')
    .select(GOAL_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle<StudyGoalRow>()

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
  const { data, error } = await supabase
    .from('study_goals')
    .upsert(
      {
        user_id: goal.userId,
        exam_date: goal.examDate,
        target_band: goal.targetBand,
        daily_minutes: goal.dailyMinutes,
        weak_subjects: goal.weakSubjects,
      },
      { onConflict: 'user_id' },
    )
    .select(GOAL_COLUMNS)
    .single<StudyGoalRow>()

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
