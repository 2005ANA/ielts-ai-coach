import type { StudyGoal, SubjectId } from '../types'
import { subjects } from './subjects'
import { supabase } from '../lib/supabase'

const GOAL_COLUMNS = 'user_id, exam_date, target_band, daily_minutes, weak_subjects, updated_at'

interface StudyGoalRow {
  user_id: string
  exam_date: string
  target_band: number | string
  daily_minutes: number
  weak_subjects: string[] | null
  updated_at: string
}

const SUBJECT_IDS: readonly SubjectId[] = subjects.map((subject) => subject.id)

const toWeakSubjects = (value: string[] | null): SubjectId[] =>
  (value ?? []).filter((item): item is SubjectId =>
    SUBJECT_IDS.some((subject) => subject === item),
  )

const mapGoalRow = (row: StudyGoalRow): StudyGoal => ({
  userId: row.user_id,
  examDate: row.exam_date,
  targetBand: Number(row.target_band),
  dailyMinutes: row.daily_minutes,
  weakSubjects: toWeakSubjects(row.weak_subjects),
  updatedAt: row.updated_at,
})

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

  return mapGoalRow(data)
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

  return mapGoalRow(data)
}
