import { createClient } from 'npm:@supabase/supabase-js@2'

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

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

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

const placeholderReport = (kind: 'writing' | 'speaking') => {
  if (kind === 'writing') {
    return {
      overall: 0,
      criteria: [],
      summary: 'AI 批改功能建设中：鉴权与限次已生效，模型批改将在后续版本接入。',
      strengths: [],
      improvements: [],
      upgradedSentences: [],
    }
  }
  return {
    overall: 0,
    fluency: 0,
    lexical: 0,
    grammar: 0,
    pronunciation: 0,
    transcript: '',
    highlights: [],
    improvements: ['AI 批改功能建设中：鉴权与限次已生效，模型批改将在后续版本接入。'],
  }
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

  // 4. 请求体校验（模型调用留到 T10）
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

  return jsonResponse({
    ok: true,
    submissionId: `placeholder-${crypto.randomUUID()}`,
    report: placeholderReport(kind),
    remainingToday,
  })
})
