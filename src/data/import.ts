import { parse as parseCsv } from 'papaparse'
import { supabase } from '../lib/supabase'
import type {
  Difficulty,
  QuestionOption,
  QuestionType,
  SubjectId,
} from '../types'

export type ImportTarget =
  | 'subject'
  | 'type'
  | 'stem'
  | 'options'
  | 'answer'
  | 'explanation'
  | 'audio'
  | 'difficulty'
  | 'duration'
  | 'ignore'

export type ColumnMapping = ImportTarget[]

export interface CsvParseResult {
  columns: string[]
  rows: string[][]
}

export interface ImportRowError {
  rowNumber: number
  message: string
}

export interface ImportPreviewRow {
  rowNumber: number
  subject: SubjectId
  type: Extract<QuestionType, 'single' | 'multiple' | 'fill'>
  stem: string
  options: QuestionOption[]
  answer: string | string[]
  explanation: string
  difficulty: Difficulty
  durationMin: number
  audioUrl: string | null
}

export interface ImportPreview {
  rows: ImportPreviewRow[]
  errors: ImportRowError[]
}

export interface ImportResult {
  imported: number
  skipped: ImportRowError[]
}

export interface ImportQuestionSetInput {
  fileName: string
  rows: string[][]
  mapping: ColumnMapping
  userId: string
}

const MAX_CSV_BYTES = 5 * 1024 * 1024

const subjectAliases: Record<string, SubjectId> = {
  listening: 'listening',
  听力: 'listening',
  reading: 'reading',
  阅读: 'reading',
  writing: 'writing',
  写作: 'writing',
  speaking: 'speaking',
  口语: 'speaking',
}

const typeAliases: Record<string, 'single' | 'multiple' | 'fill'> = {
  single: 'single',
  单选: 'single',
  单选题: 'single',
  multiple: 'multiple',
  多选: 'multiple',
  多选题: 'multiple',
  fill: 'fill',
  填空: 'fill',
  填空题: 'fill',
}

const difficultyAliases: Record<string, Difficulty> = {
  easy: 'easy',
  基础: 'easy',
  简单: 'easy',
  medium: 'medium',
  进阶: 'medium',
  中等: 'medium',
  hard: 'hard',
  挑战: 'hard',
  困难: 'hard',
}

const typeLabels: Record<'single' | 'multiple' | 'fill', string> = {
  single: '单选',
  multiple: '多选',
  fill: '填空',
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const normalizeText = (value: string): string => value.replace(/^\uFEFF/, '').trim()

export function missingRequiredTargets(mapping: ColumnMapping): string[] {
  const missing: string[] = []
  if (!mapping.includes('subject')) missing.push('科目')
  if (!mapping.includes('type')) missing.push('题型')
  if (!mapping.includes('stem')) missing.push('题干')
  if (!mapping.includes('answer')) missing.push('答案')
  return missing
}

export function parseCsvFile(file: File): Promise<CsvParseResult> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_CSV_BYTES) {
      reject(new Error('文件超过 5 MB，请拆分后再上传'))
      return
    }

    parseCsv<string[]>(file, {
      skipEmptyLines: 'greedy',
      complete: (results) => {
        if (results.errors.length > 0) {
          reject(new Error(`CSV 解析失败：${results.errors[0].message}`))
          return
        }

        const rawRows = results.data
        if (!Array.isArray(rawRows) || rawRows.length === 0) {
          reject(new Error('CSV 文件为空，请检查后重试'))
          return
        }

        const headerRow = rawRows[0]
        if (!Array.isArray(headerRow)) {
          reject(new Error('CSV 格式不正确：未读到表头'))
          return
        }

        const columns = headerRow.map((cell, index) => {
          const name = typeof cell === 'string' ? normalizeText(cell) : ''
          return name || `列 ${index + 1}`
        })

        const rows = rawRows.slice(1).map((row) =>
          Array.isArray(row) ? row.map((cell) => (typeof cell === 'string' ? cell.trim() : '')) : [],
        )

        if (rows.length === 0) {
          reject(new Error('CSV 只有表头，没有数据行'))
          return
        }

        resolve({ columns, rows })
      },
      error: (error: Error) => {
        reject(new Error(`CSV 解析失败：${error.message}`))
      },
    })
  })
}

export function autoMapColumns(columns: string[]): ColumnMapping {
  return columns.map((column) => {
    const name = column.toLowerCase().replace(/\s+/g, '')
    if (name.includes('科目') || name.includes('subject')) return 'subject'
    if (name.includes('题型') || name.includes('type')) return 'type'
    if (name.includes('题干') || name.includes('题目') || name.includes('stem')) return 'stem'
    if (name.includes('选项') || name.includes('option')) return 'options'
    if (name.includes('答案') || name.includes('answer')) return 'answer'
    if (name.includes('解析') || name.includes('explanation')) return 'explanation'
    if (name.includes('音频') || name.includes('audio')) return 'audio'
    if (name.includes('难度') || name.includes('difficulty')) return 'difficulty'
    if (name.includes('时长') || name.includes('duration')) return 'duration'
    return 'ignore'
  })
}

type RowParseResult =
  | { ok: true; row: ImportPreviewRow }
  | { ok: false; message: string }

const parseDifficulty = (value: string): Difficulty | null => {
  if (!value) return 'medium'
  return difficultyAliases[value.toLowerCase()] ?? null
}

const parseDuration = (value: string): number | null => {
  if (!value) return 20
  const duration = Number(value)
  if (!Number.isInteger(duration) || duration <= 0) return null
  return duration
}

const splitAnswerList = (value: string): string[] =>
  value
    .split(/[,，、|]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)

const parseRow = (
  cells: string[],
  mapping: ColumnMapping,
  rowNumber: number,
  expectedSubject: SubjectId | null,
): RowParseResult => {
  const read = (target: ImportTarget): string => {
    const index = mapping.indexOf(target)
    return index >= 0 ? (cells[index] ?? '').trim() : ''
  }

  const rawSubject = read('subject')
  const subject = subjectAliases[rawSubject.toLowerCase()]
  if (!subject) {
    return { ok: false, message: rawSubject ? `无法识别科目「${rawSubject}」` : '科目为空' }
  }
  if (expectedSubject && subject !== expectedSubject) {
    return {
      ok: false,
      message: `科目必须一致：本文件使用「${expectedSubject}」，当前行为「${subject}」`,
    }
  }

  const rawType = read('type')
  const type = typeAliases[rawType.toLowerCase()]
  if (!type) {
    if (rawType.includes('判断') || rawType.toLowerCase().includes('tfng')) {
      return { ok: false, message: '暂不支持判断题（题型仅支持 填空/单选/多选）' }
    }
    return { ok: false, message: rawType ? `无法识别题型「${rawType}」` : '题型为空' }
  }

  const stem = read('stem')
  if (!stem) return { ok: false, message: '题干为空' }

  const rawAnswer = read('answer')
  if (!rawAnswer) return { ok: false, message: '答案为空' }

  const optionIndices = mapping.flatMap((target, index) =>
    target === 'options' ? [index] : [],
  )
  const options: QuestionOption[] = []
  for (const index of optionIndices) {
    const text = (cells[index] ?? '').trim()
    if (!text) continue
    options.push({ label: String.fromCharCode(65 + options.length), text })
  }
  if (type !== 'fill' && options.length < 2) {
    return { ok: false, message: '选择题至少需要两个非空选项' }
  }

  let answer: string | string[]
  if (type === 'multiple') {
    const list = splitAnswerList(rawAnswer)
    if (list.length === 0) return { ok: false, message: '多选答案为空' }
    answer = list
  } else if (type === 'fill') {
    answer = rawAnswer.includes('|')
      ? rawAnswer
          .split('|')
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
      : rawAnswer
  } else {
    answer = rawAnswer
  }

  const difficulty = parseDifficulty(read('difficulty'))
  if (!difficulty) {
    return { ok: false, message: `无法识别难度「${read('difficulty')}」` }
  }

  const durationMin = parseDuration(read('duration'))
  if (durationMin === null) {
    return { ok: false, message: `时长必须是正整数分钟，当前为「${read('duration')}」` }
  }

  return {
    ok: true,
    row: {
      rowNumber,
      subject,
      type,
      stem,
      options: type === 'fill' ? [] : options,
      answer,
      explanation: read('explanation'),
      difficulty,
      durationMin,
      audioUrl: read('audio') || null,
    },
  }
}

export function previewImport(rows: string[][], mapping: ColumnMapping): ImportPreview {
  const preview: ImportPreview = { rows: [], errors: [] }
  let expectedSubject: SubjectId | null = null

  rows.forEach((cells, index) => {
    const rowNumber = index + 2
    const result = parseRow(cells, mapping, rowNumber, expectedSubject)
    if (!result.ok) {
      preview.errors.push({ rowNumber, message: result.message })
      return
    }
    expectedSubject = result.row.subject
    preview.rows.push(result.row)
  })

  return preview
}

export async function importQuestionSet({
  fileName,
  rows,
  mapping,
  userId,
}: ImportQuestionSetInput): Promise<ImportResult> {
  const missing = missingRequiredTargets(mapping)
  if (missing.length > 0) {
    throw new Error(`字段映射不完整，请先映射：${missing.join('、')}`)
  }

  const preview = previewImport(rows, mapping)
  if (preview.rows.length === 0) {
    throw new Error('没有可导入的有效行，请检查 CSV 内容与字段映射')
  }

  const firstRow = preview.rows[0]
  const audioRow = preview.rows.find((row) => row.audioUrl !== null) ?? null
  const title = fileName.replace(/\.csv$/i, '').trim() || 'CSV 导入题集'

  const { data, error } = await supabase
    .from('question_sets')
    .insert({
      subject: firstRow.subject,
      title,
      type_label: typeLabels[firstRow.type],
      difficulty: firstRow.difficulty,
      duration_min: firstRow.durationMin,
      description: `由 CSV 导入：${fileName}`,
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
    throw new Error(`创建题集失败：${error.message}`)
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
    const { error: rollbackError } = await supabase
      .from('question_sets')
      .delete()
      .eq('id', setId)
    if (rollbackError) {
      console.error('回滚题集失败：', rollbackError.message)
    }
    throw new Error(`写入题目失败：${questionError.message}`)
  }

  return { imported: questionRows.length, skipped: preview.errors }
}
