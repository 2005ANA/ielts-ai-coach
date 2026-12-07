import { supabase } from '../lib/supabase'
import {
  mapWritingPromptRow,
  mapWritingSubmissionRow,
  type QuestionSetRow,
  type StoredWritingSubmission,
  type WritingSubmissionRow,
} from '../lib/mappers'
import type { WritingSubmission, WritingTaskPrompt } from '../types'
import { writingPromptById } from './seeds/writing'

export { writingPrompts, writingPromptById, sampleEssays } from './seeds/writing'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const WRITING_SUBMISSION_COLUMNS =
  'id, user_id, prompt_id, task, content, word_count, report, status, created_at'

const toWritingSubmission = (stored: StoredWritingSubmission): WritingSubmission => ({
  id: stored.id,
  promptId: stored.promptId,
  task: stored.task,
  promptTitle: writingPromptById[stored.promptId]?.title ?? stored.promptId,
  essay: stored.content,
  wordCount: stored.wordCount,
  report: stored.report,
  submittedAt: stored.createdAt,
})

export async function fetchWritingPrompts(): Promise<WritingTaskPrompt[]> {
  const { data, error } = await supabase
    .from('question_sets')
    .select('*, questions(*)')
    .eq('subject', 'writing')
    .order('created_at', { ascending: true })
    .order('index', { referencedTable: 'questions', ascending: true })
    .returns<QuestionSetRow[]>()

  if (error) {
    console.error('加载写作题库失败：', error.message)
    throw new Error('加载写作题库失败，请稍后重试')
  }

  return (data ?? []).map(mapWritingPromptRow)
}

export async function fetchWritingSubmissionById(
  submissionId: string,
  userId: string,
): Promise<WritingSubmission | null> {
  // 非 UUID 的旧链接（阶段一本地记录 id）直接按“不存在”处理，避免无效查询报错
  if (!UUID_PATTERN.test(submissionId)) return null

  const { data, error } = await supabase
    .from('writing_submissions')
    .select(WRITING_SUBMISSION_COLUMNS)
    .eq('id', submissionId)
    .maybeSingle<WritingSubmissionRow>()

  if (error) {
    console.error('读取写作记录失败：', error.message)
    throw new Error('读取写作记录失败，请稍后重试')
  }

  if (!data) return null

  // RLS 已限制本人可读，这里再判一次，避免未来策略调整后越权展示
  if (data.user_id !== userId) return null

  const stored = mapWritingSubmissionRow(data)
  return stored ? toWritingSubmission(stored) : null
}

export async function countWritingSubmissions(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from('writing_submissions')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('status', 'done')

  if (error) {
    console.error('统计写作批改次数失败：', error.message)
    throw new Error('统计写作批改次数失败，请稍后重试')
  }

  return count ?? 0
}

export async function fetchRecentWritingSubmissions(
  userId: string,
  limit = 5,
): Promise<WritingSubmission[]> {
  const { data, error } = await supabase
    .from('writing_submissions')
    .select(WRITING_SUBMISSION_COLUMNS)
    .eq('user_id', userId)
    .eq('status', 'done')
    .order('created_at', { ascending: false })
    .limit(limit)
    .returns<WritingSubmissionRow[]>()

  if (error) {
    console.error('加载写作记录失败：', error.message)
    throw new Error('加载写作记录失败，请稍后重试')
  }

  return (data ?? [])
    .map(mapWritingSubmissionRow)
    .filter((item): item is StoredWritingSubmission => item !== null)
    .map(toWritingSubmission)
}
