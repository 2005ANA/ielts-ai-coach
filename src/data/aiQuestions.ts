import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from '@supabase/supabase-js'
import type { AttemptRecord, QuestionSet, QuestionSetSource } from '../types'
import { AI_ERROR_MESSAGES, type AiErrorCode } from '../lib/api'
import { toQuestionSetSource } from '../lib/mappers'
import { isCorrect, rankWeakQuestionTypes, type WeakQuestionType } from '../lib/score'
import { supabase } from '../lib/supabase'
import { fetchQuestionTagsBySetIds, fetchRecentAttempts } from './attempts'
import { fetchReadingSets } from './reading'

type ServerErrorCode = Exclude<AiErrorCode, 'network_error'>

interface GenerateFailure {
  ok: false
  error: AiErrorCode
  message: string
  reason?: string
  remainingToday?: number
}

export type GenerateAiQuestionsResult =
  | {
      ok: true
      setId: string
      title: string
      questionCount: number
      remainingToday?: number
    }
  | GenerateFailure

interface ParsedServerError {
  error: ServerErrorCode
  message: string
  reason?: string
  remainingToday?: number
}

const SERVER_ERROR_CODES: readonly ServerErrorCode[] = [
  'unauthorized',
  'limit_exceeded',
  'budget_exceeded',
  'upstream_error',
  'invalid_input',
]

const QUESTION_GEN_MESSAGES: Record<AiErrorCode, string> = {
  unauthorized: '请先登录后再生成同类题',
  limit_exceeded: AI_ERROR_MESSAGES.limit_exceeded,
  budget_exceeded: AI_ERROR_MESSAGES.budget_exceeded,
  upstream_error: 'AI 出题失败，请稍后重试',
  invalid_input: '请求内容有误，请稍后重试',
  network_error: AI_ERROR_MESSAGES.network_error,
}

const QUESTION_GEN_TIMEOUT_MESSAGE = 'AI 出题超时，请稍后重试'
const QUESTION_GEN_REQUEST_TIMEOUT_MS = 35_000

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isServerErrorCode = (value: unknown): value is ServerErrorCode =>
  typeof value === 'string' && SERVER_ERROR_CODES.some((code) => code === value)

const isAbortError = (value: unknown): boolean =>
  value instanceof Error && (value.name === 'AbortError' || value.name === 'TimeoutError')

const failure = (
  error: AiErrorCode,
  message: string = QUESTION_GEN_MESSAGES[error],
  extra?: { reason?: string; remainingToday?: number },
): GenerateAiQuestionsResult => {
  const result: GenerateFailure = { ok: false, error, message }
  if (extra?.reason) result.reason = extra.reason
  if (extra?.remainingToday !== undefined) result.remainingToday = extra.remainingToday
  return result
}

const parseServerError = (value: unknown): ParsedServerError | null => {
  if (!isRecord(value) || value.ok !== false || !isServerErrorCode(value.error)) return null
  return {
    error: value.error,
    message: typeof value.message === 'string' ? value.message.trim() : '',
    reason: typeof value.reason === 'string' ? value.reason : undefined,
    remainingToday: isFiniteNumber(value.remainingToday) ? value.remainingToday : undefined,
  }
}

const fromServerError = (serverError: ParsedServerError): GenerateAiQuestionsResult => {
  if (serverError.message) {
    console.warn(`出题服务返回 ${serverError.error}：${serverError.message}`)
  }
  return failure(
    serverError.error,
    serverError.message || QUESTION_GEN_MESSAGES[serverError.error],
    { reason: serverError.reason, remainingToday: serverError.remainingToday },
  )
}

const parseGenerateSuccess = (value: unknown): GenerateAiQuestionsResult => {
  if (!isRecord(value) || value.ok !== true) {
    const serverError = parseServerError(value)
    if (serverError) return fromServerError(serverError)
    return failure('upstream_error', '服务返回了无法识别的结果，请稍后重试')
  }

  if (typeof value.setId !== 'string' || !value.setId.trim()) {
    return failure('upstream_error', '服务返回了无法识别的题集，请稍后重试')
  }

  const title =
    typeof value.title === 'string' && value.title.trim() ? value.title.trim() : 'AI 同类练习'
  const questionCount =
    isFiniteNumber(value.questionCount) && value.questionCount > 0
      ? Math.floor(value.questionCount)
      : 5

  const result: Extract<GenerateAiQuestionsResult, { ok: true }> = {
    ok: true,
    setId: value.setId,
    title,
    questionCount,
  }
  if (isFiniteNumber(value.remainingToday)) result.remainingToday = value.remainingToday
  return result
}

const mapHttpError = async (error: FunctionsHttpError): Promise<GenerateAiQuestionsResult> => {
  const response = error.context as Response | null
  let payload: unknown = null

  if (response) {
    try {
      payload = await response.clone().json()
    } catch {
      payload = null
    }
  }

  const serverError = parseServerError(payload)
  if (serverError) return fromServerError(serverError)

  const status = response?.status ?? 0
  if (status === 401) return failure('unauthorized')
  if (status === 504) return failure('upstream_error', QUESTION_GEN_TIMEOUT_MESSAGE)
  return failure('upstream_error')
}

const mapInvokeError = async (error: unknown): Promise<GenerateAiQuestionsResult> => {
  if (error instanceof FunctionsHttpError) return mapHttpError(error)
  if (error instanceof FunctionsFetchError) {
    if (isAbortError(error.context) || isAbortError(error)) {
      return failure('network_error', QUESTION_GEN_TIMEOUT_MESSAGE)
    }
    return failure('network_error')
  }
  if (error instanceof FunctionsRelayError) return failure('network_error')
  console.error('调用 AI 出题服务失败：', error)
  return failure('upstream_error')
}

/** 调用 ai-questions 生成一套同类阅读题；失败不扣额度。 */
export async function generateAiQuestions(tag: string): Promise<GenerateAiQuestionsResult> {
  const cleanTag = tag.trim()
  if (!cleanTag) return failure('invalid_input', '请选择有效的薄弱题型')

  try {
    const { data, error } = await supabase.functions.invoke<unknown>('ai-questions', {
      body: { tag: cleanTag },
      timeout: QUESTION_GEN_REQUEST_TIMEOUT_MS,
    })

    if (error) return await mapInvokeError(error)
    return parseGenerateSuccess(data)
  } catch (cause) {
    console.error('调用 AI 出题失败：', cause)
    if (isAbortError(cause)) return failure('network_error', QUESTION_GEN_TIMEOUT_MESSAGE)
    return failure('network_error')
  }
}

/** 按最近阅读做题记录聚合薄弱题型，只保留有错题的题型。 */
export async function fetchWeakReadingTypes(userId: string): Promise<WeakQuestionType[]> {
  const attempts = await fetchRecentAttempts(userId, 100)
  const readingAttempts = attempts.filter((attempt) => attempt.subject === 'reading')
  if (readingAttempts.length === 0) return []

  const setIds = [...new Set(readingAttempts.map((attempt) => attempt.setId).filter(Boolean))]
  if (setIds.length === 0) return []

  const tagById = await fetchQuestionTagsBySetIds(setIds)
  return rankWeakQuestionTypes(readingAttempts, tagById).filter(
    (item) => item.total > 0 && item.correct < item.total,
  )
}

/** 读取已生成的 AI 同类练习题集（最新的在前）。 */
export async function fetchAiPracticeSets(): Promise<QuestionSet[]> {
  const sets = await fetchReadingSets()
  return sets.filter((set) => set.source === 'ai_practice').reverse()
}

const SOURCE_CHUNK = 50

/** 批量读取题集来源，用于区分 AI 同类题与历史非 AI 题集。 */
export async function fetchQuestionSetSources(
  setIds: readonly string[],
): Promise<Record<string, QuestionSetSource | null>> {
  const uniqueSetIds = [...new Set(setIds.filter(Boolean))]
  const sources: Record<string, QuestionSetSource | null> = {}

  for (let start = 0; start < uniqueSetIds.length; start += SOURCE_CHUNK) {
    const chunk = uniqueSetIds.slice(start, start + SOURCE_CHUNK)
    const { data, error } = await supabase
      .from('question_sets')
      .select('id, source')
      .in('id', chunk)
      .returns<{ id: string; source: string | null }[]>()

    if (error) {
      console.error('加载题集来源失败：', error.message)
      throw new Error('加载题集来源失败，请稍后重试')
    }

    ;(data ?? []).forEach((row) => {
      sources[row.id] = toQuestionSetSource(row.source)
    })
  }

  return sources
}

export interface AccuracyBucket {
  correct: number
  total: number
  accuracy: number
}

export interface TagAccuracyComparison {
  tag: string
  current: AccuracyBucket
  history: AccuracyBucket
  aiPractice: AccuracyBucket
}

export interface AiPracticeComparisonParams {
  userId: string
  currentAttemptId: string
  currentSet: QuestionSet
  currentAttempt: AttemptRecord
}

const createBucket = (): AccuracyBucket => ({ correct: 0, total: 0, accuracy: 0 })

const bumpBucket = (bucket: AccuracyBucket, correct: boolean) => {
  bucket.total += 1
  if (correct) bucket.correct += 1
  bucket.accuracy = bucket.total > 0 ? bucket.correct / bucket.total : 0
}

/** 按题型对比本次、历史非 AI 题集与 AI 同类题累计正确率。 */
export async function fetchAiPracticeComparison({
  userId,
  currentAttemptId,
  currentSet,
  currentAttempt,
}: AiPracticeComparisonParams): Promise<TagAccuracyComparison[]> {
  const targetTags: string[] = []
  const seenTags = new Set<string>()
  currentSet.questions.forEach((question) => {
    const tag = question.tag?.trim()
    if (!tag || seenTags.has(tag)) return
    seenTags.add(tag)
    targetTags.push(tag)
  })
  if (targetTags.length === 0) return []

  const buckets = new Map<
    string,
    { current: AccuracyBucket; history: AccuracyBucket; aiPractice: AccuracyBucket }
  >()
  targetTags.forEach((tag) => {
    buckets.set(tag, { current: createBucket(), history: createBucket(), aiPractice: createBucket() })
  })

  currentSet.questions.forEach((question) => {
    const tag = question.tag?.trim()
    if (!tag) return
    const entry = buckets.get(tag)
    if (!entry) return
    const correct = isCorrect(question, currentAttempt.answers[question.id])
    bumpBucket(entry.current, correct)
    if (currentSet.source === 'ai_practice') bumpBucket(entry.aiPractice, correct)
  })

  const attempts = await fetchRecentAttempts(userId, 100)
  const previousReadingAttempts = attempts.filter(
    (attempt) => attempt.subject === 'reading' && attempt.id !== currentAttemptId && attempt.setId,
  )
  const setIds = [...new Set(previousReadingAttempts.map((attempt) => attempt.setId))]
  const [tagById, sourceBySetId] = await Promise.all([
    fetchQuestionTagsBySetIds(setIds),
    fetchQuestionSetSources(setIds),
  ])

  previousReadingAttempts.forEach((attempt) => {
    const isAiPractice = sourceBySetId[attempt.setId] === 'ai_practice'
    attempt.answers.forEach((answer) => {
      const tag = tagById[answer.questionId]
      if (!tag) return
      const entry = buckets.get(tag)
      if (!entry) return
      if (isAiPractice) bumpBucket(entry.aiPractice, answer.correct)
      else bumpBucket(entry.history, answer.correct)
    })
  })

  return targetTags.map((tag) => {
    const entry = buckets.get(tag) ?? {
      current: createBucket(),
      history: createBucket(),
      aiPractice: createBucket(),
    }
    return {
      tag,
      current: entry.current,
      history: entry.history,
      aiPractice: entry.aiPractice,
    }
  })
}

const QUESTION_REPORTS_KEY = 'ielts-question-reports'
const MAX_QUESTION_REPORTS = 100

export interface QuestionReportInput {
  setId: string
  setTitle?: string
  questionId: string
  questionIndex?: number
  stem?: string
}

/** 在前端本地记录题目问题反馈，保留最近 100 条。 */
export function reportQuestionIssue(input: QuestionReportInput): boolean {
  try {
    const raw = window.localStorage.getItem(QUESTION_REPORTS_KEY)
    let existing: unknown = []
    if (raw) {
      try {
        existing = JSON.parse(raw)
      } catch {
        existing = []
      }
    }
    const list = Array.isArray(existing) ? existing : []
    const report = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      setId: input.setId,
      setTitle: input.setTitle ?? '',
      questionId: input.questionId,
      questionIndex: input.questionIndex ?? null,
      stem: input.stem ?? '',
    }
    const next = [...list, report].slice(-MAX_QUESTION_REPORTS)
    window.localStorage.setItem(QUESTION_REPORTS_KEY, JSON.stringify(next))
    return true
  } catch (error) {
    console.warn('记录题目问题失败：', error)
    return false
  }
}
