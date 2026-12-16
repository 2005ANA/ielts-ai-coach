import type {
  AttemptRecord,
  BandReport,
  Difficulty,
  Material,
  Question,
  QuestionOption,
  QuestionSet,
  QuestionSetSource,
  QuestionType,
  SpeakingFeedback,
  SpeakingTopic,
  StudyGoal,
  CurrentLevel,
  SubjectId,
  VocabEntry,
  WritingTaskPrompt,
} from '../types'
import { subjects } from '../data/subjects'
import { isBandReport } from './bandReport'
import { isMaterialType } from './materialImport'
import { isSpeakingFeedback } from './speakingFeedback'

export interface QuestionRow {
  id: string
  set_id: string
  index: number
  grp: string | null
  group_hint: string | null
  type: string
  stem: string
  options: unknown
  answer: unknown
  explanation: string | null
  tag: string | null
}

export interface QuestionSetRow {
  id: string
  subject: string
  title: string
  title_en: string | null
  type_label: string | null
  difficulty: string | null
  duration_min: number | null
  description: string | null
  source?: string | null
  audio: unknown
  passage: unknown
  created_by: string | null
  created_at: string
  questions?: QuestionRow[] | null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export interface StudyGoalRow {
  user_id: string
  exam_date: string
  target_band: number | string
  daily_minutes: number
  weak_subjects: string[] | null
  current_level?: string | null
  mock_band?: number | string | null
  updated_at: string
}

const CURRENT_LEVELS: readonly CurrentLevel[] = [
  'foundation',
  'intermediate',
  'advanced',
  'expert',
]

const toCurrentLevel = (value: string | null | undefined): CurrentLevel | null =>
  CURRENT_LEVELS.find((level) => level === value) ?? null

const toMockBand = (value: number | string | null | undefined): number | null => {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

const SUBJECT_IDS: readonly SubjectId[] = subjects.map((subject) => subject.id)

const toWeakSubjects = (value: string[] | null): SubjectId[] =>
  (value ?? []).filter((item): item is SubjectId =>
    SUBJECT_IDS.some((subject) => subject === item),
  )

export function mapStudyGoalRow(row: StudyGoalRow): StudyGoal {
  return {
    userId: row.user_id,
    examDate: row.exam_date,
    targetBand: Number(row.target_band),
    dailyMinutes: row.daily_minutes,
    weakSubjects: toWeakSubjects(row.weak_subjects),
    currentLevel: toCurrentLevel(row.current_level),
    mockBand: toMockBand(row.mock_band),
    updatedAt: row.updated_at,
  }
}

const questionTypes: readonly QuestionType[] = ['single', 'multiple', 'fill', 'tfng']

const toQuestionType = (value: string): QuestionType =>
  questionTypes.some((type) => type === value) ? (value as QuestionType) : 'fill'

const toDifficulty = (value: string | null): Difficulty =>
  value === 'easy' || value === 'hard' ? value : 'medium'

const QUESTION_SET_SOURCES: readonly QuestionSetSource[] = ['csv', 'seed', 'ai_practice']

export const toQuestionSetSource = (value: unknown): QuestionSetSource | null =>
  QUESTION_SET_SOURCES.find((source) => source === value) ?? null

const toOptions = (value: unknown): QuestionOption[] | undefined => {
  if (!Array.isArray(value)) return undefined
  const options: QuestionOption[] = []
  for (const item of value) {
    if (!isRecord(item)) continue
    if (typeof item.label !== 'string' || typeof item.text !== 'string') continue
    options.push({ label: item.label, text: item.text })
  }
  return options.length ? options : undefined
}

const toAnswer = (value: unknown): string | string[] => {
  if (typeof value === 'string') return value
  if (!Array.isArray(value)) return ''
  const answers: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') return ''
    answers.push(item)
  }
  return answers
}

const toAudio = (value: unknown): QuestionSet['audio'] => {
  if (!isRecord(value)) return undefined
  if (typeof value.durationSec !== 'number' || !Array.isArray(value.sections)) return undefined
  const sections: { label: string; startSec: number }[] = []
  for (const item of value.sections) {
    if (!isRecord(item)) continue
    if (typeof item.label !== 'string' || typeof item.startSec !== 'number') continue
    sections.push({ label: item.label, startSec: item.startSec })
  }
  return { durationSec: value.durationSec, sections }
}

const toPassage = (value: unknown): QuestionSet['passage'] => {
  if (!isRecord(value)) return undefined
  if (typeof value.title !== 'string' || !Array.isArray(value.paragraphs)) return undefined
  const paragraphs: { id: string; heading: string; text: string }[] = []
  for (const item of value.paragraphs) {
    if (!isRecord(item)) continue
    if (
      typeof item.id !== 'string' ||
      typeof item.heading !== 'string' ||
      typeof item.text !== 'string'
    ) {
      continue
    }
    paragraphs.push({ id: item.id, heading: item.heading, text: item.text })
  }
  return { title: value.title, paragraphs }
}

export function mapQuestionRow(row: QuestionRow): Question {
  return {
    id: row.id,
    index: row.index,
    group: row.grp ?? undefined,
    groupHint: row.group_hint ?? undefined,
    type: toQuestionType(row.type),
    stem: row.stem,
    options: toOptions(row.options),
    answer: toAnswer(row.answer),
    explanation: row.explanation ?? '',
    tag: row.tag ?? '',
  }
}

const mapQuestions = (rows: QuestionRow[] | null | undefined): Question[] =>
  [...(rows ?? [])].sort((a, b) => a.index - b.index).map(mapQuestionRow)

export function mapQuestionSetRow(row: QuestionSetRow): QuestionSet {
  return {
    id: row.id,
    subject: row.subject === 'reading' ? 'reading' : 'listening',
    title: row.title,
    titleEn: row.title_en ?? row.title,
    typeLabel: row.type_label ?? '练习',
    difficulty: toDifficulty(row.difficulty),
    durationMin: row.duration_min ?? 20,
    description: row.description ?? '',
    source: toQuestionSetSource(row.source),
    audio: toAudio(row.audio),
    passage: toPassage(row.passage),
    questions: mapQuestions(row.questions),
  }
}

const resolveWritingTask = (typeLabel: string | null): 'task1' | 'task2' =>
  typeLabel !== null && /task\s*1/i.test(typeLabel) ? 'task1' : 'task2'

export function mapWritingPromptRow(row: QuestionSetRow): WritingTaskPrompt {
  const task = resolveWritingTask(row.type_label)
  const questions = [...(row.questions ?? [])].sort((a, b) => a.index - b.index)
  const firstStem = questions[0]?.stem
  return {
    id: row.id,
    task,
    title: row.title,
    prompt: row.description ?? firstStem ?? row.title,
    chartHint: undefined,
    minWords: task === 'task1' ? 150 : 250,
    durationMin: row.duration_min ?? (task === 'task1' ? 20 : 40),
  }
}

export interface WritingSubmissionRow {
  id: string
  user_id: string
  prompt_id: string
  task: string
  content: string
  word_count: number
  report: unknown
  status: string
  created_at: string
}

export interface StoredWritingSubmission {
  id: string
  userId: string
  promptId: string
  task: 'task1' | 'task2'
  content: string
  wordCount: number
  report: BandReport
  createdAt: string
}

/** 只认已完成且报告结构合法的记录，pending / failed / 旧数据一律视为不可展示。 */
export function mapWritingSubmissionRow(row: WritingSubmissionRow): StoredWritingSubmission | null {
  if (row.status !== 'done') return null
  if (row.task !== 'task1' && row.task !== 'task2') return null
  if (!isBandReport(row.report)) return null

  return {
    id: row.id,
    userId: row.user_id,
    promptId: row.prompt_id,
    task: row.task,
    content: row.content,
    wordCount: row.word_count,
    report: row.report,
    createdAt: row.created_at,
  }
}

export interface SpeakingSubmissionRow {
  id: string
  user_id: string
  topic_id: string
  transcript: string
  report: unknown
  duration_sec: number | null
  status: string
  created_at: string
}

export interface StoredSpeakingSubmission {
  id: string
  userId: string
  topicId: string
  transcript: string
  durationSec: number
  report: SpeakingFeedback
  createdAt: string
}

/** 只认已完成且反馈结构合法的记录，pending / failed / 旧数据一律视为不可展示。 */
export function mapSpeakingSubmissionRow(
  row: SpeakingSubmissionRow,
): StoredSpeakingSubmission | null {
  if (row.status !== 'done') return null
  if (!isSpeakingFeedback(row.report)) return null

  return {
    id: row.id,
    userId: row.user_id,
    topicId: row.topic_id,
    transcript: row.transcript,
    durationSec: row.duration_sec ?? 0,
    report: row.report,
    createdAt: row.created_at,
  }
}

const resolveSpeakingPart = (typeLabel: string | null): 1 | 2 | 3 => {
  const match = typeLabel === null ? null : /part\s*([123])/i.exec(typeLabel)
  if (!match) return 1
  const part = Number(match[1])
  return part === 2 || part === 3 ? part : 1
}

const speakingTiming: Record<1 | 2 | 3, { prepSec: number; speakSec: number }> = {
  1: { prepSec: 0, speakSec: 60 },
  2: { prepSec: 60, speakSec: 120 },
  3: { prepSec: 0, speakSec: 90 },
}

const emptyFeedback = (): SpeakingFeedback => ({
  overall: 0,
  fluency: 0,
  lexical: 0,
  grammar: 0,
  pronunciation: 0,
  transcript: '',
  highlights: [],
  improvements: [],
})

export interface AttemptAnswerRow {
  questionId: string
  yourAnswer: string | string[]
  correct: boolean
}

export interface AttemptInsertRow {
  user_id: string
  subject: AttemptRecord['subject']
  set_id: string
  score: number
  total: number
  accuracy: number
  duration_sec: number
  answers: AttemptAnswerRow[]
  finished_at: string
}

export function mapAttemptToRow(record: AttemptRecord, userId: string): AttemptInsertRow {
  const wrongIds = new Set(record.wrong.map((item) => item.questionId))
  const questionIds = [...new Set([...Object.keys(record.answers), ...wrongIds])]

  return {
    user_id: userId,
    subject: record.subject,
    set_id: record.setId,
    score: record.score,
    total: record.total,
    accuracy: record.accuracy,
    duration_sec: record.durationSec,
    answers: questionIds.map((questionId) => ({
      questionId,
      yourAnswer: record.answers[questionId] ?? '',
      correct: !wrongIds.has(questionId),
    })),
    finished_at: record.finishedAt,
  }
}

export interface AttemptRow {
  id: string
  user_id: string
  subject: string
  set_id: string
  score: number
  total: number
  accuracy: number | string
  duration_sec: number
  answers: unknown
  finished_at: string
}

export interface AttemptAnswerDetail {
  questionId: string
  yourAnswer: string | string[]
  correct: boolean
}

export interface StoredAttempt {
  id: string
  userId: string
  subject: AttemptRecord['subject']
  setId: string
  score: number
  total: number
  accuracy: number
  durationSec: number
  answers: AttemptAnswerDetail[]
  finishedAt: string
}

const toAnswerValue = (value: unknown): string | string[] => {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string')
  }
  return ''
}

const toAnswerDetails = (value: unknown): AttemptAnswerDetail[] => {
  if (!Array.isArray(value)) return []

  const details: AttemptAnswerDetail[] = []
  value.forEach((item) => {
    if (!isRecord(item) || typeof item.questionId !== 'string') return
    details.push({
      questionId: item.questionId,
      yourAnswer: toAnswerValue(item.yourAnswer),
      correct: item.correct === true,
    })
  })
  return details
}

export function mapAttemptRow(row: AttemptRow): StoredAttempt {
  return {
    id: row.id,
    userId: row.user_id,
    subject: row.subject === 'reading' ? 'reading' : 'listening',
    setId: row.set_id,
    score: row.score,
    total: row.total,
    accuracy: Number(row.accuracy),
    durationSec: row.duration_sec,
    answers: toAnswerDetails(row.answers),
    finishedAt: row.finished_at,
  }
}

export function mapSpeakingTopicRow(row: QuestionSetRow): SpeakingTopic {
  const part = resolveSpeakingPart(row.type_label)
  const timing = speakingTiming[part]
  const questions = [...(row.questions ?? [])]
    .sort((a, b) => a.index - b.index)
    .map((question) => question.stem)
    .filter((stem) => stem.length > 0)

  return {
    id: row.id,
    part,
    title: row.title,
    titleEn: row.title_en ?? row.title,
    cueCard: undefined,
    questions: questions.length ? questions : [row.description ?? row.title],
    prepSec: timing.prepSec,
    speakSec: timing.speakSec,
    feedback: emptyFeedback(),
  }
}

export interface MaterialRow {
  id: string
  user_id: string
  type: string
  title: string
  tags: string[] | null
  char_count: number
  created_at: string
  updated_at: string
}

const isMaterialRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/**
 * 唯一的数据行校验入口：数据库读回与服务端 RPC 返回都走这里。
 * 只认字段完整、类型合法的行；user_id 归属校验在调用处二次执行。
 */
export function mapMaterialRow(value: unknown): Material | null {
  if (!isMaterialRecord(value)) return null
  if (
    typeof value.id !== 'string' ||
    typeof value.user_id !== 'string' ||
    !isMaterialType(value.type) ||
    typeof value.title !== 'string' ||
    typeof value.char_count !== 'number' ||
    typeof value.created_at !== 'string' ||
    typeof value.updated_at !== 'string'
  ) {
    return null
  }

  return {
    id: value.id,
    userId: value.user_id,
    type: value.type,
    title: value.title,
    tags: Array.isArray(value.tags)
      ? value.tags.filter((tag): tag is string => typeof tag === 'string')
      : [],
    charCount: value.char_count,
    createdAt: value.created_at,
    updatedAt: value.updated_at,
  }
}

export interface VocabEntryRow {
  id: string
  user_id: string
  source_material_id: string
  term: string
  normalized_term: string
  translation: string
  example: string
  tag: string
  created_at: string
  updated_at: string
}

/** 词条行校验；user_id 与 source_material_id 的归属由调用处二次校验。 */
export function mapVocabEntryRow(value: unknown): VocabEntry | null {
  if (!isMaterialRecord(value)) return null
  if (
    typeof value.id !== 'string' ||
    typeof value.user_id !== 'string' ||
    typeof value.source_material_id !== 'string' ||
    typeof value.term !== 'string' ||
    typeof value.normalized_term !== 'string' ||
    typeof value.translation !== 'string' ||
    typeof value.example !== 'string' ||
    typeof value.tag !== 'string' ||
    typeof value.created_at !== 'string' ||
    typeof value.updated_at !== 'string'
  ) {
    return null
  }

  return {
    id: value.id,
    userId: value.user_id,
    sourceMaterialId: value.source_material_id,
    term: value.term,
    normalizedTerm: value.normalized_term,
    translation: value.translation,
    example: value.example,
    tag: value.tag,
    createdAt: value.created_at,
    updatedAt: value.updated_at,
  }
}
