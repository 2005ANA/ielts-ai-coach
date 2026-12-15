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
  type Blueprint,
} from './blueprint.ts'
import { buildBlueprintUserPrompt, PLAN_SYSTEM_PROMPT } from './prompts.ts'
import {
  loadPlanMaterials,
  type PlannedReferenceMaterial,
  type PlanMaterialSelection,
} from './materials.ts'
import { loadPlanningProfile, type PlanningProfile } from './profile.ts'
import {
  buildWeekUserPrompt,
  isSubjectId,
  isWeekTaskType,
  parseWeekPlan,
  SUBJECT_IDS,
  WEEK_SYSTEM_PROMPT,
  type CatalogEntry,
  type ParsedWeekTask,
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
const WEEK_FAILURE_MESSAGE = '生成第 1 周失败，请稍后重试'
const WEEK_MISSING_MESSAGE = '第 1 周内容不完整，请重新生成蓝图'
const CONFIRM_SAVE_FAILURE_MESSAGE = '保存备考计划失败，请稍后重试'
const WEEK_NOT_CONFIRMED_MESSAGE = '请先确认蓝图再生成第 1 周'

type PlanWeekStatus = 'pending' | 'ready'
type PlanWeekPendingReason = 'weekend' | 'quota'

interface StudyGoalRow {
  user_id: string
  exam_date: string
  target_band: number | string
  daily_minutes: number
  weak_subjects: string[] | null
}

interface GoalProfileRow {
  current_level?: string | null
  mock_band?: number | string | null
  subject_self_ratings?: unknown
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
  status: PlanWeekStatus
  pendingReason: PlanWeekPendingReason | null
  tasks: SavedTaskRow[]
}

interface PlanVersionSnapshotRow {
  id: string
  user_id: string
  version: number
  undo_deadline: string | null
  goal_snapshot: unknown
  blueprint: unknown
}

interface PlanWeekSnapshotRow {
  id: string
  user_id: string
  week_no: number
  week_start: string
  week_end: string
  theme: string
  focus: unknown
  status: string
  pending_reason: string | null
}

interface PlanTaskSnapshotRow {
  id: string
  user_id: string
  plan_date: string
  title: string
  type: string
  duration_minutes: number
  set_id: string | null
  set_title: string | null
}

interface PlanVersionPayload {
  id: string
  version: number
  undoDeadline: string | null
}

interface WeekSnapshot {
  id: string
  weekNo: number
  weekStart: string
  weekEnd: string
  theme: string
  focus: string[]
  status: PlanWeekStatus
  pendingReason: PlanWeekPendingReason | null
  tasks: SavedTaskRow[]
}

interface CurrentPlanSnapshot {
  version: PlanVersionPayload
  blueprint: unknown
  goalSnapshot: unknown
  week: WeekSnapshot | null
}

const isNullableString = (value: unknown): value is string | null =>
  value === null || typeof value === 'string'

const isWeekStatus = (value: unknown): value is PlanWeekStatus =>
  value === 'pending' || value === 'ready'

const isPendingReason = (value: unknown): value is PlanWeekPendingReason =>
  value === 'weekend' || value === 'quota'

const parseSavedTasks = (value: unknown): SavedTaskRow[] | null => {
  if (!Array.isArray(value)) return null

  const tasks: SavedTaskRow[] = []
  for (const item of value) {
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
  return tasks
}

/**
 * 严格校验 RPC 返回，避免把半截数据交给前端。
 * pending 周没有任务；ready 周必须有任务。confirm_plan_version 不带状态，按 ready 处理。
 */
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

  const status = value.status === undefined ? 'ready' : value.status
  if (!isWeekStatus(status)) return null

  const rawPending = value.pendingReason
  const pendingReason = rawPending === undefined || rawPending === null ? null : rawPending
  if (pendingReason !== null && !isPendingReason(pendingReason)) return null
  if (status === 'pending' && pendingReason === null) return null
  if (status === 'ready' && pendingReason !== null) return null

  const tasks = parseSavedTasks(value.tasks)
  if (!tasks) return null
  if (status === 'pending' && tasks.length > 0) return null
  if (status === 'ready' && tasks.length === 0) return null

  return {
    versionId: value.versionId,
    version: value.version,
    undoDeadline: value.undoDeadline,
    status,
    pendingReason,
    tasks,
  }
}

/** 键排序后的稳定序列化，用于比较 jsonb 内容而不受键顺序影响。 */
const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (isRecord(value)) {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/**
 * 日期分支需要可注入的 now 做模拟测试；开关默认关闭，生产环境永远用真实时间。
 * 只有显式设置 ALLOW_PLANNER_NOW_OVERRIDE=true 时才接受请求体里的 now。
 */
const resolveNow = (raw: unknown): Date => {
  if (Deno.env.get('ALLOW_PLANNER_NOW_OVERRIDE') === 'true' && typeof raw === 'string') {
    const parsed = new Date(raw)
    if (!Number.isNaN(parsed.getTime())) return parsed
  }
  return new Date()
}

const toWeekPayload = (week: {
  weekStart: string
  weekEnd: string
  theme: string
  focus: string[]
  status: PlanWeekStatus
  pendingReason: PlanWeekPendingReason | null
  tasks: SavedTaskRow[]
}) => ({
  weekNo: 1,
  weekStart: week.weekStart,
  weekEnd: week.weekEnd,
  theme: week.theme,
  focus: week.focus,
  status: week.status,
  pendingReason: week.pendingReason,
  tasks: week.tasks,
})

const toGoalSnapshot = (
  examDate: string,
  targetBand: number,
  dailyMinutes: number,
  weakSubjects: string[],
) => ({
  examDate,
  targetBand,
  dailyMinutes,
  weakSubjects: [...weakSubjects].sort(),
})

/** 读取本人当前蓝图版本、第 1 周与任务；RLS 之外再按 user_id 过滤一次。 */
const loadCurrentPlanSnapshot = async (
  supabase: ReturnType<typeof createClient>,
  userId: string,
): Promise<CurrentPlanSnapshot | null> => {
  const { data: versionRow, error: versionError } = await supabase
    .from('plan_versions')
    .select('id, user_id, version, undo_deadline, goal_snapshot, blueprint')
    .eq('user_id', userId)
    .eq('is_current', true)
    .maybeSingle<PlanVersionSnapshotRow>()

  if (versionError) {
    console.error('读取当前蓝图版本失败：', versionError.message)
    throw new Error('读取当前蓝图版本失败')
  }

  if (!versionRow || versionRow.user_id !== userId) return null

  const version: PlanVersionPayload = {
    id: versionRow.id,
    version: versionRow.version,
    undoDeadline: versionRow.undo_deadline,
  }

  const { data: weekRow, error: weekError } = await supabase
    .from('plan_weeks')
    .select('id, user_id, week_no, week_start, week_end, theme, focus, status, pending_reason')
    .eq('version_id', versionRow.id)
    .eq('week_no', 1)
    .maybeSingle<PlanWeekSnapshotRow>()

  if (weekError) {
    console.error('读取第 1 周失败：', weekError.message)
    throw new Error('读取第 1 周失败')
  }

  if (!weekRow || weekRow.user_id !== userId) {
    return { version, blueprint: versionRow.blueprint, goalSnapshot: versionRow.goal_snapshot, week: null }
  }

  if (!isWeekStatus(weekRow.status)) return null

  const pendingReason: PlanWeekPendingReason | null =
    weekRow.status === 'pending' && isPendingReason(weekRow.pending_reason)
      ? weekRow.pending_reason
      : null
  if (weekRow.status === 'pending' && pendingReason === null) return null

  const focus = Array.isArray(weekRow.focus)
    ? weekRow.focus.filter((line): line is string => typeof line === 'string')
    : []

  let tasks: SavedTaskRow[] = []
  if (weekRow.status === 'ready') {
    const { data: taskRows, error: taskError } = await supabase
      .from('plan_tasks')
      .select('id, user_id, plan_date, title, type, duration_minutes, set_id, set_title')
      .eq('week_id', weekRow.id)
      .order('plan_date')
      .order('sort_order')
      .returns<PlanTaskSnapshotRow[]>()

    if (taskError) {
      console.error('读取第 1 周任务失败：', taskError.message)
      throw new Error('读取第 1 周任务失败')
    }

    tasks = []
    for (const row of taskRows ?? []) {
      if (row.user_id !== userId) continue
      if (!isWeekTaskType(row.type)) continue
      tasks.push({
        id: row.id,
        date: row.plan_date,
        title: row.title,
        type: row.type,
        durationMinutes: row.duration_minutes,
        setId: row.set_id,
        setTitle: row.set_title,
      })
    }
  }

  return {
    version,
    blueprint: versionRow.blueprint,
    goalSnapshot: versionRow.goal_snapshot,
    week: {
      id: weekRow.id,
      weekNo: weekRow.week_no,
      weekStart: weekRow.week_start,
      weekEnd: weekRow.week_end,
      theme: weekRow.theme,
      focus,
      status: weekRow.status,
      pendingReason,
      tasks,
    },
  }
}

const loadCatalog = async (
  supabase: ReturnType<typeof createClient>,
): Promise<Map<string, CatalogEntry>> => {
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
  return catalog
}

const toTaskPayload = (task: ParsedWeekTask) => ({
  plan_date: task.planDate,
  title: task.title,
  type: task.type,
  duration_minutes: task.durationMinutes,
  set_id: task.setId,
  set_title: task.setTitle,
  set_subject: task.setSubject,
  sort_order: task.sortOrder,
})

/** 只回传纳入份数、字数与被截断资料 ID，供前端核对；不泄露正文与标题。 */
const toMaterialUsage = (selection: PlanMaterialSelection) => ({
  includedCount: selection.includedCount,
  includedChars: selection.includedChars,
  truncatedIds: selection.truncatedIds,
})

interface GenerateWeekParams {
  supabase: ReturnType<typeof createClient>
  weekNo: number
  theme: string
  weekStartEpoch: number
  weekEndEpoch: number
  firstAllowedEpoch: number
  targetBand: number
  dailyMinutes: number
  weakSubjects: string[]
  existingCatalog?: Map<string, CatalogEntry>
  referenceMaterials: PlannedReferenceMaterial[]
  profile: PlanningProfile
}

type GenerateWeekOutcome =
  | {
      ok: true
      focus: string[]
      tasks: ParsedWeekTask[]
      tokensIn: number
      tokensOut: number
      model: string
    }
  | { ok: false; response: Response }

/** 调 DeepSeek 生成一周内容并做结构校验与裁剪；失败时不写库、不扣次。 */
const generateWeek = async (
  params: GenerateWeekParams,
  remainingToday: number,
): Promise<GenerateWeekOutcome> => {
  const catalog = params.existingCatalog ?? (await loadCatalog(params.supabase))
  const weekStartISO = fromEpochDay(params.weekStartEpoch)
  const weekEndISO = fromEpochDay(params.weekEndEpoch)
  const firstAllowedDay = params.firstAllowedEpoch - params.weekStartEpoch + 1
  const maxDay = params.weekEndEpoch - params.weekStartEpoch + 1

  const outcome = await callDeepSeek(
    WEEK_SYSTEM_PROMPT,
    buildWeekUserPrompt({
      weekNo: params.weekNo,
      theme: params.theme,
      weekStart: weekStartISO,
      weekEnd: weekEndISO,
      firstAllowedDay,
      maxDay,
      targetBand: params.targetBand,
      dailyMinutes: params.dailyMinutes,
      weakSubjects: params.weakSubjects.filter(isSubjectId),
      catalog: [...catalog.values()],
      referenceMaterials: params.referenceMaterials,
      profile: params.profile,
    }),
    WEEK_MAX_TOKENS,
    WEEK_TIMEOUT_MS,
  )

  if (!outcome.ok) {
    if (outcome.reason === 'config') {
      return {
        ok: false,
        response: errorResponse(
          'upstream_error',
          '服务配置缺失，请联系管理员',
          500,
          remainingToday,
        ),
      }
    }
    if (outcome.reason === 'timeout') {
      return {
        ok: false,
        response: errorResponse('upstream_error', '生成超时，可重试', 504, remainingToday),
      }
    }
    return {
      ok: false,
      response: errorResponse('upstream_error', WEEK_FAILURE_MESSAGE, 502, remainingToday),
    }
  }

  const { result } = outcome
  const parsed = parseWeekPlan(parseJsonObject(result.content), {
    weekStartEpoch: params.weekStartEpoch,
    weekEndEpoch: params.weekEndEpoch,
    firstAllowedEpoch: params.firstAllowedEpoch,
    dailyMinutes: params.dailyMinutes,
    catalog,
  })

  if (!parsed) {
    console.error('DeepSeek 返回内容不符合第 1 周结构')
    return {
      ok: false,
      response: errorResponse('upstream_error', WEEK_FAILURE_MESSAGE, 502, remainingToday),
    }
  }

  return {
    ok: true,
    focus: parsed.focus,
    tasks: parsed.tasks,
    tokensIn: result.tokensIn,
    tokensOut: result.tokensOut,
    model: result.model,
  }
}

const planExpiredResponse = (remainingToday: number) =>
  errorResponse(
    'invalid_input',
    PLAN_EXPIRED_MESSAGE,
    400,
    remainingToday,
    'plan_expired',
  )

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

  // 2. 请求体：blueprint = 生成预览；confirm = 确认并生成第 1 周；week = 补生成第 1 周
  let body: unknown = null
  try {
    body = await req.json()
  } catch {
    return errorResponse('invalid_input', '请求体必须是合法 JSON', 400)
  }

  const request = isRecord(body) ? body : {}
  if (
    request.action !== 'blueprint' &&
    request.action !== 'confirm' &&
    request.action !== 'week'
  ) {
    return errorResponse(
      'invalid_input',
      '请求缺少有效的 action（blueprint / confirm / week）',
      400,
    )
  }

  // 3. 额度：与写作、口语共用每日 5 次池子，月预算全站共享
  const now = resolveNow(request.now)
  const quotaState = await readAiQuota(supabase, userId, now)
  const quotaResponse = quotaErrorResponse(quotaState)
  if (quotaResponse) return quotaResponse

  const quota = quotaState.status === 'ok' ? quotaState.quota : null
  const remainingToday = quota?.remainingToday ?? 0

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

  // 5. 当前水平与做题画像：新列单独查询，迁移未执行或读取失败按未填写处理；
  //    做题记录读取失败降级为空记录，不影响生成。
  const { data: goalProfileRow, error: goalProfileError } = await supabase
    .from('study_goals')
    .select('current_level, mock_band, subject_self_ratings')
    .eq('user_id', userId)
    .maybeSingle<GoalProfileRow>()
  if (goalProfileError) {
    console.error('读取当前水平资料失败（按未填写处理）：', goalProfileError.message)
  }
  const planningProfile = await loadPlanningProfile(supabase, userId, {
    weakSubjects,
    currentLevel: goalProfileRow?.current_level ?? null,
    mockBand: goalProfileRow?.mock_band ?? null,
    subjectSelfRatings: goalProfileRow?.subject_self_ratings ?? null,
  })

  // 6. 用户勾选的规划资料：只带 ID，服务端按登录用户重读正文并裁剪。
  //    他人 ID、已删除 ID、非 guide|mistake 类型都忽略；无 ID 或读取失败按「不使用资料」继续。
  const materialSelection = await loadPlanMaterials(supabase, userId, request.materialIds)

  // 7. 日期骨架由代码算，AI 只填内容
  const skeleton = buildPlanSkeleton(goal.exam_date, now)
  const examEpoch = toEpochDay(goal.exam_date)

  if (request.action === 'blueprint') {
    if (!skeleton || examEpoch === null) {
      return errorResponse('invalid_input', '考试日期需晚于今天', 400, remainingToday)
    }

    // 8. 题集数量只作参考，查询失败按 0 处理，不阻塞生成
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

    // 9. 调用 DeepSeek：15 秒服务端中断，失败不写 ai_usage
    const outcome = await callDeepSeek(
      PLAN_SYSTEM_PROMPT,
      buildBlueprintUserPrompt({
        examDate: goal.exam_date,
        daysLeft: skeleton.totalDays,
        totalWeeks: skeleton.totalWeeks,
        startMonday: skeleton.startMonday,
        targetBand,
        dailyMinutes,
        weakSubjects: planningProfile.effectiveWeakSubjects,
        subjectSetCounts,
        referenceMaterials: materialSelection.entries,
        profile: planningProfile,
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

    // 10. 结构校验通过后才扣次；预览本身不写蓝图表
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
      materialUsage: toMaterialUsage(materialSelection),
    })
  }

  if (!skeleton || examEpoch === null) {
    return planExpiredResponse(remainingToday)
  }

  const todayEpoch = utc8TodayEpochDay(now)
  const startMondayEpoch = toEpochDay(skeleton.startMonday)
  if (startMondayEpoch === null) {
    return planExpiredResponse(remainingToday)
  }

  // 第 1 周 = 蓝图起始周，最后一周在考试前一天截止
  const weekEndEpoch = Math.min(startMondayEpoch + 6, examEpoch - 1)
  if (weekEndEpoch < startMondayEpoch) {
    return planExpiredResponse(remainingToday)
  }

  const weekStartISO = fromEpochDay(startMondayEpoch)
  const weekEndISO = fromEpochDay(weekEndEpoch)

  // ===== week：补生成待生成的第 1 周 =====
  if (request.action === 'week') {
    let snapshot: CurrentPlanSnapshot | null = null
    try {
      snapshot = await loadCurrentPlanSnapshot(supabase, userId)
    } catch {
      return errorResponse('upstream_error', WEEK_FAILURE_MESSAGE, 500, remainingToday)
    }

    const week = snapshot?.week
    if (!snapshot || !week) {
      return errorResponse('invalid_input', WEEK_NOT_CONFIRMED_MESSAGE, 400, remainingToday)
    }

    // 幂等：已经生成过的周直接回读，不调 AI、不扣次、不重复落库
    if (week.status === 'ready') {
      return jsonResponse({
        ok: true,
        version: snapshot.version,
        week: toWeekPayload(week),
        remainingToday,
      })
    }

    const storedStartEpoch = toEpochDay(week.weekStart)
    const storedEndEpoch = toEpochDay(week.weekEnd)
    if (storedStartEpoch === null || storedEndEpoch === null) {
      return planExpiredResponse(remainingToday)
    }

    // 确认后考试日期被改早，或整周可用日已过，都不再用这份待生成记录
    if (storedEndEpoch > examEpoch - 1) {
      return planExpiredResponse(remainingToday)
    }
    const firstAllowedEpoch = Math.max(storedStartEpoch, todayEpoch)
    if (firstAllowedEpoch > storedEndEpoch) {
      return planExpiredResponse(remainingToday)
    }

    const generated = await generateWeek(
      {
        supabase,
        weekNo: week.weekNo,
        theme: week.theme,
        weekStartEpoch: storedStartEpoch,
        weekEndEpoch: storedEndEpoch,
        firstAllowedEpoch,
        targetBand,
        dailyMinutes,
        weakSubjects: planningProfile.effectiveWeakSubjects,
        referenceMaterials: materialSelection.entries,
        profile: planningProfile,
      },
      remainingToday,
    )

    if (!generated.ok) return generated.response

    const { data: savedWeek, error: saveWeekError } = await supabase.rpc('save_plan_week', {
      p_user_id: userId,
      p_week_no: week.weekNo,
      p_focus: generated.focus,
      p_tasks: generated.tasks.map(toTaskPayload),
      p_tokens_in: generated.tokensIn,
      p_tokens_out: generated.tokensOut,
      p_cost_cny: computeCostCny(generated.tokensIn, generated.tokensOut),
      p_model: generated.model,
    })

    if (saveWeekError) {
      console.error('保存第 1 周失败：', saveWeekError.message)
      return errorResponse('upstream_error', WEEK_FAILURE_MESSAGE, 500, remainingToday)
    }

    const savedPlan = parseSavedPlan(savedWeek)
    if (!savedPlan || savedPlan.status !== 'ready') {
      console.error('save_plan_week 返回结构不合法')
      return errorResponse('upstream_error', WEEK_FAILURE_MESSAGE, 500, remainingToday)
    }

    return jsonResponse({
      ok: true,
      version: {
        id: savedPlan.versionId,
        version: savedPlan.version,
        undoDeadline: savedPlan.undoDeadline,
      },
      week: toWeekPayload({
        weekStart: week.weekStart,
        weekEnd: week.weekEnd,
        theme: week.theme,
        focus: generated.focus,
        status: 'ready',
        pendingReason: null,
        tasks: savedPlan.tasks,
      }),
      remainingToday: Math.max(0, remainingToday - 1),
      materialUsage: toMaterialUsage(materialSelection),
    })
  }

  // ===== confirm：确认蓝图并生成第 1 周 =====
  const {
    examDate: previewExamDate,
    startMonday: previewStartMonday,
    blueprint: rawBlueprint,
  } = request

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
    return planExpiredResponse(remainingToday)
  }

  const blueprint: Blueprint | null = parseBlueprint(rawBlueprint, skeleton.totalWeeks)
  if (!blueprint) {
    return errorResponse('invalid_input', '蓝图内容不合法，请重新生成蓝图', 400, remainingToday)
  }

  const firstWeek = blueprint.weeks.find((week) => week.week === 1)
  if (!firstWeek) {
    return errorResponse('invalid_input', WEEK_MISSING_MESSAGE, 400, remainingToday)
  }

  const goalSnapshot = toGoalSnapshot(
    goal.exam_date,
    targetBand,
    dailyMinutes,
    weakSubjects,
  )

  // 幂等：同一份蓝图、同一份目标、同一周范围已经确认过，直接回读，不建新版本、不扣次。
  try {
    const existing = await loadCurrentPlanSnapshot(supabase, userId)
    const existingWeek = existing?.week
    if (
      existing &&
      existingWeek &&
      existingWeek.weekStart === weekStartISO &&
      existingWeek.weekEnd === weekEndISO &&
      stableStringify(existing.blueprint) === stableStringify(blueprint) &&
      stableStringify(existing.goalSnapshot) === stableStringify(goalSnapshot)
    ) {
      return jsonResponse({
        ok: true,
        version: existing.version,
        week: toWeekPayload(existingWeek),
        remainingToday,
      })
    }
  } catch {
    return errorResponse('upstream_error', CONFIRM_SAVE_FAILURE_MESSAGE, 500, remainingToday)
  }

  const savePending = async (pendingReason: PlanWeekPendingReason) => {
    const { data: saved, error: saveError } = await supabase.rpc('confirm_plan_pending', {
      p_user_id: userId,
      p_goal_snapshot: goalSnapshot,
      p_blueprint: blueprint,
      p_week_start: weekStartISO,
      p_week_end: weekEndISO,
      p_week_no: 1,
      p_theme: firstWeek.theme,
      p_pending_reason: pendingReason,
    })

    if (saveError) {
      console.error('保存待生成蓝图失败：', saveError.message)
      return errorResponse('upstream_error', CONFIRM_SAVE_FAILURE_MESSAGE, 500, remainingToday)
    }

    const savedPlan = parseSavedPlan(saved)
    if (!savedPlan || savedPlan.status !== 'pending' || savedPlan.pendingReason === null) {
      console.error('confirm_plan_pending 返回结构不合法')
      return errorResponse('upstream_error', CONFIRM_SAVE_FAILURE_MESSAGE, 500, remainingToday)
    }

    return jsonResponse({
      ok: true,
      version: {
        id: savedPlan.versionId,
        version: savedPlan.version,
        undoDeadline: savedPlan.undoDeadline,
      },
      week: toWeekPayload({
        weekStart: weekStartISO,
        weekEnd: weekEndISO,
        theme: firstWeek.theme,
        focus: [],
        status: 'pending',
        pendingReason: savedPlan.pendingReason,
        tasks: [],
      }),
      remainingToday,
    })
  }

  // 周五至周日确认：本周不生成、不落库任务，第 1 周从下周一开始，标记待生成
  const weekday = utc8Weekday(now)
  if (weekday === 0 || weekday === 5 || weekday === 6) {
    return savePending('weekend')
  }

  // 周一至周四：第 1 周从确认日开始；整周可用日已过说明预览过期
  const firstAllowedEpoch = Math.max(startMondayEpoch, todayEpoch)
  if (firstAllowedEpoch > weekEndEpoch) {
    return planExpiredResponse(remainingToday)
  }

  // 只剩 1 次额度：蓝图确认成功并生效，但本周生成不了，标记待生成，不调 AI、不扣次
  if (remainingToday <= 1) {
    return savePending('quota')
  }

  const generated = await generateWeek(
    {
      supabase,
      weekNo: 1,
      theme: firstWeek.theme,
      weekStartEpoch: startMondayEpoch,
      weekEndEpoch,
      firstAllowedEpoch,
      targetBand,
      dailyMinutes,
      weakSubjects: planningProfile.effectiveWeakSubjects,
      referenceMaterials: materialSelection.entries,
      profile: planningProfile,
    },
    remainingToday,
  )

  if (!generated.ok) return generated.response

  // 蓝图版本、第 1 周任务与 1 次 planning 用量在同一事务里写入
  const { data: saved, error: saveError } = await supabase.rpc('confirm_plan_version', {
    p_user_id: userId,
    p_goal_snapshot: goalSnapshot,
    p_blueprint: blueprint,
    p_week_start: weekStartISO,
    p_week_end: weekEndISO,
    p_week_no: 1,
    p_theme: firstWeek.theme,
    p_focus: generated.focus,
    p_tasks: generated.tasks.map(toTaskPayload),
    p_tokens_in: generated.tokensIn,
    p_tokens_out: generated.tokensOut,
    p_cost_cny: computeCostCny(generated.tokensIn, generated.tokensOut),
    p_model: generated.model,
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
    week: toWeekPayload({
      weekStart: weekStartISO,
      weekEnd: weekEndISO,
      theme: firstWeek.theme,
      focus: generated.focus,
      status: 'ready',
      pendingReason: null,
      tasks: savedPlan.tasks,
    }),
    remainingToday: Math.max(0, remainingToday - 1),
    materialUsage: toMaterialUsage(materialSelection),
  })
})
