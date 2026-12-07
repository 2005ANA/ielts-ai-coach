import { supabase } from '../lib/supabase'
import type {
  QuestionRow,
  QuestionSetRow,
} from '../lib/mappers'
import type { Difficulty, SubjectId } from '../types'
import {
  missingRequiredTargets,
  previewImport,
  type ColumnMapping,
  type ImportPreviewRow,
  type ImportResult,
  type ImportTarget,
} from './import'

export const fieldTargets: { value: ImportTarget; label: string }[] = [
  { value: 'subject', label: '科目' },
  { value: 'type', label: '题型' },
  { value: 'stem', label: '题干' },
  { value: 'options', label: '选项' },
  { value: 'answer', label: '答案' },
  { value: 'explanation', label: '解析' },
  { value: 'audio', label: '音频链接' },
  { value: 'difficulty', label: '难度' },
  { value: 'duration', label: '时长（分钟）' },
  { value: 'ignore', label: '忽略此列' },
]

export const sampleCsvContent = `科目,题型,题干,选项 A,选项 B,选项 C,选项 D,答案,解析,音频链接,难度,时长
听力,填空,The library opens at ___ a.m. on weekdays.,,,,,8,原文提到 weekdays 从 8 点开始.,audio/l1.mp3,基础,10
听力,填空,Students can borrow up to ___ books at a time.,,,,,6,借阅上限为 6 本.,audio/l1.mp3,基础,10
听力,单选,What is included in the rent?,Internet and water,Electricity,Cleaning,Parking,A,租金包含网络与水费.,audio/l1.mp3,进阶,10
听力,单选,Where is the meeting held?,Student Union,Main Hall,Library,Cafe,B,会议地点为主楼大厅.,audio/l1.mp3,进阶,10
听力,多选,Which TWO facilities are free for students?,Gym,Swimming pool,Library,Tennis court,"A,C",健身房与图书馆免费开放.,audio/l1.mp3,挑战,10
听力,填空,The flat is located on ___ Street.,,,,,Mill,街道名为 Mill Street.,audio/l1.mp3,基础,10
听力,单选,When does the museum close on Sundays?,5 p.m.,6 p.m.,7 p.m.,8 p.m.,A,周日闭馆时间为下午 5 点.,audio/l1.mp3,进阶,10
听力,多选,Which TWO items should visitors bring?,Passport,Water,Ticket,Umbrella,"B,C",建议携带水与门票.,audio/l1.mp3,挑战,10
听力,填空,The tour lasts approximately ___ minutes.,,,,,45,导览全程约 45 分钟.,audio/l1.mp3,进阶,10
听力,单选,What is the main topic of the talk?,Library services,Campus history,Exam preparation,Student housing,B,讲座主题为校园历史.,audio/l1.mp3,基础,10`

export interface AdminQuestionItem {
  id: string
  index: number
  type: string
  stem: string
  tag: string | null
}

export interface AdminQuestionSetItem {
  id: string
  subject: SubjectId
  title: string
  typeLabel: string
  difficulty: Difficulty
  durationMin: number
  createdAt: string
  createdBy: string | null
  questions: AdminQuestionItem[]
}

export interface ImportQuestionSetInput {
  fileName: string
  rows: string[][]
  mapping: ColumnMapping
  userId: string
}

export interface AdminUserItem {
  id: string
  displayName: string
  role: 'student' | 'admin'
  createdAt: string
  attemptCount: number
  aiCallCount: number
}

export interface AdminMonthUsage {
  calls: number
  tokensIn: number
  tokensOut: number
  costCny: number
  models: string[]
}

export interface AdminOverview {
  users: AdminUserItem[]
  month: AdminMonthUsage
}

interface AdminProfileRow {
  id: string
  display_name: string | null
  role: string | null
  created_at: string
}

interface AdminUsageRow {
  user_id: string
  tokens_in: number
  tokens_out: number
  cost_cny: number | string
  model: string | null
  created_at: string
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const SUBJECT_IDS: readonly SubjectId[] = ['listening', 'reading', 'writing', 'speaking']
const QUESTION_TYPES: readonly ImportPreviewRow['type'][] = ['single', 'multiple', 'fill']
const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard']

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0

const isSubjectId = (value: string): value is SubjectId =>
  SUBJECT_IDS.some((subject) => subject === value)

const toDifficulty = (value: string | null): Difficulty =>
  DIFFICULTIES.some((difficulty) => difficulty === value) ? (value as Difficulty) : 'medium'

const isAnswerValue = (value: unknown): value is string | string[] => {
  if (typeof value === 'string') return value.trim().length > 0
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => typeof item === 'string' && item.trim().length > 0)
  )
}

/** 数据层再校验一次，避免绕过页面预览直接写入非法题目。 */
const isValidPreviewRow = (row: ImportPreviewRow): boolean => {
  const validOptions = row.options.every(
    (option) => isNonEmptyString(option.label) && isNonEmptyString(option.text),
  )
  const optionsOk = row.type === 'fill' ? row.options.length === 0 : row.options.length >= 2

  return (
    isSubjectId(row.subject) &&
    QUESTION_TYPES.some((type) => type === row.type) &&
    isNonEmptyString(row.stem) &&
    isAnswerValue(row.answer) &&
    DIFFICULTIES.some((difficulty) => difficulty === row.difficulty) &&
    Number.isInteger(row.durationMin) &&
    row.durationMin > 0 &&
    validOptions &&
    optionsOk
  )
}

const describeSupabaseError = (error: { message: string; code?: string }, fallback: string) => {
  if (error.code === '42501') return '当前账号没有管理员权限，操作已被数据库拒绝'
  if (error.code === '23503') return '该题集已有做题记录，暂时无法删除'
  if (error.code === '23505') return '同一套题内题目序号重复，请检查后重试'
  console.error(`${fallback}：`, error.message)
  return `${fallback}，请稍后重试`
}

const toAdminQuestion = (row: QuestionRow): AdminQuestionItem => ({
  id: row.id,
  index: Number.isFinite(row.index) ? row.index : 0,
  type: row.type,
  stem: row.stem,
  tag: row.tag,
})

/** 读取题集与题目列表；RLS 允许登录用户读取题库。 */
export async function fetchAdminQuestionSets(): Promise<AdminQuestionSetItem[]> {
  const { data, error } = await supabase
    .from('question_sets')
    .select('id, subject, title, type_label, difficulty, duration_min, created_by, created_at, questions(*)')
    .order('created_at', { ascending: false })
    .returns<QuestionSetRow[]>()

  if (error) {
    console.error('加载题库列表失败：', error.message)
    throw new Error(describeSupabaseError(error, '加载题库列表失败'))
  }

  return (data ?? [])
    .filter((row): row is QuestionSetRow & { subject: SubjectId } => isSubjectId(row.subject))
    .map((row) => ({
      id: row.id,
      subject: row.subject,
      title: row.title,
      typeLabel: row.type_label ?? '',
      difficulty: toDifficulty(row.difficulty),
      durationMin: row.duration_min ?? 0,
      createdAt: row.created_at,
      createdBy: row.created_by,
      questions: [...(row.questions ?? [])]
        .sort((a, b) => a.index - b.index)
        .map(toAdminQuestion),
    }))
}

/** 删除整套题；questions 由数据库外键级联删除，RLS 仅允许管理员执行。 */
export async function deleteQuestionSet(setId: string): Promise<void> {
  if (!UUID_PATTERN.test(setId)) {
    throw new Error('题集 ID 不合法，无法删除')
  }

  const { data, error } = await supabase
    .from('question_sets')
    .delete()
    .eq('id', setId)
    .select('id')
    .returns<{ id: string }[]>()

  if (error) {
    console.error('删除题集失败：', error.message)
    throw new Error(describeSupabaseError(error, '删除题集失败'))
  }

  if (!data || data.length === 0) {
    throw new Error('题集不存在、已被删除，或当前账号没有删除权限')
  }
}

/**
 * 解析预览 → 创建题集 → 批量写入题目。
 * 写入失败时会尝试回滚刚创建的题集，避免留下空题集。
 */
export async function importQuestionSet({
  fileName,
  rows,
  mapping,
  userId,
}: ImportQuestionSetInput): Promise<ImportResult> {
  if (!UUID_PATTERN.test(userId)) {
    throw new Error('登录信息无效，请重新登录后再导入')
  }

  const missing = missingRequiredTargets(mapping)
  if (missing.length > 0) {
    throw new Error(`字段映射不完整，请先映射：${missing.join('、')}`)
  }

  const preview = previewImport(rows, mapping)
  if (preview.rows.length === 0) {
    throw new Error('没有可导入的有效行，请检查 CSV 内容与字段映射')
  }

  const invalidRows = preview.rows.filter((row) => !isValidPreviewRow(row))
  if (invalidRows.length > 0) {
    const rowNumbers = invalidRows.map((row) => row.rowNumber).slice(0, 8).join('、')
    throw new Error(`第 ${rowNumbers} 行数据不合法，已取消导入，请修正后重试`)
  }

  const firstRow = preview.rows[0]
  const audioRow = preview.rows.find((row) => row.audioUrl !== null) ?? null
  const title = fileName.replace(/\.csv$/i, '').trim().slice(0, 200) || 'CSV 导入题集'

  const { data, error } = await supabase
    .from('question_sets')
    .insert({
      subject: firstRow.subject,
      title,
      type_label: firstRow.type === 'fill' ? '填空' : firstRow.type === 'multiple' ? '多选' : '单选',
      difficulty: firstRow.difficulty,
      duration_min: firstRow.durationMin,
      description: `由 CSV 导入：${fileName}`.slice(0, 500),
      audio:
        audioRow?.audioUrl !== null && audioRow?.audioUrl !== undefined
          ? {
              durationSec: audioRow.durationMin * 60,
              sections: [],
              url: audioRow.audioUrl,
            }
          : null,
      created_by: userId,
    })
    .select('id')
    .single()

  if (error) {
    console.error('创建题集失败：', error.message)
    throw new Error(describeSupabaseError(error, '创建题集失败'))
  }

  const inserted: unknown = data
  if (!isRecord(inserted) || typeof inserted.id !== 'string') {
    throw new Error('创建题集失败：未返回题集 ID')
  }
  const setId = inserted.id

  const questionRows = preview.rows.map((row, index) => ({
    set_id: setId,
    index: index + 1,
    type: row.type,
    stem: row.stem,
    options: row.options.length > 0 ? row.options : null,
    answer: row.answer,
    explanation: row.explanation,
  }))

  const { error: questionError } = await supabase.from('questions').insert(questionRows)
  if (questionError) {
    console.error('写入题目失败：', questionError.message)
    const { error: rollbackError } = await supabase
      .from('question_sets')
      .delete()
      .eq('id', setId)
    if (rollbackError) {
      console.error('回滚题集失败：', rollbackError.message)
    }
    throw new Error(describeSupabaseError(questionError, '写入题目失败'))
  }

  return { imported: questionRows.length, skipped: preview.errors }
}

/** 东八区当月起点；AI 用量按该时间点之后的记录统计。 */
const startOfUtc8Month = (now: Date): string => {
  const shifted = new Date(now.getTime() + 8 * 60 * 60 * 1000)
  const year = shifted.getUTCFullYear()
  const month = shifted.getUTCMonth()
  return new Date(Date.UTC(year, month, 1) - 8 * 60 * 60 * 1000).toISOString()
}

const toCount = (value: number | string | null | undefined): number => {
  const count = Number(value)
  return Number.isFinite(count) ? count : 0
}

/**
 * 管理员视角：用户列表 + 本月 AI 用量。
 * profiles / attempts / ai_usage 均有管理员 RLS 策略；写作与口语提交表没有，故批改次数以 ai_usage 行数计。
 */
export async function fetchAdminOverview(): Promise<AdminOverview> {
  const monthStart = startOfUtc8Month(new Date())

  const [profilesResult, attemptsResult, usageResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, display_name, role, created_at')
      .order('created_at', { ascending: true })
      .returns<AdminProfileRow[]>(),
    supabase.from('attempts').select('user_id').returns<{ user_id: string }[]>(),
    supabase
      .from('ai_usage')
      .select('user_id, tokens_in, tokens_out, cost_cny, model, created_at')
      .gte('created_at', monthStart)
      .returns<AdminUsageRow[]>(),
  ])

  if (profilesResult.error) {
    console.error('加载用户列表失败：', profilesResult.error.message)
    throw new Error(describeSupabaseError(profilesResult.error, '加载用户列表失败'))
  }
  if (attemptsResult.error) {
    console.error('统计练习次数失败：', attemptsResult.error.message)
    throw new Error(describeSupabaseError(attemptsResult.error, '统计练习次数失败'))
  }
  if (usageResult.error) {
    console.error('加载 AI 用量失败：', usageResult.error.message)
    throw new Error(describeSupabaseError(usageResult.error, '加载 AI 用量失败'))
  }

  const attemptCounts = new Map<string, number>()
  for (const row of attemptsResult.data ?? []) {
    if (typeof row.user_id !== 'string') continue
    attemptCounts.set(row.user_id, (attemptCounts.get(row.user_id) ?? 0) + 1)
  }

  const aiCallCounts = new Map<string, number>()
  const models = new Set<string>()
  let calls = 0
  let tokensIn = 0
  let tokensOut = 0
  let costCny = 0

  for (const row of usageResult.data ?? []) {
    calls += 1
    tokensIn += toCount(row.tokens_in)
    tokensOut += toCount(row.tokens_out)
    costCny += toCount(row.cost_cny)
    if (row.model) models.add(row.model)
    if (typeof row.user_id === 'string') {
      aiCallCounts.set(row.user_id, (aiCallCounts.get(row.user_id) ?? 0) + 1)
    }
  }

  const users = (profilesResult.data ?? []).map((row): AdminUserItem => ({
    id: row.id,
    displayName: row.display_name?.trim() ? row.display_name.trim() : '未命名用户',
    role: row.role === 'admin' ? 'admin' : 'student',
    createdAt: row.created_at,
    attemptCount: attemptCounts.get(row.id) ?? 0,
    aiCallCount: aiCallCounts.get(row.id) ?? 0,
  }))

  return {
    users,
    month: {
      calls,
      tokensIn,
      tokensOut,
      costCny,
      models: [...models],
    },
  }
}
