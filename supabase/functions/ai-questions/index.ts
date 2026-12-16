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
  buildQuestionGenUserPrompt,
  QUESTION_GEN_SYSTEM_PROMPT,
  type PromptOption,
  type PromptPassage,
  type WrongQuestionSample,
} from './prompts.ts'

const QUESTION_MAX_TOKENS = 3000
const QUESTION_TIMEOUT_MS = 30_000
const EXPECTED_QUESTION_COUNT = 5
const MAX_ATTEMPTS = 200
const MAX_SAMPLES = 6
const MAX_PASSAGE_CHARS = 7000
const QUESTION_CHUNK_SIZE = 50
const SET_CHUNK_SIZE = 50

interface AttemptRow {
  id: string
  subject: string
  set_id: string | null
  answers: unknown
  finished_at: string | null
}

interface QuestionRow {
  id: string
  set_id: string | null
  type: string
  stem: string | null
  options: unknown
  answer: unknown
  explanation: string | null
  tag: string | null
}

interface QuestionSetRow {
  id: string
  title: string | null
  passage: unknown
}

interface ParsedAnswer {
  questionId: string
  correct: boolean
}

interface GeneratedQuestion {
  type: 'single'
  stem: string
  options: { label: string; text: string }[]
  answer: string
  explanation: string
  tag: string
}

const chunk = <T>(items: T[], size: number): T[][] => {
  const result: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size))
  }
  return result
}

const parseAnswers = (raw: unknown): ParsedAnswer[] => {
  if (!Array.isArray(raw)) return []
  const parsed: ParsedAnswer[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    const questionIdRaw =
      typeof item.questionId === 'string'
        ? item.questionId
        : typeof item.question_id === 'string'
          ? item.question_id
          : ''
    const questionId = questionIdRaw.trim()
    if (!questionId || typeof item.correct !== 'boolean') continue
    parsed.push({ questionId, correct: item.correct })
  }
  return parsed
}

const collectWrongQuestionIds = (attempts: AttemptRow[]): string[] => {
  const seen = new Set<string>()
  const ids: string[] = []
  for (const attempt of attempts) {
    for (const answer of parseAnswers(attempt.answers)) {
      if (answer.correct) continue
      if (seen.has(answer.questionId)) continue
      seen.add(answer.questionId)
      ids.push(answer.questionId)
    }
  }
  return ids
}

const toPromptOptions = (raw: unknown): PromptOption[] => {
  if (!Array.isArray(raw)) return []
  const options: PromptOption[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    const label = typeof item.label === 'string' ? item.label.trim() : ''
    const text = typeof item.text === 'string' ? item.text.trim() : ''
    if (!label || !text) continue
    options.push({ label, text })
  }
  return options
}

const toSample = (row: QuestionRow): WrongQuestionSample => ({
  stem: (row.stem ?? '').trim(),
  explanation: (row.explanation ?? '').trim(),
  options: toPromptOptions(row.options),
})

/**
 * 把数据库里的 passage 规范化成前端/0013 RPC 都认可的结构；
 * 结构不合法时返回 null，走错题素材降级路径，不让请求报错。
 */
const normalizePassage = (raw: unknown): PromptPassage | null => {
  if (!isRecord(raw)) return null
  if (typeof raw.title !== 'string' || !raw.title.trim()) return null
  if (!Array.isArray(raw.paragraphs) || raw.paragraphs.length === 0) return null

  const paragraphs: PromptPassage['paragraphs'] = []
  let usedChars = 0
  for (let index = 0; index < raw.paragraphs.length; index += 1) {
    const item = raw.paragraphs[index]
    if (!isRecord(item)) continue
    const text = typeof item.text === 'string' ? item.text.trim() : ''
    if (!text) continue
    const heading = typeof item.heading === 'string' ? item.heading.trim() : ''
    const idRaw = typeof item.id === 'string' ? item.id.trim() : ''
    const id = idRaw || `p${index + 1}`
    if (paragraphs.length > 0 && usedChars + text.length > MAX_PASSAGE_CHARS) break
    const clipped = text.length > MAX_PASSAGE_CHARS ? text.slice(0, MAX_PASSAGE_CHARS) : text
    paragraphs.push({ id, heading, text: clipped })
    usedChars += clipped.length
  }

  if (paragraphs.length === 0) return null
  return { title: raw.title.trim(), paragraphs }
}

const loadWrongQuestions = async (
  // deno-lint-ignore no-explicit-any
  supabase: any,
  wrongIds: string[],
): Promise<{ rows: Map<string, QuestionRow>; error: string | null }> => {
  const rows = new Map<string, QuestionRow>()
  for (const ids of chunk(wrongIds, QUESTION_CHUNK_SIZE)) {
    const { data, error } = await supabase
      .from('questions')
      .select('id, set_id, type, stem, options, answer, explanation, tag')
      .in('id', ids)
      .returns<QuestionRow[]>()
    if (error) return { rows, error: error.message }
    for (const row of data ?? []) rows.set(row.id, row)
  }
  return { rows, error: null }
}

const loadFirstPassage = async (
  // deno-lint-ignore no-explicit-any
  supabase: any,
  setIds: string[],
): Promise<PromptPassage | null> => {
  const byId = new Map<string, QuestionSetRow>()
  for (const ids of chunk(setIds, SET_CHUNK_SIZE)) {
    const { data, error } = await supabase
      .from('question_sets')
      .select('id, title, passage')
      .in('id', ids)
      .returns<QuestionSetRow[]>()
    if (error) {
      console.error('读取题集原文失败，降级为错题素材：', error.message)
      return null
    }
    for (const row of data ?? []) byId.set(row.id, row)
  }
  for (const setId of setIds) {
    const passage = normalizePassage(byId.get(setId)?.passage)
    if (passage) return passage
  }
  return null
}

const validateLabel = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const label = value.trim().toUpperCase()
  if (!/^[A-D]$/.test(label)) return null
  return label
}

/**
 * 严格校验 AI 输出的 JSON；任何字段缺失、题型或答案格式不对都视为失败，
 * 由调用方返回错误且不扣额度、不落库。
 */
const parseGeneratedQuestions = (
  raw: unknown,
  tag: string,
): {
  title: string
  description: string
  questions: GeneratedQuestion[]
} | null => {
  if (!isRecord(raw)) return null
  if (typeof raw.title !== 'string') return null
  const title = raw.title.trim()
  if (!title || title.length > 200) return null

  if (raw.description !== undefined && raw.description !== null && typeof raw.description !== 'string') {
    return null
  }
  const rawDescription = typeof raw.description === 'string' ? raw.description.trim() : ''
  if (rawDescription.length > 1000) return null
  const description = rawDescription || `基于「${tag}」错题生成的同类练习`

  if (!Array.isArray(raw.questions)) return null
  if (raw.questions.length !== EXPECTED_QUESTION_COUNT) return null

  const questions: GeneratedQuestion[] = []
  const answerLetters = new Set<string>()
  for (const item of raw.questions) {
    if (!isRecord(item)) return null
    if (typeof item.type !== 'string' || item.type.trim().toLowerCase() !== 'single') {
      return null
    }

    if (typeof item.stem !== 'string') return null
    const stem = item.stem.trim()
    if (!stem || stem.length > 2000) return null

    if (!Array.isArray(item.options) || item.options.length !== 4) return null
    const options: { label: string; text: string }[] = []
    const labels = new Set<string>()
    for (const option of item.options) {
      if (!isRecord(option)) return null
      const label = validateLabel(option.label)
      if (!label || labels.has(label)) return null
      if (typeof option.text !== 'string') return null
      const text = option.text.trim()
      if (!text || text.length > 1000) return null
      labels.add(label)
      options.push({ label, text })
    }
    if (labels.size !== 4) return null

    const answer = validateLabel(item.answer)
    if (!answer || !labels.has(answer)) return null

    if (typeof item.explanation !== 'string') return null
    const explanation = item.explanation.trim()
    if (!explanation || explanation.length > 4000) return null

    questions.push({
      type: 'single',
      stem,
      options,
      answer,
      explanation,
      tag,
    })
    answerLetters.add(answer)
  }

  if (answerLetters.size < 3) return null
  return { title, description, questions }
}

const extractAccessToken = (req: Request): string => {
  const authHeader = req.headers.get('Authorization') ?? ''
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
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
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    console.error('Edge Function 缺少 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY')
    return errorResponse('upstream_error', '服务配置缺失，请联系管理员', 500)
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // 1. 鉴权：JWT 必须有效，userId 只信服务端校验结果
  const auth = await authenticateRequest(supabase, req, {
    missing: '请先登录后再生成同类题',
    invalid: '登录状态已失效，请重新登录',
  })
  if (!auth.ok) return auth.response
  const userId = auth.userId
  const accessToken = extractAccessToken(req)
  if (!accessToken) {
    return errorResponse('unauthorized', '请先登录后再生成同类题', 401)
  }

  // 2. 请求体：只接受 { tag }
  let body: unknown = null
  try {
    body = await req.json()
  } catch {
    return errorResponse('invalid_input', '请求体必须是合法 JSON', 400)
  }
  const request = isRecord(body) ? body : {}
  const tag = typeof request.tag === 'string' ? request.tag.trim() : ''
  if (!tag || tag.length > 60) {
    return errorResponse('invalid_input', '请选择有效的薄弱题型', 400)
  }

  // 3. 额度：与写作、口语、规划共用每日额度池；查看/失败不扣次
  const quotaState = await readAiQuota(supabase, userId)
  const quotaResponse = quotaErrorResponse(quotaState)
  if (quotaResponse) return quotaResponse
  const remainingToday = quotaState.status === 'ok' ? quotaState.quota.remainingToday : 0

  // 4. 读取该用户的阅读做题记录，找错题
  const { data: attempts, error: attemptsError } = await supabase
    .from('attempts')
    .select('id, subject, set_id, answers, finished_at')
    .eq('user_id', userId)
    .eq('subject', 'reading')
    .order('finished_at', { ascending: false })
    .limit(MAX_ATTEMPTS)
    .returns<AttemptRow[]>()

  if (attemptsError) {
    console.error('读取做题记录失败：', attemptsError.message)
    return errorResponse('upstream_error', '读取做题记录失败，请稍后重试', 500, remainingToday)
  }

  if (!attempts || attempts.length === 0) {
    return errorResponse(
      'invalid_input',
      '先去做几套题，才有错题可以练',
      400,
      remainingToday,
      'no_attempts',
    )
  }

  const wrongIds = collectWrongQuestionIds(attempts)
  if (wrongIds.length === 0) {
    return errorResponse(
      'invalid_input',
      '先去做几套题，才有错题可以练',
      400,
      remainingToday,
      'no_wrong_questions',
    )
  }

  const { rows: questionMap, error: questionsError } = await loadWrongQuestions(
    supabase,
    wrongIds,
  )
  if (questionsError) {
    console.error('读取错题信息失败：', questionsError.message)
    return errorResponse('upstream_error', '读取错题信息失败，请稍后重试', 500, remainingToday)
  }

  // 按最近错题优先保留顺序；tag 精确匹配请求的薄弱题型
  const matchedWrong: QuestionRow[] = []
  for (const id of wrongIds) {
    const row = questionMap.get(id)
    if (!row) continue
    if ((row.tag ?? '').trim() !== tag) continue
    matchedWrong.push(row)
  }

  if (matchedWrong.length === 0) {
    return errorResponse(
      'invalid_input',
      `「${tag}」暂时没有错题记录，先去做几套题再来生成同类题`,
      400,
      remainingToday,
      'no_wrong_questions',
    )
  }

  // 5. 素材：优先使用错题所在题集的原文；没有则降级为错题干 + 解析
  const wrongSamples = matchedWrong.slice(0, MAX_SAMPLES).map(toSample)
  const relatedSetIds: string[] = []
  const seenSetIds = new Set<string>()
  for (const row of matchedWrong) {
    if (!row.set_id || seenSetIds.has(row.set_id)) continue
    seenSetIds.add(row.set_id)
    relatedSetIds.push(row.set_id)
  }
  const passage = await loadFirstPassage(supabase, relatedSetIds)

  // 6. 调用 DeepSeek 出题；失败不扣次
  const outcome = await callDeepSeek(
    QUESTION_GEN_SYSTEM_PROMPT,
    buildQuestionGenUserPrompt({
      tag,
      weakAccuracy: null,
      wrongTotal: matchedWrong.length,
      wrongSamples,
      passage,
    }),
    QUESTION_MAX_TOKENS,
    QUESTION_TIMEOUT_MS,
  )

  if (!outcome.ok) {
    if (outcome.reason === 'config') {
      return errorResponse('upstream_error', '服务配置缺失，请联系管理员', 500, remainingToday)
    }
    if (outcome.reason === 'timeout') {
      return errorResponse('upstream_error', 'AI 出题超时，请稍后重试', 504, remainingToday)
    }
    return errorResponse('upstream_error', 'AI 出题失败，请稍后重试', 502, remainingToday)
  }

  const { result } = outcome
  const generated = parseGeneratedQuestions(parseJsonObject(result.content), tag)
  if (!generated) {
    console.error('AI 返回内容不符合出题 JSON 结构')
    return errorResponse(
      'upstream_error',
      'AI 生成的题目格式不正确，请重试',
      502,
      remainingToday,
      'invalid_ai_output',
    )
  }

  // 7. 以用户自身 JWT 调用 security definer RPC 落库（created_by = auth.uid()）
  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  })

  const { data: rpcData, error: rpcError } = await userClient.rpc('create_ai_question_set', {
    p_user_id: userId,
    p_title: generated.title,
    p_description: generated.description,
    p_difficulty: 'medium',
    p_duration_min: 20,
    p_tag: tag,
    p_passage: passage,
    p_questions: generated.questions,
  })

  if (rpcError) {
    console.error('保存生成题集失败：', rpcError.message)
    return errorResponse('upstream_error', '保存生成题集失败，请稍后重试', 500, remainingToday)
  }

  if (!isRecord(rpcData) || rpcData.ok !== true || typeof rpcData.setId !== 'string') {
    const rpcCode = isRecord(rpcData) && typeof rpcData.error === 'string' ? rpcData.error : ''
    const rpcMessage =
      isRecord(rpcData) && typeof rpcData.message === 'string' ? rpcData.message : ''
    const rpcReason = isRecord(rpcData) && typeof rpcData.reason === 'string' ? rpcData.reason : undefined
    if (rpcCode === 'unauthorized') {
      return errorResponse('unauthorized', rpcMessage || '请先登录后再生成同类题', 401)
    }
    if (rpcCode === 'invalid_input') {
      console.error('create_ai_question_set 校验未通过：', rpcMessage || rpcReason || 'unknown')
      return errorResponse(
        'invalid_input',
        rpcMessage || '生成的题集内容不合法',
        400,
        remainingToday,
        rpcReason,
      )
    }
    console.error('create_ai_question_set 返回失败：', rpcMessage || rpcCode || 'unknown')
    return errorResponse(
      'upstream_error',
      rpcMessage || '保存生成题集失败，请稍后重试',
      500,
      remainingToday,
      rpcReason,
    )
  }

  const setId = rpcData.setId

  // 8. 落库成功后才记一次 question_gen 额度
  const usageError = await recordAiUsage(supabase, {
    userId,
    kind: 'question_gen',
    tokensIn: result.tokensIn,
    tokensOut: result.tokensOut,
    costCny: computeCostCny(result.tokensIn, result.tokensOut),
    model: result.model,
  })
  if (usageError) {
    return errorResponse('upstream_error', '生成结果保存失败，请稍后重试', 500, remainingToday)
  }

  return jsonResponse({
    ok: true,
    setId,
    title: generated.title,
    questionCount: generated.questions.length,
    remainingToday: Math.max(0, remainingToday - 1),
  })
})
