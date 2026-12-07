import { supabase } from '../lib/supabase'
import {
  mapSpeakingSubmissionRow,
  mapSpeakingTopicRow,
  type QuestionSetRow,
  type SpeakingSubmissionRow,
  type StoredSpeakingSubmission,
} from '../lib/mappers'
import type { SpeakingAttempt, SpeakingTopic } from '../types'
import { speakingTopicById } from './seeds/speaking'

export { speakingTopics, speakingTopicById } from './seeds/speaking'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const SPEAKING_SUBMISSION_COLUMNS =
  'id, user_id, topic_id, transcript, report, duration_sec, status, created_at'

const toSpeakingAttempt = (stored: StoredSpeakingSubmission): SpeakingAttempt => {
  const topic = speakingTopicById[stored.topicId]
  const report = stored.report

  return {
    id: stored.id,
    topicId: stored.topicId,
    topicTitle: topic?.title ?? stored.topicId,
    part: topic?.part ?? 1,
    durationSec: stored.durationSec,
    feedback: report.transcript.trim() ? report : { ...report, transcript: stored.transcript },
    createdAt: stored.createdAt,
  }
}

export async function fetchSpeakingTopics(): Promise<SpeakingTopic[]> {
  const { data, error } = await supabase
    .from('question_sets')
    .select('*, questions(*)')
    .eq('subject', 'speaking')
    .order('created_at', { ascending: true })
    .order('index', { referencedTable: 'questions', ascending: true })
    .returns<QuestionSetRow[]>()

  if (error) {
    console.error('加载口语题库失败：', error.message)
    throw new Error('加载口语题库失败，请稍后重试')
  }

  return (data ?? []).map(mapSpeakingTopicRow)
}

export async function fetchSpeakingSubmissionById(
  submissionId: string,
  userId: string,
): Promise<SpeakingAttempt | null> {
  // 非 UUID 的旧链接（阶段一本地记录 id）直接按“不存在”处理，避免无效查询报错
  if (!UUID_PATTERN.test(submissionId)) return null

  const { data, error } = await supabase
    .from('speaking_submissions')
    .select(SPEAKING_SUBMISSION_COLUMNS)
    .eq('id', submissionId)
    .maybeSingle<SpeakingSubmissionRow>()

  if (error) {
    console.error('读取口语记录失败：', error.message)
    throw new Error('读取口语记录失败，请稍后重试')
  }

  if (!data) return null

  // RLS 已限制本人可读，这里再判一次，避免未来策略调整后越权展示
  if (data.user_id !== userId) return null

  const stored = mapSpeakingSubmissionRow(data)
  return stored ? toSpeakingAttempt(stored) : null
}

export async function countSpeakingSubmissions(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from('speaking_submissions')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('status', 'done')

  if (error) {
    console.error('统计口语练习次数失败：', error.message)
    throw new Error('统计口语练习次数失败，请稍后重试')
  }

  return count ?? 0
}

export async function fetchRecentSpeakingSubmissions(
  userId: string,
  limit = 4,
): Promise<SpeakingAttempt[]> {
  const { data, error } = await supabase
    .from('speaking_submissions')
    .select(SPEAKING_SUBMISSION_COLUMNS)
    .eq('user_id', userId)
    .eq('status', 'done')
    .order('created_at', { ascending: false })
    .limit(limit)
    .returns<SpeakingSubmissionRow[]>()

  if (error) {
    console.error('加载口语记录失败：', error.message)
    throw new Error('加载口语记录失败，请稍后重试')
  }

  return (data ?? [])
    .map(mapSpeakingSubmissionRow)
    .filter((item): item is StoredSpeakingSubmission => item !== null)
    .map(toSpeakingAttempt)
}
