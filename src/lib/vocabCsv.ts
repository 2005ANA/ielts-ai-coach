import type {
  MaterialImportFailure,
  VocabCsvRow,
} from '../types'
import {
  countMaterialChars,
  decodeUtf8,
  MATERIAL_MAX_CHARS,
  materialFailure,
  normalizeMaterialText,
  prepareMaterialText,
} from './materialImport'

/** 单份 CSV 的数据行上限；与 0008_import_vocab_csv 保持一致。 */
export const VOCAB_MAX_ROWS = 5000
export const VOCAB_MAX_TERM_CHARS = 200
export const VOCAB_MAX_TRANSLATION_CHARS = 1000
export const VOCAB_MAX_EXAMPLE_CHARS = 2000
export const VOCAB_MAX_TAG_CHARS = 100

/**
 * 与 0008 的 v_space_chars 对齐：ASCII 空白 + NBSP + 全角空格 + BOM。
 * 不用 JS 的 \s，避免两个端的「空白」定义出现偏差。
 */
const SPACE_CLASS = '[ \\t\\n\\r\\f\\u000b\\u00a0\\u3000\\ufeff]'
const TRIM_EDGES = new RegExp(`^${SPACE_CLASS}+|${SPACE_CLASS}+$`, 'g')
const COLLAPSE_SPACES = new RegExp(`${SPACE_CLASS}+`, 'g')
const BLANK_FIELD = new RegExp(`^${SPACE_CLASS}*$`)

const trimEdges = (value: string): string => value.replace(TRIM_EDGES, '')

/** 与 0008 的 lower(regexp_replace(...)) 一致：去边缘空白、合并连续空白、转小写。 */
export const normalizeVocabTerm = (term: string): string =>
  trimEdges(term).replace(COLLAPSE_SPACES, ' ').toLowerCase()

export interface CsvRecord {
  /** 记录起始的物理行号（1 起）；引号内换行也计入物理行。 */
  line: number
  fields: string[]
  /** 记录中出现过逗号或引号；纯空白行必须是 false + 单字段。 */
  special: boolean
  unterminated: boolean
}

/**
 * 最小 RFC 4180 记录扫描：支持引号包裹、"" 转义与引号内换行。
 * 与 0008 的字符级状态机逐句对应，行号口径一致。
 */
export function parseCsvRecords(text: string): CsvRecord[] {
  const chars = Array.from(text)
  const records: CsvRecord[] = []
  let line = 1
  let recordLine = 1
  let started = false
  let special = false
  let inQuotes = false
  let field = ''
  let fields: string[] = []

  const closeRecord = (unterminated: boolean) => {
    records.push({ line: recordLine, fields: [...fields, field], special, unterminated })
    fields = []
    field = ''
    started = false
    special = false
  }

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i]

    if (!started) {
      started = true
      recordLine = line
    }

    if (inQuotes) {
      if (ch === '"') {
        if (chars[i + 1] === '"') {
          field += '"'
          i += 1
          continue
        }
        inQuotes = false
        continue
      }
      if (ch === '\n') line += 1
      field += ch
      continue
    }

    if (ch === '"') {
      inQuotes = true
      special = true
      continue
    }

    if (ch === ',') {
      fields.push(field)
      field = ''
      special = true
      continue
    }

    if (ch === '\n') {
      closeRecord(false)
      line += 1
      continue
    }

    field += ch
  }

  if (started) closeRecord(inQuotes)
  return records
}

export interface ParsedVocabCsv {
  ok: true
  /** 所有通过校验的数据行（未去重）。 */
  rows: VocabCsvRow[]
  /** 按规范化 term 去重后的结果；位置沿用首次出现，值为最后一次出现的行。 */
  uniqueRows: VocabCsvRow[]
  rowCount: number
  uniqueCount: number
}

export type VocabCsvParseResult = ParsedVocabCsv | MaterialImportFailure

const rowFailure = (reason: string, message: string): MaterialImportFailure =>
  materialFailure('invalid_input', reason, message)

/**
 * 解析并整份校验 CSV；首个错误即返回，错误顺序与 0008 完全一致：
 * 表头 → term 列 → 行数超限 → 空表 → 逐行（引号未闭合 → term 空 → 各列超长）。
 */
export function parseVocabCsv(raw: string): VocabCsvParseResult {
  const records = parseCsvRecords(normalizeMaterialText(raw))

  let header: string[] | null = null
  let headerLine = 0
  let termIndex = -1
  let translationIndex = -1
  let exampleIndex = -1
  let tagIndex = -1

  let rowCount = 0
  let rowError: string | null = null
  const rows: VocabCsvRow[] = []

  for (const record of records) {
    if (!record.special && record.fields.length === 1 && BLANK_FIELD.test(record.fields[0])) {
      continue
    }

    if (header === null) {
      if (record.unterminated) {
        return rowFailure(
          'csv_missing_header',
          `第 ${record.line} 行：表头引号未闭合，无法识别列名`,
        )
      }

      header = record.fields
      headerLine = record.line

      header.forEach((cell, index) => {
        const key = trimEdges(cell).toLowerCase()
        if (key === 'term' && termIndex < 0) termIndex = index
        else if (key === 'translation' && translationIndex < 0) translationIndex = index
        else if (key === 'example' && exampleIndex < 0) exampleIndex = index
        else if (key === 'tag' && tagIndex < 0) tagIndex = index
      })

      if (termIndex < 0) {
        return rowFailure(
          'csv_missing_term',
          `第 ${headerLine} 行：表头缺少 term 列（至少需要 term，可选 translation / example / tag）`,
        )
      }

      continue
    }

    rowCount += 1

    // 首个错误固定下来，后续行仍计数，保证「行数超限」优先于行内容错误。
    if (rowError !== null) continue

    if (record.unterminated) {
      rowError = `第 ${record.line} 行：引号未闭合`
      continue
    }

    const cell = (index: number): string =>
      index < 0 ? '' : trimEdges(record.fields[index] ?? '')

    const term = cell(termIndex)
    const translation = cell(translationIndex)
    const example = cell(exampleIndex)
    const tag = cell(tagIndex)

    const termChars = Array.from(term).length
    const translationChars = Array.from(translation).length
    const exampleChars = Array.from(example).length
    const tagChars = Array.from(tag).length

    if (termChars === 0) {
      rowError = `第 ${record.line} 行：term 不能为空`
    } else if (termChars > VOCAB_MAX_TERM_CHARS) {
      rowError = `第 ${record.line} 行：term 超过 ${VOCAB_MAX_TERM_CHARS} 字`
    } else if (translationChars > VOCAB_MAX_TRANSLATION_CHARS) {
      rowError = `第 ${record.line} 行：translation 超过 ${VOCAB_MAX_TRANSLATION_CHARS} 字`
    } else if (exampleChars > VOCAB_MAX_EXAMPLE_CHARS) {
      rowError = `第 ${record.line} 行：example 超过 ${VOCAB_MAX_EXAMPLE_CHARS} 字`
    } else if (tagChars > VOCAB_MAX_TAG_CHARS) {
      rowError = `第 ${record.line} 行：tag 超过 ${VOCAB_MAX_TAG_CHARS} 字`
    }

    if (rowError !== null) continue

    rows.push({
      line: record.line,
      term,
      normalizedTerm: normalizeVocabTerm(term),
      translation,
      example,
      tag,
    })
  }

  if (header === null) {
    return rowFailure('csv_missing_header', 'CSV 缺少表头：第一行必须是列名，且至少包含 term')
  }

  if (rowCount > VOCAB_MAX_ROWS) {
    return materialFailure(
      'limit_exceeded',
      'csv_too_many_rows',
      `CSV 共 ${rowCount} 行数据，超过单份 ${VOCAB_MAX_ROWS} 行上限`,
    )
  }

  if (rowCount === 0) {
    return rowFailure('csv_empty', 'CSV 没有数据行，表头下方至少需要一行词条')
  }

  if (rowError !== null) {
    return rowFailure('csv_row_invalid', rowError)
  }

  const uniqueRows: VocabCsvRow[] = []
  const positionByTerm = new Map<string, number>()
  for (const row of rows) {
    const position = positionByTerm.get(row.normalizedTerm)
    if (position === undefined) {
      positionByTerm.set(row.normalizedTerm, uniqueRows.length)
      uniqueRows.push(row)
    } else {
      uniqueRows[position] = { ...row, line: uniqueRows[position].line }
    }
  }

  if (uniqueRows.length === 0) {
    return rowFailure('csv_empty', 'CSV 没有数据行，表头下方至少需要一行词条')
  }

  return { ok: true, rows, uniqueRows, rowCount, uniqueCount: uniqueRows.length }
}

export type VocabCsvReadResult =
  | {
      ok: true
      text: string
      charCount: number
      parsed: ParsedVocabCsv
    }
  | MaterialImportFailure

/** CSV 文件口径：字节级 UTF-8 校验 → 与粘贴共用的文本准备 → 整份解析。 */
export async function readVocabCsvFile(file: File): Promise<VocabCsvReadResult> {
  let bytes: ArrayBuffer
  try {
    bytes = await file.arrayBuffer()
  } catch {
    return materialFailure('invalid_input', 'file_read_failed')
  }

  const decoded = decodeUtf8(new Uint8Array(bytes))
  if (!decoded.ok) return decoded

  const prepared = prepareMaterialText(decoded.text)
  if (!prepared.ok) {
    if (prepared.reason === 'empty_content') {
      return materialFailure('invalid_input', 'empty_content', '文件内容为空，请换一份文件')
    }
    if (prepared.reason === 'content_too_long') {
      const charCount = countMaterialChars(normalizeMaterialText(decoded.text))
      return materialFailure(
        'invalid_input',
        'content_too_long',
        `文件内容 ${charCount} 字，超过单份 ${MATERIAL_MAX_CHARS} 字上限`,
      )
    }
    return prepared
  }

  const parsed = parseVocabCsv(prepared.text)
  if (!parsed.ok) return parsed

  return { ok: true, text: prepared.text, charCount: prepared.charCount, parsed }
}
