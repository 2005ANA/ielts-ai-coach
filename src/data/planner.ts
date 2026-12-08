import type { StudyGoal } from '../types'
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
