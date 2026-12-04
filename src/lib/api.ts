import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from '@supabase/supabase-js'
import type { BandCriterion, BandReport } from '../types'
import { supabase } from './supabase'

export type AiErrorCode =
  | 'unauthorized'
  | 'limit_exceeded'
  | 'budget_exceeded'
  | 'upstream_error'
  | 'invalid_input'
  | 'network_error'

export const AI_ERROR_MESSAGES: Record<AiErrorCode, string> = {
  unauthorized: '请先登录后再使用 AI 批改',
  limit_exceeded: '今日批改次数已用完，明天再来吧',
  budget_exceeded: '本月 AI 批改预算已用完，请下月再试',
  upstream_error: 'AI 批改服务暂时不可用，请稍后重试',
  invalid_input: '提交内容有误，请检查后重试',
  network_error: '网络异常，请检查网络后重试',
}

export interface CorrectWritingParams {
  task: 'task1' | 'task2'
  promptId: string
  content: string
}

export type CorrectWritingResult =
  | {
      ok: true
      submissionId: string
      report: BandReport
      remainingToday: number
    }
  | {
      ok: false
      error: AiErrorCode
      message: string
      remainingToday?: number
    }

type ServerErrorCode = Exclude<AiErrorCode, 'network_error'>

interface ServerError {
  error: ServerErrorCode
  message: string
  remainingToday?: number
}

const SERVER_ERROR_CODES: readonly ServerErrorCode[] = [
  'unauthorized',
  'limit_exceeded',
  'budget_exceeded',
  'upstream_error',
  'invalid_input',
]

const CRITERION_KEYS: readonly BandCriterion['key'][] = [
  'task',
  'coherence',
  'lexical',
  'grammar',
]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isBand = (value: unknown): value is number =>
  isFiniteNumber(value) && value >= 0 && value <= 9

const isServerErrorCode = (value: unknown): value is ServerErrorCode =>
  SERVER_ERROR_CODES.some((code) => code === value)

const isCriterionKey = (value: unknown): value is BandCriterion['key'] =>
  CRITERION_KEYS.some((key) => key === value)

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

const isCriterion = (value: unknown): value is BandCriterion => {
  if (!isRecord(value)) return false
  return (
    isCriterionKey(value.key) &&
    typeof value.label === 'string' &&
    isBand(value.band) &&
    typeof value.comment === 'string'
  )
}

const isImprovement = (value: unknown): value is { quote: string; suggestion: string } => {
  if (!isRecord(value)) return false
  return typeof value.quote === 'string' && typeof value.suggestion === 'string'
}

const isUpgradedSentence = (
  value: unknown,
): value is { before: string; after: string; reason: string } => {
  if (!isRecord(value)) return false
  return (
    typeof value.before === 'string' &&
    typeof value.after === 'string' &&
    typeof value.reason === 'string'
  )
}

const isBandReport = (value: unknown): value is BandReport => {
  if (!isRecord(value)) return false
  return (
    isBand(value.overall) &&
    typeof value.summary === 'string' &&
    Array.isArray(value.criteria) &&
    value.criteria.length === CRITERION_KEYS.length &&
    value.criteria.every(isCriterion) &&
    isStringArray(value.strengths) &&
    Array.isArray(value.improvements) &&
    value.improvements.every(isImprovement) &&
    Array.isArray(value.upgradedSentences) &&
    value.upgradedSentences.every(isUpgradedSentence)
  )
}

const toFailure = (
  error: AiErrorCode,
  serverMessage: string,
  remainingToday?: number,
): CorrectWritingResult => {
  const result: CorrectWritingResult = {
    ok: false,
    error,
    message: serverMessage.trim() || AI_ERROR_MESSAGES[error],
  }
  if (remainingToday !== undefined) result.remainingToday = remainingToday
  return result
}

const parseServerError = (value: unknown): ServerError | null => {
  if (!isRecord(value) || value.ok !== false || !isServerErrorCode(value.error)) return null
  return {
    error: value.error,
    message: typeof value.message === 'string' ? value.message : '',
    remainingToday: isFiniteNumber(value.remainingToday) ? value.remainingToday : undefined,
  }
}

const parseSuccess = (value: unknown): CorrectWritingResult => {
  if (!isRecord(value) || value.ok !== true) {
    const serverError = parseServerError(value)
    if (serverError) {
      return toFailure(serverError.error, serverError.message, serverError.remainingToday)
    }
    return toFailure('upstream_error', '')
  }

  if (typeof value.submissionId !== 'string' || !isBandReport(value.report)) {
    return toFailure('upstream_error', '服务返回了无法识别的报告，请稍后重试')
  }

  return {
    ok: true,
    submissionId: value.submissionId,
    report: value.report,
    remainingToday: isFiniteNumber(value.remainingToday) ? value.remainingToday : 0,
  }
}

const mapHttpError = async (error: FunctionsHttpError): Promise<CorrectWritingResult> => {
  const response = error.context as Response | null
  let serverError: ServerError | null = null

  if (response) {
    try {
      const payload: unknown = await response.clone().json()
      serverError = parseServerError(payload)
    } catch {
      serverError = null
    }
  }

  if (serverError) {
    return toFailure(serverError.error, serverError.message, serverError.remainingToday)
  }
  if (response?.status === 401) {
    return toFailure('unauthorized', '')
  }
  return toFailure('upstream_error', '')
}

const mapInvokeError = async (error: unknown): Promise<CorrectWritingResult> => {
  if (error instanceof FunctionsHttpError) return mapHttpError(error)
  if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) {
    return toFailure('network_error', '')
  }
  console.error('调用 AI 批改失败：', error)
  return toFailure('upstream_error', '')
}

/** 提交一篇写作作文给 ai-correct，返回报告或已本地化的错误信息。 */
export const correctWriting = async (
  params: CorrectWritingParams,
): Promise<CorrectWritingResult> => {
  try {
    const { data, error } = await supabase.functions.invoke<unknown>('ai-correct', {
      body: { kind: 'writing', ...params },
    })

    if (error) return await mapInvokeError(error)
    return parseSuccess(data)
  } catch (cause) {
    console.error('调用写作批改失败：', cause)
    return toFailure('network_error', '')
  }
}
