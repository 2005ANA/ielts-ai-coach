import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from '@supabase/supabase-js'
import type { BandReport, CurrentPlan, PlanBlueprint, SpeakingFeedback } from '../types'
import { isBandReport } from './bandReport'
import { isPlanBlueprint } from './planBlueprint'
import { isCurrentPlan } from './planWeek'
import { isSpeakingFeedback } from './speakingFeedback'
import { supabase } from './supabase'

export type AiErrorCode =
  | 'unauthorized'
  | 'limit_exceeded'
  | 'budget_exceeded'
  | 'upstream_error'
  | 'invalid_input'
  | 'network_error'

// 必须与 Edge Function 的 DAILY_LIMIT 保持一致；三处 AI 功能共用这一个池子。
export const AI_DAILY_LIMIT = 5
export const AI_DAILY_LIMIT_MESSAGE = `今日 ${AI_DAILY_LIMIT} 次 AI 已用完（计划与批改共用），明天 00:00 重置`
export const AI_BUDGET_MESSAGE = '本月全站 AI 预算已用完，请联系管理员'

export const AI_ERROR_MESSAGES: Record<AiErrorCode, string> = {
  unauthorized: '请先登录后再使用 AI 批改',
  limit_exceeded: AI_DAILY_LIMIT_MESSAGE,
  budget_exceeded: AI_BUDGET_MESSAGE,
  upstream_error: 'AI 批改服务暂时不可用，请稍后重试',
  invalid_input: '提交内容有误，请检查后重试',
  network_error: '网络异常或请求超时，请检查网络后重试',
}

/** 页面级错误的统一兜底文案，组件只引用这里的键，不自行拼文案。 */
export const USER_ERROR_MESSAGES = {
  unknown: '操作失败，请稍后重试',
  auth: '登录或注册失败，请稍后重试',
  loadBank: '题库加载失败，请稍后重试',
  loadSet: '加载练习内容失败，请稍后重试',
  loadResult: '加载练习结果失败，请稍后重试',
  loadStats: '加载学习统计失败，请稍后重试',
  loadWriting: '加载写作记录失败，请稍后重试',
  loadSpeaking: '加载口语记录失败，请稍后重试',
  recentWriting: '加载最近批改记录失败，请稍后重试',
  recentSpeaking: '加载最近口语记录失败，请稍后重试',
  saveAttempt: '保存做题记录失败，请稍后重试',
  loadGoal: '加载备考目标失败，请稍后重试',
  saveGoal: '保存备考目标失败，请稍后重试',
  loadPlan: '加载备考计划失败，请稍后重试',
  recentAttempt: '加载练习记录失败，请稍后重试',
  loadQuota: '加载今日 AI 额度失败，请稍后重试',
  loadMaterials: '加载资料库失败，请稍后重试',
  loadVocabEntries: '加载词条失败，请稍后重试',
  adminLoad: '加载题库列表失败，请稍后重试',
  adminOverview: '加载用户与用量失败，请稍后重试',
  adminImport: '导入失败，请稍后重试',
  adminDelete: '删除题集失败，请稍后重试',
  parseCsv: 'CSV 解析失败，请检查文件格式后重试',
} as const

export type UserErrorKey = keyof typeof USER_ERROR_MESSAGES

const AI_REQUEST_TIMEOUT_MS = 30_000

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
  /** 服务端结构化原因（如 plan_expired / weekend_confirm），用于控制流判断。 */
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isServerErrorCode = (value: unknown): value is ServerErrorCode =>
  SERVER_ERROR_CODES.some((code) => code === value)

const CJK_PATTERN = /[\u4e00-\u9fa5]/

/** 数据层已经中文化的错误直接透传，其余（网络、未知异常）统一使用集中文案。 */
export function toUserMessage(error: unknown, fallback: UserErrorKey = 'unknown'): string {
  if (error instanceof Error) {
    const message = error.message.trim()
    if (message && CJK_PATTERN.test(message)) return message
  }
  return USER_ERROR_MESSAGES[fallback]
}

/** 把 Supabase Auth 的错误码映射为中文提示，原始英文只写入控制台。 */
export function toAuthErrorMessage(error: unknown): string {
  const source = isRecord(error) ? error : null
  const code = typeof source?.code === 'string' ? source.code : ''
  const message = typeof source?.message === 'string' ? source.message : ''
  const text = `${code} ${message}`.toLowerCase()

  if (message) console.error('认证操作失败：', message)

  if (text.includes('invalid login credentials') || text.includes('invalid_credentials')) {
    return '邮箱或密码错误，请检查后重试'
  }
  if (text.includes('email not confirmed') || text.includes('email_not_confirmed')) {
    return '邮箱尚未验证，请先查收验证邮件'
  }
  if (
    text.includes('already registered') ||
    text.includes('user_already_exists') ||
    text.includes('email_exists')
  ) {
    return '该邮箱已注册，请直接登录'
  }
  if (text.includes('password should be at least') || text.includes('weak_password')) {
    return '密码强度不足，请至少使用 6 位字符'
  }
  if (text.includes('rate limit') || text.includes('too many requests')) {
    return '操作过于频繁，请稍后再试'
  }
  if (text.includes('signup') && text.includes('disabled')) {
    return '当前项目未开放注册'
  }
  if (text.includes('failed to fetch') || text.includes('network')) {
    return '网络连接失败，请检查网络后重试'
  }
  if (text.includes('invalid email') || text.includes('email_address_invalid')) {
    return '邮箱格式不正确'
  }
  return USER_ERROR_MESSAGES.auth
}

const toFailure = (
  error: AiErrorCode,
  remainingToday?: number,
  message: string = AI_ERROR_MESSAGES[error],
): AiFailure => {
  const result: AiFailure = { ok: false, error, message }
  if (remainingToday !== undefined) result.remainingToday = remainingToday
  return result
}

const fromServerError = (serverError: ServerError): AiFailure => {
  if (serverError.message) {
    console.warn(`AI 批改返回 ${serverError.error}：${serverError.message}`)
  }
  return toFailure(serverError.error, serverError.remainingToday)
}

const parseServerError = (value: unknown): ServerError | null => {
  if (!isRecord(value) || value.ok !== false || !isServerErrorCode(value.error)) return null
  return {
    error: value.error,
    message: typeof value.message === 'string' ? value.message : '',
    reason: typeof value.reason === 'string' ? value.reason : undefined,
    remainingToday: isFiniteNumber(value.remainingToday) ? value.remainingToday : undefined,
  }
}

const parseSuccess = (value: unknown): CorrectWritingResult => {
  if (!isRecord(value) || value.ok !== true) {
    const serverError = parseServerError(value)
    if (serverError) {
      return fromServerError(serverError)
    }
    return toFailure('upstream_error')
  }

  if (typeof value.submissionId !== 'string' || !isBandReport(value.report)) {
    return toFailure('upstream_error', undefined, '服务返回了无法识别的报告，请稍后重试')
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
    return fromServerError(serverError)
  }
  if (response?.status === 401) {
    return toFailure('unauthorized')
  }
  return toFailure('upstream_error')
}

const mapInvokeError = async (error: unknown): Promise<AiFailure> => {
  if (error instanceof FunctionsHttpError) return mapHttpError(error)
  if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) {
    return toFailure('network_error')
  }
  console.error('调用 AI 批改失败：', error)
  return toFailure('upstream_error')
}

const parseSpeakingSuccess = (value: unknown): CorrectSpeakingResult => {
  if (!isRecord(value) || value.ok !== true) {
    const serverError = parseServerError(value)
    if (serverError) {
      return fromServerError(serverError)
    }
    return toFailure('upstream_error')
  }

  if (typeof value.submissionId !== 'string' || !isSpeakingFeedback(value.report)) {
    return toFailure('upstream_error', undefined, '服务返回了无法识别的口语反馈，请稍后重试')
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
      timeout: AI_REQUEST_TIMEOUT_MS,
    })

    if (error) return await mapInvokeError(error)
    return parseSpeakingSuccess(data)
  } catch (cause) {
    console.error('调用口语批改失败：', cause)
    return toFailure('network_error')
  }
}

/** 提交一篇写作作文给 ai-correct，返回报告或已本地化的错误信息。 */
export const correctWriting = async (
  params: CorrectWritingParams,
): Promise<CorrectWritingResult> => {
  try {
    const { data, error } = await supabase.functions.invoke<unknown>('ai-correct', {
      body: { kind: 'writing', ...params },
      timeout: AI_REQUEST_TIMEOUT_MS,
    })

    if (error) return await mapInvokeError(error)
    return parseSuccess(data)
  } catch (cause) {
    console.error('调用写作批改失败：', cause)
    return toFailure('network_error')
  }
}

/** 客户端兜底超时；服务端会在 15 秒时主动中断上游请求，这里多留 5 秒等错误返回。 */
export const PLAN_REQUEST_TIMEOUT_MS = 20_000
export const PLAN_TIMEOUT_MESSAGE = '生成超时，可重试'
export const PLAN_FAILURE_MESSAGE = '生成失败，请稍后重试'
export const PLAN_UNAUTHORIZED_MESSAGE = '请先登录后再生成备考蓝图'

/** 第 1 周生成服务端 30 秒中断，客户端 35 秒兜底。 */
export const PLAN_WEEK_TIMEOUT_MS = 35_000
export const PLAN_EXPIRED_MESSAGE = '计划已过期，请重新生成蓝图'
export const CONFIRM_BUTTON_LABEL = '确认后将立即生成第 1 周，共消耗 2 次'
export const PLAN_PENDING_QUOTA_MESSAGE = '待生成（今日 AI 次数不足）'
export const PLAN_PENDING_QUOTA_HINT =
  '今日 AI 次数不足，明天 00:00 重置后可生成第 1 周，成功生成扣 1 次'
export const PLAN_PENDING_WEEKEND_MESSAGE = '本周剩余时间以复习为主，正式计划下周一开始'
export const WEEK_GENERATE_BUTTON_LABEL = '生成第 1 周'
const CONFIRM_FAILURE_MESSAGE = '确认蓝图失败，请稍后重试'
const WEEK_FILL_FAILURE_MESSAGE = '生成第 1 周失败，请稍后重试'

export type GenerateBlueprintResult =
  | {
      ok: true
      blueprint: PlanBlueprint
      /** 预览按生成当天的日期算周数，确认时要带回服务端比对。 */
      examDate: string
      startMonday: string
      /** 服务端成功时必返回；缺失时保留页面已有的剩余次数，不回落到 0。 */
      remainingToday?: number
      /** 仅真正调用 AI 成功时返回；幂等回读、待生成等分支不返回。 */
      materialUsage?: PlanMaterialUsage
    }
  | AiFailure

/** 服务端实际纳入本次提示词的资料统计，不包含正文与标题。 */
export interface PlanMaterialUsage {
  includedCount: number
  includedChars: number
  includedIds: string[]
  truncatedIds: string[]
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

const parseMaterialUsage = (value: unknown): PlanMaterialUsage | undefined => {
  if (!isRecord(value)) return undefined
  if (!isFiniteNumber(value.includedCount) || !isFiniteNumber(value.includedChars)) return undefined
  if (!isStringArray(value.includedIds) || !isStringArray(value.truncatedIds)) return undefined

  return {
    includedCount: value.includedCount,
    includedChars: value.includedChars,
    includedIds: value.includedIds,
    truncatedIds: value.truncatedIds,
  }
}

const planFailureFromServerError = (serverError: ServerError): AiFailure => {
  if (serverError.message) {
    console.warn(`备考蓝图返回 ${serverError.error}：${serverError.message}`)
  }
  if (serverError.error === 'upstream_error') {
    return toFailure('upstream_error', serverError.remainingToday, PLAN_FAILURE_MESSAGE)
  }
  if (serverError.error === 'invalid_input') {
    return toFailure(
      'invalid_input',
      serverError.remainingToday,
      serverError.message || PLAN_FAILURE_MESSAGE,
    )
  }
  if (serverError.error === 'unauthorized') {
    return toFailure('unauthorized', serverError.remainingToday, PLAN_UNAUTHORIZED_MESSAGE)
  }
  return toFailure(serverError.error, serverError.remainingToday)
}

const mapPlanHttpError = async (error: FunctionsHttpError): Promise<AiFailure> => {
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
    if (response?.status === 504 && serverError.error === 'upstream_error') {
      return toFailure('upstream_error', serverError.remainingToday, PLAN_TIMEOUT_MESSAGE)
    }
    return planFailureFromServerError(serverError)
  }
  if (response?.status === 401) {
    return toFailure('unauthorized', undefined, PLAN_UNAUTHORIZED_MESSAGE)
  }
  if (response?.status === 504) {
    return toFailure('upstream_error', undefined, PLAN_TIMEOUT_MESSAGE)
  }
  return toFailure('upstream_error', undefined, PLAN_FAILURE_MESSAGE)
}

const isAbortError = (value: unknown): boolean =>
  value instanceof Error && (value.name === 'AbortError' || value.name === 'TimeoutError')

const mapPlanInvokeError = async (error: unknown): Promise<AiFailure> => {
  if (error instanceof FunctionsHttpError) return mapPlanHttpError(error)
  if (error instanceof FunctionsFetchError) {
    if (isAbortError(error.context) || isAbortError(error)) {
      return toFailure('network_error', undefined, PLAN_TIMEOUT_MESSAGE)
    }
    return toFailure('network_error')
  }
  if (error instanceof FunctionsRelayError) {
    return toFailure('network_error')
  }
  console.error('调用备考蓝图失败：', error)
  return toFailure('upstream_error', undefined, PLAN_FAILURE_MESSAGE)
}

const isIsoDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)

const parseBlueprintSuccess = (value: unknown): GenerateBlueprintResult => {
  if (!isRecord(value) || value.ok !== true) {
    const serverError = parseServerError(value)
    if (serverError) return planFailureFromServerError(serverError)
    return toFailure('upstream_error', undefined, PLAN_FAILURE_MESSAGE)
  }

  if (!isPlanBlueprint(value.blueprint)) {
    return toFailure('upstream_error', undefined, '服务返回了无法识别的备考蓝图，请稍后重试')
  }

  if (!isIsoDate(value.examDate) || !isIsoDate(value.startMonday)) {
    return toFailure('upstream_error', undefined, '服务返回的蓝图缺少日期骨架，请重新生成')
  }

  return {
    ok: true,
    blueprint: value.blueprint,
    examDate: value.examDate,
    startMonday: value.startMonday,
    remainingToday: isFiniteNumber(value.remainingToday) ? value.remainingToday : undefined,
    materialUsage: parseMaterialUsage(value.materialUsage),
  }
}

/** 生成备考蓝图预览：成功会扣 1 次共用额度，失败与超时都不扣次。 */
export const generateBlueprint = async (
  materialIds: readonly string[] = [],
): Promise<GenerateBlueprintResult> => {
  try {
    const { data, error } = await supabase.functions.invoke<unknown>('ai-plan', {
      body: { action: 'blueprint', materialIds: [...materialIds] },
      timeout: PLAN_REQUEST_TIMEOUT_MS,
    })

    if (error) return await mapPlanInvokeError(error)
    return parseBlueprintSuccess(data)
  } catch (cause) {
    console.error('调用备考蓝图失败：', cause)
    if (isAbortError(cause)) {
      return toFailure('network_error', undefined, PLAN_TIMEOUT_MESSAGE)
    }
    return toFailure('network_error', undefined, PLAN_FAILURE_MESSAGE)
  }
}

export interface ConfirmPlanParams {
  examDate: string
  startMonday: string
  blueprint: PlanBlueprint
  /** 本次勾选的规划资料 ID；不传按「不使用资料」处理。 */
  materialIds?: readonly string[]
}

export type ConfirmPlanFailure = AiFailure & {
  /** 预览日期骨架已过期，页面应丢弃该预览。 */
  expired?: boolean
}

export type ConfirmPlanResult =
  | {
      ok: true
      plan: CurrentPlan
      /** 确认成功后服务端必返回；缺失时保留页面已有的剩余次数。 */
      remainingToday?: number
      /** 仅真正调用 AI 成功时返回；幂等回读、周末与额度不足的待生成分支不返回。 */
      materialUsage?: PlanMaterialUsage
    }
  | ConfirmPlanFailure

/** 确认类请求优先透传服务端的具体原因（过期、周末分支、第 1 周失败）。 */
const confirmFailureFromServerError = (
  serverError: ServerError,
  fallback: string = CONFIRM_FAILURE_MESSAGE,
): ConfirmPlanFailure => {
  if (serverError.message) {
    console.warn(`确认蓝图返回 ${serverError.error}：${serverError.message}`)
  }
  if (serverError.error === 'upstream_error') {
    return toFailure('upstream_error', serverError.remainingToday, serverError.message || fallback)
  }
  if (serverError.error === 'invalid_input') {
    const expired = serverError.reason === 'plan_expired'
    return {
      ...toFailure(
        'invalid_input',
        serverError.remainingToday,
        serverError.message || (expired ? PLAN_EXPIRED_MESSAGE : fallback),
      ),
      expired,
    }
  }
  if (serverError.error === 'unauthorized') {
    return toFailure('unauthorized', serverError.remainingToday, PLAN_UNAUTHORIZED_MESSAGE)
  }
  return toFailure(serverError.error, serverError.remainingToday)
}

const mapConfirmHttpError = async (
  error: FunctionsHttpError,
  fallback: string,
): Promise<ConfirmPlanFailure> => {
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
    if (response?.status === 504 && serverError.error === 'upstream_error') {
      return toFailure('upstream_error', serverError.remainingToday, PLAN_TIMEOUT_MESSAGE)
    }
    return confirmFailureFromServerError(serverError, fallback)
  }
  if (response?.status === 401) {
    return toFailure('unauthorized', undefined, PLAN_UNAUTHORIZED_MESSAGE)
  }
  if (response?.status === 504) {
    return toFailure('upstream_error', undefined, PLAN_TIMEOUT_MESSAGE)
  }
  return toFailure('upstream_error', undefined, fallback)
}

const mapConfirmInvokeError = async (
  error: unknown,
  fallback: string,
): Promise<AiFailure> => {
  if (error instanceof FunctionsHttpError) return mapConfirmHttpError(error, fallback)
  if (error instanceof FunctionsFetchError) {
    if (isAbortError(error.context) || isAbortError(error)) {
      return toFailure('network_error', undefined, PLAN_TIMEOUT_MESSAGE)
    }
    return toFailure('network_error')
  }
  if (error instanceof FunctionsRelayError) {
    return toFailure('network_error')
  }
  console.error('调用确认蓝图失败：', error)
  return toFailure('upstream_error', undefined, fallback)
}

const parseConfirmSuccess = (
  value: unknown,
  fallback: string = CONFIRM_FAILURE_MESSAGE,
): ConfirmPlanResult => {
  if (!isRecord(value) || value.ok !== true) {
    const serverError = parseServerError(value)
    if (serverError) return confirmFailureFromServerError(serverError, fallback)
    return toFailure('upstream_error', undefined, fallback)
  }

  const plan = { version: value.version, week: value.week }
  if (!isCurrentPlan(plan)) {
    return toFailure('upstream_error', undefined, '服务返回了无法识别的备考计划，请稍后重试')
  }

  return {
    ok: true,
    plan,
    remainingToday: isFiniteNumber(value.remainingToday) ? value.remainingToday : undefined,
    materialUsage: parseMaterialUsage(value.materialUsage),
  }
}

/** 确认蓝图并生成第 1 周：成功后合计扣 2 次（蓝图 1 次 + 第 1 周 1 次）。 */
export const confirmPlan = async (params: ConfirmPlanParams): Promise<ConfirmPlanResult> => {
  try {
    const { data, error } = await supabase.functions.invoke<unknown>('ai-plan', {
      body: { action: 'confirm', ...params, materialIds: [...(params.materialIds ?? [])] },
      timeout: PLAN_WEEK_TIMEOUT_MS,
    })

    if (error) return await mapConfirmInvokeError(error, CONFIRM_FAILURE_MESSAGE)
    return parseConfirmSuccess(data)
  } catch (cause) {
    console.error('调用确认蓝图失败：', cause)
    if (isAbortError(cause)) {
      return toFailure('network_error', undefined, PLAN_TIMEOUT_MESSAGE)
    }
    return toFailure('network_error', undefined, CONFIRM_FAILURE_MESSAGE)
  }
}

/** 补生成第 1 周：仅用于「待生成」状态，成功扣 1 次，失败不扣次。 */
export const fillPlanWeek = async (
  materialIds: readonly string[] = [],
): Promise<ConfirmPlanResult> => {
  try {
    const { data, error } = await supabase.functions.invoke<unknown>('ai-plan', {
      body: { action: 'week', materialIds: [...materialIds] },
      timeout: PLAN_WEEK_TIMEOUT_MS,
    })

    if (error) return await mapConfirmInvokeError(error, WEEK_FILL_FAILURE_MESSAGE)
    return parseConfirmSuccess(data, WEEK_FILL_FAILURE_MESSAGE)
  } catch (cause) {
    console.error('调用生成第 1 周失败：', cause)
    if (isAbortError(cause)) {
      return toFailure('network_error', undefined, PLAN_TIMEOUT_MESSAGE)
    }
    return toFailure('network_error', undefined, WEEK_FILL_FAILURE_MESSAGE)
  }
}
