import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

// 计划、写作、口语三处共用：额度计算、DeepSeek 调用、用量落库都在这里，
// 避免三份实现出现文案或口径漂移。
export type ErrorCode =
  | 'unauthorized'
  | 'limit_exceeded'
  | 'budget_exceeded'
  | 'upstream_error'
  | 'invalid_input'

export interface ErrorResponse {
  ok: false
  error: ErrorCode
  message: string
  /** 结构化原因标记，供前端做控制流，不依赖 message 文案。 */
  reason?: string
  remainingToday?: number
}

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })

export const errorResponse = (
  error: ErrorCode,
  message: string,
  status: number,
  remainingToday?: number,
  reason?: string,
) => {
  const body: ErrorResponse = { ok: false, error, message }
  if (remainingToday !== undefined) body.remainingToday = remainingToday
  if (reason) body.reason = reason
  return jsonResponse(body, status)
}

export const readNumberEnv = (name: string, fallback: number) => {
  const raw = Deno.env.get(name)?.trim()
  if (!raw) return fallback
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

const UTC8_OFFSET_MS = 8 * 60 * 60 * 1000

export const startOfUtc8Day = (now: Date) => {
  const shifted = new Date(now.getTime() + UTC8_OFFSET_MS)
  const startUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  )
  return new Date(startUtc - UTC8_OFFSET_MS).toISOString()
}

export const startOfUtc8Month = (now: Date) => {
  const shifted = new Date(now.getTime() + UTC8_OFFSET_MS)
  const startUtc = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1)
  return new Date(startUtc - UTC8_OFFSET_MS).toISOString()
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

export const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

export const stripCodeFence = (text: string) => {
  const trimmed = text.trim()
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
  return match ? match[1] : trimmed
}

export const parseJsonObject = (text: string): unknown => {
  try {
    return JSON.parse(stripCodeFence(text))
  } catch {
    return null
  }
}

const DEEPSEEK_ENDPOINT = 'https://api.deepseek.com/chat/completions'
const DEFAULT_MODEL = 'deepseek-v4-pro'

export interface DeepSeekJsonResult {
  content: string
  tokensIn: number
  tokensOut: number
  model: string
}

export type DeepSeekOutcome =
  | { ok: true; result: DeepSeekJsonResult }
  | { ok: false; reason: 'timeout' | 'upstream' | 'config' }

const parseDeepSeekPayload = (
  payload: unknown,
  model: string,
): DeepSeekJsonResult | null => {
  if (!isRecord(payload)) return null
  if (!Array.isArray(payload.choices) || !payload.choices.length) return null

  const firstChoice = payload.choices[0]
  if (!isRecord(firstChoice) || !isRecord(firstChoice.message)) return null
  if (typeof firstChoice.message.content !== 'string') return null

  const usage = isRecord(payload.usage) ? payload.usage : {}
  const tokensIn = isFiniteNumber(usage.prompt_tokens)
    ? Math.max(0, Math.round(usage.prompt_tokens))
    : 0
  const tokensOut = isFiniteNumber(usage.completion_tokens)
    ? Math.max(0, Math.round(usage.completion_tokens))
    : 0

  return { content: firstChoice.message.content, tokensIn, tokensOut, model }
}

const isAbortError = (value: unknown) =>
  value instanceof Error && (value.name === 'AbortError' || value.name === 'TimeoutError')

/**
 * 关闭思考模式（此前踩坑：思考模式会拖长首字时间并挤占 max_tokens）。
 * timeoutMs 由调用方决定，超时时中断请求，保证服务端真的停下。
 */
export const callDeepSeek = async (
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number,
  timeoutMs: number,
): Promise<DeepSeekOutcome> => {
  const apiKey = Deno.env.get('DEEPSEEK_API_KEY')?.trim()
  if (!apiKey) {
    console.error('Edge Function 缺少 DEEPSEEK_API_KEY')
    return { ok: false, reason: 'config' }
  }

  const model = Deno.env.get('DEEPSEEK_MODEL')?.trim() || DEFAULT_MODEL

  try {
    const response = await fetch(DEEPSEEK_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.3,
        max_tokens: maxTokens,
        stream: false,
        thinking: { type: 'disabled' },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    })

    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      console.error(`DeepSeek 返回 ${response.status}：${detail.slice(0, 300)}`)
      return { ok: false, reason: 'upstream' }
    }

    const payload: unknown = await response.json()
    const result = parseDeepSeekPayload(payload, model)
    if (!result) {
      console.error('DeepSeek 返回结构无法解析')
      return { ok: false, reason: 'upstream' }
    }
    return { ok: true, result }
  } catch (cause) {
    if (isAbortError(cause)) {
      console.error(`DeepSeek 调用超时（${timeoutMs}ms）`)
      return { ok: false, reason: 'timeout' }
    }
    console.error('DeepSeek 调用失败：', cause instanceof Error ? cause.message : String(cause))
    return { ok: false, reason: 'upstream' }
  }
}

export const computeCostCny = (tokensIn: number, tokensOut: number) => {
  const unitPriceIn = readNumberEnv('UNIT_PRICE_IN', 0)
  const unitPriceOut = readNumberEnv('UNIT_PRICE_OUT', 0)
  return Number((tokensIn * unitPriceIn + tokensOut * unitPriceOut).toFixed(4))
}

export interface AiQuota {
  dailyLimit: number
  usedToday: number
  remainingToday: number
  monthCost: number
  monthlyBudget: number
}

export type AiQuotaState =
  | { status: 'ok'; quota: AiQuota }
  | { status: 'limit'; quota: AiQuota }
  | { status: 'budget'; quota: AiQuota }
  | { status: 'error'; message: string }

interface UsageCostRow {
  cost_cny: number | string
}

export const AI_DAILY_LIMIT_MESSAGE = (dailyLimit: number) =>
  `今日 ${dailyLimit} 次 AI 已用完（计划与批改共用），明天 00:00 重置`

export const AI_BUDGET_MESSAGE = '本月全站 AI 预算已用完，请联系管理员'

/** UTC+8 当日次数 + 全站月成本，三处 AI 功能共用同一口径。 */
export const readAiQuota = async (
  supabase: SupabaseClient,
  userId: string,
  now: Date = new Date(),
): Promise<AiQuotaState> => {
  // 默认值必须与前端 src/lib/api.ts 的 AI_DAILY_LIMIT 保持一致。
  const dailyLimit = readNumberEnv('DAILY_LIMIT', 5)
  const monthlyBudget = readNumberEnv('MONTHLY_BUDGET_CNY', 100)

  const { count, error: countError } = await supabase
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', startOfUtc8Day(now))

  if (countError) {
    console.error('读取当日用量失败：', countError.message)
    return { status: 'error', message: '用量校验失败，请稍后重试' }
  }

  const { data: costRows, error: costError } = await supabase
    .from('ai_usage')
    .select('cost_cny')
    .gte('created_at', startOfUtc8Month(now))
    .returns<UsageCostRow[]>()

  if (costError) {
    console.error('读取本月成本失败：', costError.message)
    return { status: 'error', message: '预算校验失败，请稍后重试' }
  }

  const usedToday = count ?? 0
  const monthCost = (costRows ?? []).reduce(
    (sum, row) => sum + Number(row.cost_cny ?? 0),
    0,
  )
  const quota: AiQuota = {
    dailyLimit,
    usedToday,
    remainingToday: Math.max(0, dailyLimit - usedToday),
    monthCost,
    monthlyBudget,
  }

  if (usedToday >= dailyLimit) return { status: 'limit', quota }
  if (monthCost >= monthlyBudget) return { status: 'budget', quota }
  return { status: 'ok', quota }
}

/** 额度不通过时直接返回响应；通过返回 null，调用方继续处理业务。 */
export const quotaErrorResponse = (state: AiQuotaState): Response | null => {
  if (state.status === 'limit') {
    return errorResponse(
      'limit_exceeded',
      AI_DAILY_LIMIT_MESSAGE(state.quota.dailyLimit),
      429,
      state.quota.remainingToday,
    )
  }
  if (state.status === 'budget') {
    return errorResponse(
      'budget_exceeded',
      AI_BUDGET_MESSAGE,
      429,
      state.quota.remainingToday,
    )
  }
  if (state.status === 'error') {
    return errorResponse('upstream_error', state.message, 500)
  }
  return null
}

export interface AuthMessages {
  missing: string
  invalid: string
}

export type AuthOutcome =
  | { ok: true; userId: string }
  | { ok: false; response: Response }

export const authenticateRequest = async (
  supabase: SupabaseClient,
  req: Request,
  messages: AuthMessages,
): Promise<AuthOutcome> => {
  const authHeader = req.headers.get('Authorization') ?? ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''

  if (!token) {
    return { ok: false, response: errorResponse('unauthorized', messages.missing, 401) }
  }

  const { data: authData, error: authError } = await supabase.auth.getUser(token)
  if (authError || !authData.user) {
    console.error('JWT 校验失败：', authError?.message ?? 'no user')
    return { ok: false, response: errorResponse('unauthorized', messages.invalid, 401) }
  }

  return { ok: true, userId: authData.user.id }
}

export interface AiUsageInput {
  userId: string
  kind: 'writing' | 'speaking' | 'planning' | 'question_gen'
  tokensIn: number
  tokensOut: number
  costCny: number
  model: string
}

/** 写入一行 AI 用量（即扣 1 次额度）；失败返回错误信息，不抛异常。 */
export const recordAiUsage = async (
  supabase: SupabaseClient,
  usage: AiUsageInput,
): Promise<string | null> => {
  const { error } = await supabase.from('ai_usage').insert({
    user_id: usage.userId,
    kind: usage.kind,
    tokens_in: usage.tokensIn,
    tokens_out: usage.tokensOut,
    cost_cny: usage.costCny,
    model: usage.model,
  })

  if (error) {
    console.error('写入 AI 用量失败：', error.message)
    return error.message
  }
  return null
}
