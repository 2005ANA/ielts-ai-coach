import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  buildSpeakingUserPrompt,
  buildWritingUserPrompt,
  SPEAKING_SYSTEM_PROMPT,
  WRITING_SYSTEM_PROMPT,
  type WritingTask,
} from './prompts.ts'

type ErrorCode =
  | 'unauthorized'
  | 'limit_exceeded'
  | 'budget_exceeded'
  | 'upstream_error'
  | 'invalid_input'

interface ErrorResponse {
  ok: false
  error: ErrorCode
  message: string
  remainingToday?: number
}

interface UsageCostRow {
  cost_cny: number | string
}

type CriterionKey = 'task' | 'coherence' | 'lexical' | 'grammar'

interface BandCriterion {
  key: CriterionKey
  label: string
  band: number
  comment: string
}

interface BandReport {
  overall: number
  criteria: BandCriterion[]
  summary: string
  strengths: string[]
  improvements: { quote: string; suggestion: string }[]
  upgradedSentences: { before: string; after: string; reason: string }[]
}

interface DeepSeekJsonResult {
  content: string
  tokensIn: number
  tokensOut: number
  model: string
}

interface SpeakingFeedback {
  overall: number
  fluency: number
  lexical: number
  grammar: number
  pronunciation: number
  transcript: string
  highlights: string[]
  improvements: string[]
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const DEEPSEEK_TIMEOUT_MS = 45_000
const DEEPSEEK_ENDPOINT = 'https://api.deepseek.com/chat/completions'
const DEFAULT_MODEL = 'deepseek-v4-pro'

const CRITERION_KEYS: readonly CriterionKey[] = ['task', 'coherence', 'lexical', 'grammar']

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })

const errorResponse = (
  error: ErrorCode,
  message: string,
  status: number,
  remainingToday?: number,
) => {
  const body: ErrorResponse = { ok: false, error, message }
  if (remainingToday !== undefined) body.remainingToday = remainingToday
  return jsonResponse(body, status)
}

const readNumberEnv = (name: string, fallback: number) => {
  const raw = Deno.env.get(name)?.trim()
  if (!raw) return fallback
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

const UTC8_OFFSET_MS = 8 * 60 * 60 * 1000

const startOfUtc8Day = (now: Date) => {
  const shifted = new Date(now.getTime() + UTC8_OFFSET_MS)
  const startUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  )
  return new Date(startUtc - UTC8_OFFSET_MS).toISOString()
}

const startOfUtc8Month = (now: Date) => {
  const shifted = new Date(now.getTime() + UTC8_OFFSET_MS)
  const startUtc = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1)
  return new Date(startUtc - UTC8_OFFSET_MS).toISOString()
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isBand = (value: unknown): value is number =>
  isFiniteNumber(value) && value >= 0 && value <= 9

const isCriterionKey = (value: unknown): value is CriterionKey =>
  CRITERION_KEYS.some((key) => key === value)

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

const parseCriterion = (value: unknown): BandCriterion | null => {
  if (!isRecord(value)) return null
  if (!isCriterionKey(value.key)) return null
  if (typeof value.label !== 'string' || typeof value.comment !== 'string') return null
  if (!isBand(value.band)) return null
  return {
    key: value.key,
    label: value.label,
    band: value.band,
    comment: value.comment,
  }
}

const parseImprovement = (value: unknown): { quote: string; suggestion: string } | null => {
  if (!isRecord(value)) return null
  if (typeof value.quote !== 'string' || typeof value.suggestion !== 'string') return null
  return { quote: value.quote, suggestion: value.suggestion }
}

const parseUpgradedSentence = (
  value: unknown,
): { before: string; after: string; reason: string } | null => {
  if (!isRecord(value)) return null
  if (
    typeof value.before !== 'string' ||
    typeof value.after !== 'string' ||
    typeof value.reason !== 'string'
  ) {
    return null
  }
  return { before: value.before, after: value.after, reason: value.reason }
}

/** 严格校验模型返回的 BandReport，字段与 src/types/index.ts 保持一致。 */
const parseBandReport = (value: unknown): BandReport | null => {
  if (!isRecord(value)) return null
  if (!isBand(value.overall)) return null
  if (typeof value.summary !== 'string' || !value.summary.trim()) return null
  if (!Array.isArray(value.criteria)) return null

  const criteriaByKey = new Map<CriterionKey, BandCriterion>()
  for (const item of value.criteria) {
    const criterion = parseCriterion(item)
    if (!criterion || criteriaByKey.has(criterion.key)) return null
    criteriaByKey.set(criterion.key, criterion)
  }
  if (criteriaByKey.size !== CRITERION_KEYS.length) return null

  const criteria: BandCriterion[] = []
  for (const key of CRITERION_KEYS) {
    const criterion = criteriaByKey.get(key)
    if (!criterion) return null
    criteria.push(criterion)
  }

  if (!isStringArray(value.strengths)) return null
  if (!Array.isArray(value.improvements)) return null
  if (!Array.isArray(value.upgradedSentences)) return null

  const improvements: { quote: string; suggestion: string }[] = []
  for (const item of value.improvements) {
    const improvement = parseImprovement(item)
    if (!improvement) return null
    improvements.push(improvement)
  }

  const upgradedSentences: { before: string; after: string; reason: string }[] = []
  for (const item of value.upgradedSentences) {
    const upgraded = parseUpgradedSentence(item)
    if (!upgraded) return null
    upgradedSentences.push(upgraded)
  }

  return {
    overall: value.overall,
    criteria,
    summary: value.summary,
    strengths: value.strengths,
    improvements,
    upgradedSentences,
  }
}

/** 严格校验模型返回的 SpeakingFeedback，字段与 src/types/index.ts 保持一致。 */
const parseSpeakingFeedback = (value: unknown): SpeakingFeedback | null => {
  if (!isRecord(value)) return null
  if (
    !isBand(value.overall) ||
    !isBand(value.fluency) ||
    !isBand(value.lexical) ||
    !isBand(value.grammar) ||
    !isBand(value.pronunciation)
  ) {
    return null
  }
  if (typeof value.transcript !== 'string') return null
  if (!isStringArray(value.highlights)) return null
  if (!isStringArray(value.improvements)) return null

  return {
    overall: value.overall,
    fluency: value.fluency,
    lexical: value.lexical,
    grammar: value.grammar,
    pronunciation: value.pronunciation,
    transcript: value.transcript,
    highlights: value.highlights,
    improvements: value.improvements,
  }
}

const stripCodeFence = (text: string) => {
  const trimmed = text.trim()
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
  return match ? match[1] : trimmed
}

const parseJsonObject = (text: string): unknown => {
  try {
    const parsed: unknown = JSON.parse(stripCodeFence(text))
    return parsed
  } catch {
    return null
  }
}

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

const callDeepSeek = async (
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number,
): Promise<DeepSeekJsonResult | null> => {
  const apiKey = Deno.env.get('DEEPSEEK_API_KEY')?.trim()
  if (!apiKey) {
    console.error('Edge Function 缺少 DEEPSEEK_API_KEY')
    return null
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
      signal: AbortSignal.timeout(DEEPSEEK_TIMEOUT_MS),
    })

    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      console.error(`DeepSeek 返回 ${response.status}：${detail.slice(0, 300)}`)
      return null
    }

    const payload: unknown = await response.json()
    return parseDeepSeekPayload(payload, model)
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    console.error('DeepSeek 调用失败：', message)
    return null
  }
}

const computeCostCny = (tokensIn: number, tokensOut: number) => {
  const unitPriceIn = readNumberEnv('UNIT_PRICE_IN', 0)
  const unitPriceOut = readNumberEnv('UNIT_PRICE_OUT', 0)
  return Number((tokensIn * unitPriceIn + tokensOut * unitPriceOut).toFixed(4))
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }

  if (req.method !== 'POST') {
    return errorResponse('invalid_input', '仅支持 POST 请求', 405)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Edge Function 缺少 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY')
    return errorResponse('upstream_error', '服务配置缺失，请联系管理员', 500)
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // 1. 校验 Authorization: Bearer <access_token>
  const authHeader = req.headers.get('Authorization') ?? ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''

  if (!token) {
    return errorResponse('unauthorized', '请先登录后再使用 AI 批改', 401)
  }

  const { data: authData, error: authError } = await supabase.auth.getUser(token)
  if (authError || !authData.user) {
    console.error('JWT 校验失败：', authError?.message ?? 'no user')
    return errorResponse('unauthorized', '登录状态已失效，请重新登录', 401)
  }

  const userId = authData.user.id
  const dailyLimit = readNumberEnv('DAILY_LIMIT', 5)
  const monthlyBudget = readNumberEnv('MONTHLY_BUDGET_CNY', 100)
  const now = new Date()
  const dayStart = startOfUtc8Day(now)
  const monthStart = startOfUtc8Month(now)

  // 2. 当日（UTC+8）调用次数
  const { count, error: countError } = await supabase
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', dayStart)

  if (countError) {
    console.error('读取当日用量失败：', countError.message)
    return errorResponse('upstream_error', '用量校验失败，请稍后重试', 500)
  }

  const usedToday = count ?? 0
  const remainingToday = Math.max(0, dailyLimit - usedToday)

  if (usedToday >= dailyLimit) {
    return errorResponse(
      'limit_exceeded',
      `今日 AI 批改次数已用完（每日 ${dailyLimit} 次）`,
      429,
      remainingToday,
    )
  }

  // 3. 本月（UTC+8）全站累计成本
  const { data: costRows, error: costError } = await supabase
    .from('ai_usage')
    .select('cost_cny')
    .gte('created_at', monthStart)
    .returns<UsageCostRow[]>()

  if (costError) {
    console.error('读取本月成本失败：', costError.message)
    return errorResponse('upstream_error', '预算校验失败，请稍后重试', 500)
  }

  const monthCost = (costRows ?? []).reduce(
    (sum, row) => sum + Number(row.cost_cny ?? 0),
    0,
  )

  if (monthCost >= monthlyBudget) {
    return errorResponse(
      'budget_exceeded',
      '本月 AI 批改预算已用完，请下月再试或联系管理员',
      429,
      remainingToday,
    )
  }

  // 4. 请求体校验
  let body: unknown = null
  try {
    body = await req.json()
  } catch {
    return errorResponse('invalid_input', '请求体必须是合法 JSON', 400, remainingToday)
  }

  const request = isRecord(body) ? body : {}
  const kind =
    request.kind === 'writing' || request.kind === 'speaking' ? request.kind : null

  if (!kind) {
    return errorResponse(
      'invalid_input',
      '请求缺少有效的 kind（writing 或 speaking）',
      400,
      remainingToday,
    )
  }

  // 5. 口语：校验输入 → 建 pending 记录 → 调 DeepSeek → 落库
  if (kind === 'speaking') {
    const topicId = typeof request.topicId === 'string' ? request.topicId.trim() : ''
    const transcript = typeof request.transcript === 'string' ? request.transcript : ''
    const rawDuration = request.durationSec
    const durationSec =
      isFiniteNumber(rawDuration) && rawDuration >= 0 ? Math.round(rawDuration) : 0

    if (!topicId) {
      return errorResponse('invalid_input', '缺少话题编号 topicId', 400, remainingToday)
    }
    if (!transcript.trim()) {
      return errorResponse('invalid_input', '口语转写文本不能为空', 400, remainingToday)
    }

    const { data: speakingRows, error: speakingInsertError } = await supabase
      .from('speaking_submissions')
      .insert({
        user_id: userId,
        topic_id: topicId,
        transcript,
        duration_sec: durationSec,
        status: 'pending',
      })
      .select('id')
      .returns<{ id: string }[]>()

    const submissionId = speakingRows?.[0]?.id
    if (speakingInsertError || !submissionId) {
      console.error(
        '创建口语提交失败：',
        speakingInsertError?.message ?? 'no row returned',
      )
      return errorResponse('upstream_error', '提交保存失败，请稍后重试', 500, remainingToday)
    }

    const markFailed = async (reason: string) => {
      const { error } = await supabase
        .from('speaking_submissions')
        .update({ status: 'failed' })
        .eq('id', submissionId)
        .eq('user_id', userId)
      if (error) console.error(`${reason}，标记口语提交失败状态出错：`, error.message)
    }

    const raw = await callDeepSeek(
      SPEAKING_SYSTEM_PROMPT,
      buildSpeakingUserPrompt({ topicId, transcript, durationSec }),
      1200,
    )
    const parsed = raw ? parseSpeakingFeedback(parseJsonObject(raw.content)) : null

    if (!raw || !parsed) {
      if (raw) console.error('DeepSeek 返回内容不符合 SpeakingFeedback 结构')
      await markFailed('口语批改失败')
      return errorResponse('upstream_error', 'AI 批改失败，请稍后重试', 502, remainingToday)
    }

    const feedback: SpeakingFeedback = {
      ...parsed,
      transcript: parsed.transcript.trim() ? parsed.transcript : transcript,
    }
    const costCny = computeCostCny(raw.tokensIn, raw.tokensOut)

    const { error: speakReportError } = await supabase
      .from('speaking_submissions')
      .update({ report: feedback, status: 'done' })
      .eq('id', submissionId)
      .eq('user_id', userId)

    const { error: speakUsageError } = await supabase.from('ai_usage').insert({
      user_id: userId,
      kind: 'speaking',
      tokens_in: raw.tokensIn,
      tokens_out: raw.tokensOut,
      cost_cny: costCny,
      model: raw.model,
    })

    if (speakReportError || speakUsageError) {
      console.error(
        '口语批改结果落库失败：',
        speakReportError?.message ?? speakUsageError?.message ?? 'unknown',
      )
      await markFailed('口语批改结果落库失败')
      return errorResponse(
        'upstream_error',
        '批改结果保存失败，请稍后重试',
        500,
        remainingToday,
      )
    }

    return jsonResponse({
      ok: true,
      submissionId,
      report: feedback,
      remainingToday: Math.max(0, remainingToday - 1),
    })
  }

  // 5. 写作：校验输入 → 建 pending 记录 → 调 DeepSeek → 落库
  const task: WritingTask | null =
    request.task === 'task1' || request.task === 'task2' ? request.task : null
  const promptId = typeof request.promptId === 'string' ? request.promptId.trim() : ''
  const content = typeof request.content === 'string' ? request.content : ''

  if (!task) {
    return errorResponse('invalid_input', 'task 必须是 task1 或 task2', 400, remainingToday)
  }
  if (!promptId) {
    return errorResponse('invalid_input', '缺少题目编号 promptId', 400, remainingToday)
  }
  if (!content.trim()) {
    return errorResponse('invalid_input', '作文内容不能为空', 400, remainingToday)
  }

  const wordCount = content.trim().split(/\s+/).length

  const { data: submissionRows, error: insertError } = await supabase
    .from('writing_submissions')
    .insert({
      user_id: userId,
      prompt_id: promptId,
      task,
      content,
      word_count: wordCount,
      status: 'pending',
    })
    .select('id')
    .returns<{ id: string }[]>()

  const submissionId = submissionRows?.[0]?.id
  if (insertError || !submissionId) {
    console.error('创建写作提交失败：', insertError?.message ?? 'no row returned')
    return errorResponse('upstream_error', '提交保存失败，请稍后重试', 500, remainingToday)
  }

  const raw = await callDeepSeek(
    WRITING_SYSTEM_PROMPT,
    buildWritingUserPrompt({ task, promptId, content, wordCount }),
    2000,
  )
  const report = raw ? parseBandReport(parseJsonObject(raw.content)) : null

  if (!raw || !report) {
    if (raw) console.error('DeepSeek 返回内容不符合 BandReport 结构')
    const { error: failError } = await supabase
      .from('writing_submissions')
      .update({ status: 'failed' })
      .eq('id', submissionId)
      .eq('user_id', userId)

    if (failError) console.error('标记写作提交失败状态出错：', failError.message)
    return errorResponse('upstream_error', 'AI 批改失败，请稍后重试', 502, remainingToday)
  }

  const costCny = computeCostCny(raw.tokensIn, raw.tokensOut)

  const { error: reportError } = await supabase
    .from('writing_submissions')
    .update({ report, status: 'done' })
    .eq('id', submissionId)
    .eq('user_id', userId)

  const { error: usageError } = await supabase.from('ai_usage').insert({
    user_id: userId,
    kind: 'writing',
    tokens_in: raw.tokensIn,
    tokens_out: raw.tokensOut,
    cost_cny: costCny,
    model: raw.model,
  })

  if (reportError || usageError) {
    console.error(
      '写作批改结果落库失败：',
      reportError?.message ?? usageError?.message ?? 'unknown',
    )
    await supabase
      .from('writing_submissions')
      .update({ status: 'failed' })
      .eq('id', submissionId)
      .eq('user_id', userId)
    return errorResponse('upstream_error', '批改结果保存失败，请稍后重试', 500, remainingToday)
  }

  return jsonResponse({
    ok: true,
    submissionId,
    report,
    remainingToday: Math.max(0, remainingToday - 1),
  })
})
