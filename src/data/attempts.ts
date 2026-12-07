import type { AttemptRecord } from '../types'
import { mapAttemptRow, mapAttemptToRow, type AttemptRow, type StoredAttempt } from '../lib/mappers'
import { bandFromAccuracy } from '../lib/score'
import { supabase } from '../lib/supabase'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const ATTEMPT_HISTORY_COLUMNS =
  'id, user_id, subject, set_id, score, total, accuracy, duration_sec, answers, finished_at, question_sets(title)'

interface AttemptSetEmbed {
  title: string
}

interface AttemptHistoryRow extends AttemptRow {
  question_sets: AttemptSetEmbed | AttemptSetEmbed[] | null
}

export interface AttemptHistoryItem extends StoredAttempt {
  title: string
  band: number
}

const resolveSetTitle = (value: AttemptSetEmbed | AttemptSetEmbed[] | null): string => {
  if (Array.isArray(value)) return value[0]?.title ?? '练习记录'
  return value?.title ?? '练习记录'
}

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

export async function fetchRecentAttempts(
  userId: string,
  limit = 100,
): Promise<AttemptHistoryItem[]> {
  const { data, error } = await supabase
    .from('attempts')
    .select(ATTEMPT_HISTORY_COLUMNS)
    .eq('user_id', userId)
    .order('finished_at', { ascending: false })
    .limit(limit)
    .returns<AttemptHistoryRow[]>()

  if (error) {
    console.error('加载练习记录失败：', error.message)
    throw new Error('加载练习记录失败，请稍后重试')
  }

  return (data ?? []).map((row) => {
    const attempt = mapAttemptRow(row)
    return {
      ...attempt,
      title: resolveSetTitle(row.question_sets),
      band: bandFromAccuracy(attempt.accuracy),
    }
  })
}

export async function countUserAttempts(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from('attempts')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)

  if (error) {
    console.error('统计练习次数失败：', error.message)
    throw new Error('统计练习次数失败，请稍后重试')
  }

  return count ?? 0
}

const QUESTION_TAG_CHUNK = 20

/** 按套题读取题目标签，供个人中心聚合薄弱题型。 */
export async function fetchQuestionTagsBySetIds(
  setIds: readonly string[],
): Promise<Record<string, string>> {
  const uniqueSetIds = [...new Set(setIds)]
  const tagById: Record<string, string> = {}

  for (let start = 0; start < uniqueSetIds.length; start += QUESTION_TAG_CHUNK) {
    const chunk = uniqueSetIds.slice(start, start + QUESTION_TAG_CHUNK)
    const { data, error } = await supabase
      .from('questions')
      .select('id, tag')
      .in('set_id', chunk)
      .returns<{ id: string; tag: string | null }[]>()

    if (error) {
      console.error('加载题目标签失败：', error.message)
      throw new Error('加载薄弱题型失败，请稍后重试')
    }

    const rows = data ?? []
    rows.forEach((row) => {
      if (row.tag) tagById[row.id] = row.tag
    })
  }

  return tagById
}
