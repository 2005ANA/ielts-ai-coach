import type { AttemptRecord } from '../types'
import { mapAttemptRow, mapAttemptToRow, type AttemptRow, type StoredAttempt } from '../lib/mappers'
import { supabase } from '../lib/supabase'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function createAttempt(record: AttemptRecord, userId: string): Promise<string> {
  const { data, error } = await supabase
    .from('attempts')
    .insert(mapAttemptToRow(record, userId))
    .select('id')
    .returns<{ id: string }[]>()

  if (error) {
    console.error('保存做题记录失败：', error.message)
    throw new Error('保存做题记录失败，请稍后重试')
  }

  const created = data?.[0]
  if (!created) {
    throw new Error('保存做题记录失败：数据库未返回记录 id')
  }

  return created.id
}

export async function fetchAttemptById(
  attemptId: string,
  userId: string,
): Promise<StoredAttempt | null> {
  // 非 UUID 的旧链接（阶段一本地记录 id）直接按“不存在”处理，避免无效查询报错
  if (!UUID_PATTERN.test(attemptId)) return null

  const { data, error } = await supabase
    .from('attempts')
    .select('id, user_id, subject, set_id, score, total, accuracy, duration_sec, answers, finished_at')
    .eq('id', attemptId)
    .maybeSingle<AttemptRow>()

  if (error) {
    console.error('读取做题记录失败：', error.message)
    throw new Error('读取做题记录失败，请稍后重试')
  }

  if (!data) return null

  // RLS 已限制本人可读，这里再判一次，避免未来策略调整后越权展示
  if (data.user_id !== userId) return null

  return mapAttemptRow(data)
}
