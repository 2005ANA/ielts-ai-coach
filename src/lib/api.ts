import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from '@supabase/supabase-js'
import type { BandReport, SpeakingFeedback } from '../types'
import { isBandReport } from './bandReport'
import { isSpeakingFeedback } from './speakingFeedback'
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

export interface AiFailure {
  ok: false
  error: AiErrorCode
  message: string
  remainingToday?: number
}

export type CorrectWritingResult =
  | {
      ok: true
      submissionId: string
      report: BandReport
      remainingToday: number
    }
  | AiFailure

export interface CorrectSpeakingParams {
  topicId: string
  transcript: string
  durationSec?: number
}

export type CorrectSpeakingResult =
  | {
      ok: true
      submissionId: string
      report: SpeakingFeedback
      remainingToday: number
    }
  | AiFailure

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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isServerErrorCode = (value: unknown): value is ServerErrorCode =>
  SERVER_ERROR_CODES.some((code) => code === value)

const toFailure = (
  error: AiErrorCode,
  serverMessage: string,
  remainingToday?: number,
): AiFailure => {
  const result: AiFailure = {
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

const mapHttpError = async (error: FunctionsHttpError): Promise<AiFailure> => {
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

const mapInvokeError = async (error: unknown): Promise<AiFailure> => {
  if (error instanceof FunctionsHttpError) return mapHttpError(error)
  if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) {
    return toFailure('network_error', '')
  }
  console.error('调用 AI 批改失败：', error)
  return toFailure('upstream_error', '')
}

const parseSpeakingSuccess = (value: unknown): CorrectSpeakingResult => {
  if (!isRecord(value) || value.ok !== true) {
    const serverError = parseServerError(value)
    if (serverError) {
      return toFailure(serverError.error, serverError.message, serverError.remainingToday)
    }
    return toFailure('upstream_error', '')
  }

  if (typeof value.submissionId !== 'string' || !isSpeakingFeedback(value.report)) {
    return toFailure('upstream_error', '服务返回了无法识别的口语反馈，请稍后重试')
  }

  return {
    ok: true,
    submissionId: value.submissionId,
    report: value.report,
    remainingToday: isFiniteNumber(value.remainingToday) ? value.remainingToday : 0,
  }
}

/** 提交一段口语转写给 ai-correct，返回反馈或已本地化的错误信息。 */
export const correctSpeaking = async (
  params: CorrectSpeakingParams,
): Promise<CorrectSpeakingResult> => {
  try {
    const { data, error } = await supabase.functions.invoke<unknown>('ai-correct', {
      body: { kind: 'speaking', ...params },
    })

    if (error) return await mapInvokeError(error)
    return parseSpeakingSuccess(data)
  } catch (cause) {
    console.error('调用口语批改失败：', cause)
    return toFailure('network_error', '')
  }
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
