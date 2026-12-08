import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  authenticateRequest,
  callDeepSeek,
  computeCostCny,
  CORS_HEADERS,
  errorResponse,
  isRecord,
  jsonResponse,
  parseJsonObject,
  quotaErrorResponse,
  readAiQuota,
  recordAiUsage,
} from '../_shared/ai.ts'
import { buildPlanSkeleton, parseBlueprint } from './blueprint.ts'
import { buildBlueprintUserPrompt, PLAN_SYSTEM_PROMPT } from './prompts.ts'

const PLAN_MAX_TOKENS = 2000
// 服务端 15 秒中断 DeepSeek 请求；客户端 20 秒只是兜底。
const PLAN_TIMEOUT_MS = 15_000

const SUBJECT_IDS = ['listening', 'reading', 'writing', 'speaking'] as const
type SubjectId = (typeof SUBJECT_IDS)[number]

const isSubjectId = (value: unknown): value is SubjectId =>
  SUBJECT_IDS.some((subject) => subject === value)

interface StudyGoalRow {
  user_id: string
  exam_date: string
  target_band: number | string
  daily_minutes: number
  weak_subjects: string[] | null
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

  // 1. 鉴权
  const auth = await authenticateRequest(supabase, req, {
    missing: '请先登录后再生成备考蓝图',
    invalid: '登录状态已失效，请重新登录',
  })
  if (!auth.ok) return auth.response

  const userId = auth.userId

  // 2. 额度：与写作、口语共用每日 5 次池子，月预算全站共享
  const quotaState = await readAiQuota(supabase, userId)
  const quotaResponse = quotaErrorResponse(quotaState)
  if (quotaResponse) return quotaResponse

  // quotaErrorResponse 已排除非 ok 状态
  const quota = quotaState.status === 'ok' ? quotaState.quota : null
  const remainingToday = quota?.remainingToday ?? 0

  // 3. 请求体：首期只支持蓝图生成
  let body: unknown = null
  try {
    body = await req.json()
  } catch {
    return errorResponse('invalid_input', '请求体必须是合法 JSON', 400, remainingToday)
  }

  const request = isRecord(body) ? body : {}
  if (request.action !== 'blueprint') {
    return errorResponse(
      'invalid_input',
      '请求缺少有效的 action（blueprint）',
      400,
      remainingToday,
    )
  }

  // 4. 读取并校验备考目标（用户 ID 在数据层再校验一次）
  const { data: goal, error: goalError } = await supabase
    .from('study_goals')
    .select('user_id, exam_date, target_band, daily_minutes, weak_subjects')
    .eq('user_id', userId)
    .maybeSingle<StudyGoalRow>()

  if (goalError) {
    console.error('读取备考目标失败：', goalError.message)
    return errorResponse('upstream_error', '读取备考目标失败，请稍后重试', 500, remainingToday)
  }

  if (!goal || goal.user_id !== userId) {
    return errorResponse('invalid_input', '请先保存备考目标再生成蓝图', 400, remainingToday)
  }

  const targetBand = Number(goal.target_band)
  const dailyMinutes = Number(goal.daily_minutes)
  const weakSubjects = Array.isArray(goal.weak_subjects)
    ? goal.weak_subjects.filter(isSubjectId)
    : []

  if (
    !Number.isFinite(targetBand) ||
    targetBand < 4 ||
    targetBand > 9 ||
    !Number.isInteger(dailyMinutes) ||
    dailyMinutes < 15 ||
    dailyMinutes > 600
  ) {
    return errorResponse(
      'invalid_input',
      '备考目标数据有误，请重新保存目标',
      400,
      remainingToday,
    )
  }

  // 5. 日期骨架由代码算，AI 只填阶段与每周主题
  const skeleton = buildPlanSkeleton(goal.exam_date)
  if (!skeleton) {
    return errorResponse('invalid_input', '考试日期需晚于今天', 400, remainingToday)
  }

  // 6. 题集数量只作参考，查询失败按 0 处理，不阻塞生成
  const subjectSetCounts: Record<string, number> = {}
  await Promise.all(
    SUBJECT_IDS.map(async (subject) => {
      const { count, error } = await supabase
        .from('question_sets')
        .select('id', { count: 'exact', head: true })
        .eq('subject', subject)

      if (error) {
        console.error(`读取 ${subject} 题集数量失败：`, error.message)
        subjectSetCounts[subject] = 0
        return
      }
      subjectSetCounts[subject] = count ?? 0
    }),
  )

  // 7. 调用 DeepSeek：15 秒服务端中断，失败不写 ai_usage
  const outcome = await callDeepSeek(
    PLAN_SYSTEM_PROMPT,
    buildBlueprintUserPrompt({
      examDate: goal.exam_date,
      daysLeft: skeleton.totalDays,
      totalWeeks: skeleton.totalWeeks,
      startMonday: skeleton.startMonday,
      targetBand,
      dailyMinutes,
      weakSubjects,
      subjectSetCounts,
    }),
    PLAN_MAX_TOKENS,
    PLAN_TIMEOUT_MS,
  )

  if (!outcome.ok) {
    if (outcome.reason === 'config') {
      return errorResponse('upstream_error', '服务配置缺失，请联系管理员', 500, remainingToday)
    }
    if (outcome.reason === 'timeout') {
      return errorResponse('upstream_error', '生成超时，可重试', 504, remainingToday)
    }
    return errorResponse('upstream_error', '生成失败，请稍后重试', 502, remainingToday)
  }

  const { result } = outcome
  const blueprint = parseBlueprint(parseJsonObject(result.content), skeleton.totalWeeks)
  if (!blueprint) {
    console.error('DeepSeek 返回内容不符合备考蓝图结构')
    return errorResponse('upstream_error', '生成失败，请稍后重试', 502, remainingToday)
  }

  // 8. 结构校验通过后才扣次；预览本身不写蓝图表
  const usageError = await recordAiUsage(supabase, {
    userId,
    kind: 'planning',
    tokensIn: result.tokensIn,
    tokensOut: result.tokensOut,
    costCny: computeCostCny(result.tokensIn, result.tokensOut),
    model: result.model,
  })

  if (usageError) {
    return errorResponse(
      'upstream_error',
      '生成结果保存失败，请稍后重试',
      500,
      remainingToday,
    )
  }

  return jsonResponse({
    ok: true,
    blueprint,
    remainingToday: Math.max(0, remainingToday - 1),
  })
})
