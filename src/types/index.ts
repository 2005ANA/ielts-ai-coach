export type SubjectId = 'listening' | 'reading' | 'writing' | 'speaking'
export type Difficulty = 'easy' | 'medium' | 'hard'
export type SubjectColor = 'blue' | 'emerald' | 'amber' | 'violet'
export type QuestionType = 'single' | 'multiple' | 'fill' | 'tfng'
export type QuestionSetSource = 'csv' | 'seed' | 'ai_practice'

export interface SubjectMeta {
  id: SubjectId
  name: string
  nameEn: string
  tagline: string
  description: string
  color: SubjectColor
  setCount: number
  durationLabel: string
}

export interface QuestionOption {
  label: string
  text: string
}

export interface Question {
  id: string
  index: number
  group?: string
  groupHint?: string
  type: QuestionType
  stem: string
  options?: QuestionOption[]
  answer: string | string[]
  explanation: string
  tag: string
}

export interface QuestionSet {
  id: string
  subject: 'listening' | 'reading'
  title: string
  titleEn: string
  typeLabel: string
  difficulty: Difficulty
  durationMin: number
  description: string
  source?: QuestionSetSource | null
  audio?: {
    durationSec: number
    sections: { label: string; startSec: number }[]
  }
  passage?: {
    title: string
    paragraphs: { id: string; heading: string; text: string }[]
  }
  questions: Question[]
}

export interface WritingTaskPrompt {
  id: string
  task: 'task1' | 'task2'
  title: string
  prompt: string
  chartHint?: string
  minWords: number
  durationMin: number
}

export interface BandCriterion {
  key: 'task' | 'coherence' | 'lexical' | 'grammar'
  label: string
  band: number
  comment: string
}

export interface BandReport {
  overall: number
  criteria: BandCriterion[]
  summary: string
  strengths: string[]
  improvements: { quote: string; suggestion: string }[]
  upgradedSentences: { before: string; after: string; reason: string }[]
}

export interface WritingSubmission {
  id: string
  promptId: string
  task: 'task1' | 'task2'
  promptTitle: string
  essay: string
  wordCount: number
  report: BandReport
  submittedAt: string
}

export interface SpeakingFeedback {
  overall: number
  fluency: number
  lexical: number
  grammar: number
  pronunciation: number
  transcript: string
  highlights: string[]
  improvements: string[]
}

export interface SpeakingTopic {
  id: string
  part: 1 | 2 | 3
  title: string
  titleEn: string
  cueCard?: string[]
  questions: string[]
  prepSec: number
  speakSec: number
  feedback: SpeakingFeedback
}

export interface SpeakingAttempt {
  id: string
  topicId: string
  topicTitle: string
  part: 1 | 2 | 3
  durationSec: number
  feedback: SpeakingFeedback
  createdAt: string
}

export interface WrongAnswer {
  questionId: string
  index: number
  stem: string
  yourAnswer: string
  answer: string
  explanation: string
  tag: string
}

export interface AttemptRecord {
  id: string
  subject: 'listening' | 'reading'
  setId: string
  title: string
  score: number
  total: number
  accuracy: number
  band: number
  durationSec: number
  finishedAt: string
  answers: Record<string, string | string[]>
  wrong: WrongAnswer[]
}

export interface UserProfile {
  name: string
  email: string
  targetBand: number
  joinedAt: string
}

export type CurrentLevel = 'foundation' | 'intermediate' | 'advanced' | 'expert'

export interface StudyGoal {
  userId: string
  examDate: string
  targetBand: number
  dailyMinutes: number
  weakSubjects: SubjectId[]
  currentLevel: CurrentLevel | null
  mockBand: number | null
  updatedAt: string
}

export interface PlanBlueprintStage {
  name: string
  goal: string
  focus: string[]
  weeks: number
}

export interface PlanBlueprintWeek {
  week: number
  theme: string
}

export interface PlanBlueprint {
  stages: PlanBlueprintStage[]
  weeks: PlanBlueprintWeek[]
  totalWeeks: number
}

export type PlanTaskType =
  | 'dictation'
  | 'listening'
  | 'reading'
  | 'writing'
  | 'speaking'
  | 'review'

export interface PlanTask {
  id: string
  date: string
  title: string
  type: PlanTaskType
  durationMinutes: number
  setId: string | null
  setTitle: string | null
}

export type PlanWeekStatus = 'pending' | 'ready'

export type PlanWeekPendingReason = 'weekend' | 'quota'

export interface PlanWeek {
  weekNo: number
  weekStart: string
  weekEnd: string
  theme: string
  focus: string[]
  tasks: PlanTask[]
  status: PlanWeekStatus
  pendingReason: PlanWeekPendingReason | null
}

export interface PlanVersionSummary {
  id: string
  version: number
  undoDeadline: string | null
}

export interface CurrentPlan {
  version: PlanVersionSummary
  week: PlanWeek
}

export interface ImportRow {
  id: string
  subject: SubjectId
  type: string
  title: string
  difficulty: Difficulty
  status: 'ready' | 'draft'
}

export type MaterialType = 'guide' | 'essay' | 'topic' | 'vocab' | 'mistake'

export interface Material {
  id: string
  userId: string
  type: MaterialType
  title: string
  tags: string[]
  charCount: number
  createdAt: string
  updatedAt: string
}

/** 表单原始输入：类型未选时为空字符串，标签为逗号分隔的自由文本。 */
export interface MaterialImportInput {
  type: MaterialType | ''
  title: string
  tags: string
  content: string
}

/** 导入管线产出的规范化草稿，粘贴 / txt / md / 词表 CSV 共用。 */
export interface MaterialDraft {
  type: MaterialType
  title: string
  tags: string[]
  content: string
  contentHash: string
}

/** 适配器（粘贴 / 文件 / CSV）统一交给落库前处理的规范化纯文本。 */
export interface MaterialPreparedText {
  text: string
  charCount: number
}

export type MaterialImportErrorCode =
  | 'unauthorized'
  | 'invalid_input'
  | 'duplicate'
  | 'limit_exceeded'
  | 'network_error'
  | 'unknown'

export interface MaterialImportFailure {
  ok: false
  error: MaterialImportErrorCode
  reason: string | null
  message: string
}

export type MaterialDraftResult =
  | { ok: true; draft: MaterialDraft }
  | MaterialImportFailure

export type MaterialImportResult =
  | { ok: true; material: Material; sameTitle: boolean }
  | MaterialImportFailure

export type MaterialUpdateResult =
  | { ok: true; material: Material }
  | MaterialImportFailure

export type MaterialDeleteResult = { ok: true } | MaterialImportFailure

/** 词库中的一条词条；来源是导入时生成的词表资料。 */
export interface VocabEntry {
  id: string
  userId: string
  sourceMaterialId: string
  term: string
  normalizedTerm: string
  translation: string
  example: string
  tag: string
  createdAt: string
  updatedAt: string
}

/** CSV 解析后的一行；line 是记录在文件中的起始物理行号（1 起）。 */
export interface VocabCsvRow {
  line: number
  term: string
  normalizedTerm: string
  translation: string
  example: string
  tag: string
}

/** 服务端按去重后的唯一 term 统计：inserted + updated = total。 */
export interface VocabImportStats {
  inserted: number
  updated: number
  total: number
}

export type VocabImportResult =
  | { ok: true; material: Material; sameTitle: boolean; vocab: VocabImportStats }
  | MaterialImportFailure
