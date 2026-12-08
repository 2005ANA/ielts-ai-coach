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
import {
  buildPlanSkeleton,
  fromEpochDay,
  parseBlueprint,
  toEpochDay,
  utc8TodayEpochDay,
  utc8Weekday,
} from './blueprint.ts'
import { buildBlueprintUserPrompt, PLAN_SYSTEM_PROMPT } from './prompts.ts'
import {
  buildWeekUserPrompt,
  isSubjectId,
  isWeekTaskType,
  parseWeekPlan,
  SUBJECT_IDS,
  WEEK_SYSTEM_PROMPT,
  type CatalogEntry,
} from './week.ts'

const PLAN_MAX_TOKENS = 2000
// 服务端 15 秒中断 DeepSeek 请求；客户端 20 秒只是兜底。
const PLAN_TIMEOUT_MS = 15_000
// 第 1 周任务较多，给 30 秒；客户端 35 秒兜底。
const WEEK_MAX_TOKENS = 3000
const WEEK_TIMEOUT_MS = 30_000
// 每类题集只把前 40 条交给 AI，避免提示词过长
const CATALOG_LIMIT_PER_SUBJECT = 40

const PLAN_EXPIRED_MESSAGE = '计划已过期，请重新生成蓝图'
const WEEKEND_CONFIRM_MESSAGE = '周五至周日确认暂未开放，请在周一至周四确认蓝图'
const WEEK_FAILURE_MESSAGE = '生成第 1 周失败，请稍后重试'
const WEEK_MISSING_MESSAGE = '第 1 周内容不完整，请重新生成蓝图'
const CONFIRM_SAVE_FAILURE_MESSAGE = '保存备考计划失败，请稍后重试'

interface StudyGoalRow {
  user_id: string
  exam_date: string
  target_band: number | string
  daily_minutes: number
  weak_subjects: string[] | null
}

interface QuestionSetCatalogRow {
  id: string
  subject: string
  title: string | null
  type_label: string | null
  difficulty: string | null
  duration_min: number | null
}

interface SavedTaskRow {
  id: string
  date: string
  title: string
  type: string
  durationMinutes: number
  setId: string | null
  setTitle: string | null
}

interface SavedPlan {
  versionId: string
  version: number
  undoDeadline: string | null
  tasks: SavedTaskRow[]
}

const isNullableString = (value: unknown): value is string | null =>
  value === null || typeof value === 'string'

/** 严格校验 RPC 返回，避免把半截数据交给前端。 */
const parseSavedPlan = (value: unknown): SavedPlan | null => {
  if (!isRecord(value)) return null
  if (typeof value.versionId !== 'string') return null
  if (
    typeof value.version !== 'number' ||
    !Number.isInteger(value.version) ||
    value.version <= 0
  ) {
    return null
  }
  if (!isNullableString(value.undoDeadline)) return null
  if (!Array.isArray(value.tasks) || value.tasks.length === 0) return null

  const tasks: SavedTaskRow[] = []
  for (const item of value.tasks) {
    if (!isRecord(item)) return null
    if (
      typeof item.id !== 'string' ||
      typeof item.date !== 'string' ||
      typeof item.title !== 'string' ||
      !isWeekTaskType(item.type) ||
      typeof item.durationMinutes !== 'number' ||
      !Number.isInteger(item.durationMinutes) ||
      item.durationMinutes <= 0 ||
      !isNullableString(item.setId) ||
      !isNullableString(item.setTitle)
    ) {
      return null
    }
    tasks.push({
      id: item.id,
      date: item.date,
      title: item.title,
      type: item.type,
      durationMinutes: item.durationMinutes,
      setId: item.setId,
      setTitle: item.setTitle,
    })
  }

  return {
    versionId: value.versionId,
    version: value.version,
    undoDeadline: value.undoDeadline,
    tasks,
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

  // 3. 请求体：blueprint = 生成预览；confirm = 确认并生成第 1 周
  let body: unknown = null
  try {
    body = await req.json()
  } catch {
    return errorResponse('invalid_input', '请求体必须是合法 JSON', 400, remainingToday)
  }

  const request = isRecord(body) ? body : {}
  if (request.action !== 'blueprint' && request.action !== 'confirm') {
    return errorResponse(
      'invalid_input',
      '请求缺少有效的 action（blueprint / confirm）',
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

  // 5. 日期骨架由代码算，AI 只填内容
  const skeleton = buildPlanSkeleton(goal.exam_date)
  const examEpoch = toEpochDay(goal.exam_date)

  if (request.action === 'blueprint') {
    if (!skeleton || examEpoch === null) {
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
      examDate: goal.exam_date,
      startMonday: skeleton.startMonday,
      remainingToday: Math.max(0, remainingToday - 1),
    })
  }

  // ===== confirm：确认蓝图并生成第 1 周 =====
  if (!skeleton || examEpoch === null) {
    return errorResponse(
      'invalid_input',
      PLAN_EXPIRED_MESSAGE,
      400,
      remainingToday,
      'plan_expired',
    )
  }

  const { examDate: previewExamDate, startMonday: previewStartMonday, blueprint: rawBlueprint } =
    request

  if (
    typeof previewExamDate !== 'string' ||
    typeof previewStartMonday !== 'string' ||
    !isRecord(rawBlueprint)
  ) {
    return errorResponse(
      'invalid_input',
      '确认请求缺少蓝图信息，请重新生成蓝图',
      400,
      remainingToday,
    )
  }

  // 预览按生成当天的日期算周数；确认时目标或周骨架变了就作废，避免用旧骨架落库
  if (previewExamDate !== goal.exam_date || previewStartMonday !== skeleton.startMonday) {
    return errorResponse(
      'invalid_input',
      PLAN_EXPIRED_MESSAGE,
      400,
      remainingToday,
      'plan_expired',
    )
  }

  const blueprint = parseBlueprint(rawBlueprint, skeleton.totalWeeks)
  if (!blueprint) {
    return errorResponse('invalid_input', '蓝图内容不合法，请重新生成蓝图', 400, remainingToday)
  }

  // 周五至周日确认的分支留给票 04，本票只处理周一至周四
  const weekday = utc8Weekday()
  if (weekday === 0 || weekday === 5 || weekday === 6) {
    return errorResponse(
      'invalid_input',
      WEEKEND_CONFIRM_MESSAGE,
      400,
      remainingToday,
      'weekend_confirm',
    )
  }

  const startMondayEpoch = toEpochDay(skeleton.startMonday)
  if (startMondayEpoch === null) {
    return errorResponse(
      'invalid_input',
      PLAN_EXPIRED_MESSAGE,
      400,
      remainingToday,
      'plan_expired',
    )
  }

  const todayEpoch = utc8TodayEpochDay()
  const firstAllowedEpoch = Math.max(startMondayEpoch, todayEpoch)
  const weekEndEpoch = Math.min(startMondayEpoch + 6, examEpoch - 1)
  if (weekEndEpoch < firstAllowedEpoch) {
    return errorResponse(
      'invalid_input',
      PLAN_EXPIRED_MESSAGE,
      400,
      remainingToday,
      'plan_expired',
    )
  }

  const weekStartISO = fromEpochDay(startMondayEpoch)
  const weekEndISO = fromEpochDay(weekEndEpoch)
  const firstAllowedDay = firstAllowedEpoch - startMondayEpoch + 1
  const maxDay = weekEndEpoch - startMondayEpoch + 1

  const firstWeek = blueprint.weeks.find((week) => week.week === 1)
  if (!firstWeek) {
    return errorResponse('invalid_input', WEEK_MISSING_MESSAGE, 400, remainingToday)
  }

  // 题集目录：每类最多 40 条，只给 AI 文本字段，不暴露音频
  const catalog = new Map<string, CatalogEntry>()
  await Promise.all(
    SUBJECT_IDS.map(async (subject) => {
      const { data, error } = await supabase
        .from('question_sets')
        .select('id, subject, title, type_label, difficulty, duration_min')
        .eq('subject', subject)
        .order('title')
        .limit(CATALOG_LIMIT_PER_SUBJECT)
        .returns<QuestionSetCatalogRow[]>()

      if (error) {
        console.error(`读取 ${subject} 题集目录失败：`, error.message)
        return
      }

      for (const row of data ?? []) {
        if (typeof row.id !== 'string' || !isSubjectId(row.subject)) continue
        catalog.set(row.id, {
          id: row.id,
          subject: row.subject,
          title: typeof row.title === 'string' && row.title.trim() ? row.title : '练习',
          typeLabel:
            typeof row.type_label === 'string' && row.type_label.trim()
              ? row.type_label
              : '练习',
          difficulty:
            typeof row.difficulty === 'string' && row.difficulty.trim()
              ? row.difficulty
              : 'medium',
          durationMin: typeof row.duration_min === 'number' ? row.duration_min : 0,
        })
      }
    }),
  )

  const outcome = await callDeepSeek(
    WEEK_SYSTEM_PROMPT,
    buildWeekUserPrompt({
      weekNo: 1,
      theme: firstWeek.theme,
      weekStart: weekStartISO,
      weekEnd: weekEndISO,
      firstAllowedDay,
      maxDay,
      targetBand,
      dailyMinutes,
      weakSubjects,
      catalog: [...catalog.values()],
    }),
    WEEK_MAX_TOKENS,
    WEEK_TIMEOUT_MS,
  )

  if (!outcome.ok) {
    if (outcome.reason === 'config') {
      return errorResponse('upstream_error', '服务配置缺失，请联系管理员', 500, remainingToday)
    }
    if (outcome.reason === 'timeout') {
      return errorResponse('upstream_error', '生成超时，可重试', 504, remainingToday)
    }
    return errorResponse('upstream_error', WEEK_FAILURE_MESSAGE, 502, remainingToday)
  }

  const { result } = outcome
  const parsedWeek = parseWeekPlan(parseJsonObject(result.content), {
    weekStartEpoch: startMondayEpoch,
    weekEndEpoch,
    firstAllowedEpoch,
    dailyMinutes,
    catalog,
  })

  if (!parsedWeek) {
    console.error('DeepSeek 返回内容不符合第 1 周结构')
    return errorResponse('upstream_error', WEEK_FAILURE_MESSAGE, 502, remainingToday)
  }

  // 蓝图版本、第 1 周任务与 1 次 planning 用量在同一事务里写入
  const { data: saved, error: saveError } = await supabase.rpc('confirm_plan_version', {
    p_user_id: userId,
    p_goal_snapshot: {
      examDate: goal.exam_date,
      targetBand,
      dailyMinutes,
      weakSubjects,
    },
    p_blueprint: blueprint,
    p_week_start: weekStartISO,
    p_week_end: weekEndISO,
    p_week_no: 1,
    p_theme: firstWeek.theme,
    p_focus: parsedWeek.focus,
    p_tasks: parsedWeek.tasks.map((task) => ({
      plan_date: task.planDate,
      title: task.title,
      type: task.type,
      duration_minutes: task.durationMinutes,
      set_id: task.setId,
      set_title: task.setTitle,
      set_subject: task.setSubject,
      sort_order: task.sortOrder,
    })),
    p_tokens_in: result.tokensIn,
    p_tokens_out: result.tokensOut,
    p_cost_cny: computeCostCny(result.tokensIn, result.tokensOut),
    p_model: result.model,
  })

  if (saveError) {
    console.error('保存备考计划失败：', saveError.message)
    return errorResponse('upstream_error', CONFIRM_SAVE_FAILURE_MESSAGE, 500, remainingToday)
  }

  const savedPlan = parseSavedPlan(saved)
  if (!savedPlan) {
    console.error('confirm_plan_version 返回结构不合法')
    return errorResponse('upstream_error', CONFIRM_SAVE_FAILURE_MESSAGE, 500, remainingToday)
  }

  return jsonResponse({
    ok: true,
    version: {
      id: savedPlan.versionId,
      version: savedPlan.version,
      undoDeadline: savedPlan.undoDeadline,
    },
    week: {
      weekNo: 1,
      weekStart: weekStartISO,
      weekEnd: weekEndISO,
      theme: firstWeek.theme,
      focus: parsedWeek.focus,
      tasks: savedPlan.tasks,
    },
    remainingToday: Math.max(0, remainingToday - 1),
  })
})
