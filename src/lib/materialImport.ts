import type {
  MaterialDraft,
  MaterialDraftResult,
  MaterialImportErrorCode,
  MaterialImportFailure,
  MaterialImportInput,
  MaterialPreparedText,
  MaterialType,
} from '../types'

export const MATERIAL_MAX_CHARS = 50_000
export const MATERIAL_MAX_TITLE_CHARS = 100
export const MATERIAL_MAX_COUNT = 100

interface MaterialTypeOption {
  id: MaterialType
  label: string
  hint: string
}

export const MATERIAL_TYPES: readonly MaterialTypeOption[] = [
  { id: 'guide', label: '方法攻略', hint: '做题方法、提分思路' },
  { id: 'essay', label: '范文', hint: '写作范文与高分表达' },
  { id: 'topic', label: '话题素材', hint: '口语与写作话题语料' },
  { id: 'vocab', label: '词表', hint: '词汇清单与释义' },
  { id: 'mistake', label: '错题笔记', hint: '错题归因与复盘' },
]

export const MATERIAL_TYPE_LABELS: Record<MaterialType, string> = {
  guide: '方法攻略',
  essay: '范文',
  topic: '话题素材',
  vocab: '词表',
  mistake: '错题笔记',
}

/**
 * reason 是前端派生行为与展示文案的唯一依据，服务端 message 只在未知 reason 时兜底。
 * 例外：词表 CSV 导入会让服务端按行号生成动态 message（见 importVocabCsv），必须原样透传。
 */
export const MATERIAL_IMPORT_MESSAGES: Record<string, string> = {
  unauthorized: '请先登录后再导入资料',
  invalid_type: '请选择资料类型',
  empty_content: '资料内容为空，请粘贴内容后再导入',
  content_too_long: `内容超过单份 ${MATERIAL_MAX_CHARS} 字上限`,
  invalid_title: '请填写资料标题',
  title_too_long: `标题超过 ${MATERIAL_MAX_TITLE_CHARS} 字上限`,
  invalid_hash: '内容校验失败，请重试',
  duplicate_content: '这份资料已存在',
  quota_exceeded: `资料已满 ${MATERIAL_MAX_COUNT} 份，请先删除不需要的资料`,
  not_utf8: '请转存为 UTF-8 后重新导入',
  invalid_file_type: '请选择正确的文件类型',
  file_read_failed: '读取文件失败，请重试',
  file_missing: '请先选择文件',
  hash_unavailable: '当前浏览器无法计算内容校验值，请换用最新版浏览器',
  csv_missing_header: 'CSV 缺少表头：第一行必须是列名，且至少包含 term',
  csv_missing_term: 'CSV 表头缺少 term 列（至少需要 term，可选 translation / example / tag）',
  csv_too_many_rows: 'CSV 数据行超过单份 5000 行上限',
  csv_empty: 'CSV 没有数据行，表头下方至少需要一行词条',
  csv_row_invalid: 'CSV 有非法行，请按提示修正后重试',
}

/**
 * 编辑资料只覆盖本 RPC 会返回的 reason；未知 reason 才透传服务端 message。
 */
export const MATERIAL_UPDATE_MESSAGES: Record<string, string> = {
  unauthorized: '请先登录后再修改资料',
  invalid_title: '请填写资料标题',
  title_too_long: `标题超过 ${MATERIAL_MAX_TITLE_CHARS} 字上限`,
  material_not_found: '资料不存在或已被删除',
}

/**
 * 删除资料只覆盖本 RPC 会返回的 reason；未知 reason 才透传服务端 message。
 */
export const MATERIAL_DELETE_MESSAGES: Record<string, string> = {
  unauthorized: '请先登录后再删除资料',
  material_not_found: '资料不存在或已被删除',
}

const hasOwnReason = (messages: Record<string, string>, reason: string): boolean =>
  Object.prototype.hasOwnProperty.call(messages, reason)

/** 只认自有键，避免 reason 为 toString 等原型属性时误判为已知 reason。 */
export function hasMaterialReason(reason: string): boolean {
  return hasOwnReason(MATERIAL_IMPORT_MESSAGES, reason)
}

export function hasMaterialUpdateReason(reason: string): boolean {
  return hasOwnReason(MATERIAL_UPDATE_MESSAGES, reason)
}

export function hasMaterialDeleteReason(reason: string): boolean {
  return hasOwnReason(MATERIAL_DELETE_MESSAGES, reason)
}

export function materialFailure(
  error: MaterialImportErrorCode,
  reason: string | null,
  message?: string,
): MaterialImportFailure {
  const fallback = reason && hasMaterialReason(reason) ? MATERIAL_IMPORT_MESSAGES[reason] : undefined
  return {
    ok: false,
    error,
    reason,
    message: message ?? fallback ?? '导入失败，请稍后重试',
  }
}

export const isMaterialType = (value: unknown): value is MaterialType =>
  MATERIAL_TYPES.some((item) => item.id === value)

/** 字节级 UTF-8 解码；替换字符、非法字节序列都会抛错，统一转成 not_utf8。 */
export function decodeUtf8(
  bytes: Uint8Array,
): { ok: true; text: string } | MaterialImportFailure {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return { ok: true, text }
  } catch {
    return materialFailure('invalid_input', 'not_utf8')
  }
}

/** 入库前统一口径：去掉开头 BOM、CRLF/CR 转 LF、首尾 trim。 */
export function normalizeMaterialText(raw: string): string {
  return raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim()
}

/** 与 Postgres char_length 一致的码点计数，避免 emoji 被算成两个字符。 */
export const countMaterialChars = (text: string): number => Array.from(text).length

export type PreparedTextResult = ({ ok: true } & MaterialPreparedText) | MaterialImportFailure

/**
 * 粘贴文本的准备步骤。
 * 浏览器拿到的已经是解码后的字符串，乱码判断统一放在 prepareMaterialText。
 */
export function preparePastedText(raw: string): PreparedTextResult {
  return prepareMaterialText(raw)
}

/**
 * 适配器共用的纯文本准备：乱码判断、规范化、非空与字数上限。
 * txt / md / CSV 读文件时先 decodeUtf8(bytes)，再把结果交给本函数。
 */
export function prepareMaterialText(raw: string): PreparedTextResult {
  if (raw.includes('\uFFFD')) {
    return materialFailure('invalid_input', 'not_utf8')
  }

  const text = normalizeMaterialText(raw)
  const charCount = countMaterialChars(text)

  if (charCount === 0) {
    return materialFailure('invalid_input', 'empty_content')
  }
  if (charCount > MATERIAL_MAX_CHARS) {
    return materialFailure(
      'invalid_input',
      'content_too_long',
      `内容 ${charCount} 字，超过单份 ${MATERIAL_MAX_CHARS} 字上限`,
    )
  }

  return { ok: true, text, charCount }
}

export type MaterialFileKind = 'txt' | 'md' | 'csv'

/** 只按扩展名判断，accept 属性只是建议，用户仍可能选到别的文件。 */
export function materialFileKind(fileName: string): MaterialFileKind | null {
  if (/\.txt$/i.test(fileName.trim())) return 'txt'
  if (/\.md$/i.test(fileName.trim())) return 'md'
  if (/\.csv$/i.test(fileName.trim())) return 'csv'
  return null
}

/**
 * txt / md / csv 适配器：字节级 UTF-8 校验后交给共用的纯文本准备。
 * 文件口径的文案只在这里用 message 参数覆盖，不改全局 reason 映射。
 */
export async function readMaterialFile(file: File): Promise<PreparedTextResult> {
  let bytes: ArrayBuffer
  try {
    bytes = await file.arrayBuffer()
  } catch {
    return materialFailure('invalid_input', 'file_read_failed')
  }

  const decoded = decodeUtf8(new Uint8Array(bytes))
  if (!decoded.ok) return decoded

  const prepared = prepareMaterialText(decoded.text)
  if (prepared.ok) return prepared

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

/** 规范化纯文本的 SHA-256；浏览器不支持 Web Crypto 时返回 null。 */
export async function sha256Hex(text: string): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) return null

  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export const normalizeMaterialTitle = (value: string): string =>
  value.replace(/^\uFEFF/, '').replace(/\s+/g, ' ').trim()

/** 标题留空时取首个非空行，截 40 字，兜底「未命名资料」。 */
export function defaultMaterialTitle(text: string): string {
  const firstLine = text
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0)

  if (!firstLine) return '未命名资料'

  const chars = Array.from(firstLine)
  return chars.length > 40 ? chars.slice(0, 40).join('') : firstLine
}

/** 文件名去掉 .txt / .md / .csv 扩展名作为默认标题；超长按码点截断而不是拒绝。 */
export function defaultFileTitle(fileName: string): string {
  const stem = normalizeMaterialTitle(fileName.trim().replace(/\.(txt|md|csv)$/i, ''))
  if (!stem) return '未命名资料'

  const chars = Array.from(stem)
  return chars.length > MATERIAL_MAX_TITLE_CHARS
    ? chars.slice(0, MATERIAL_MAX_TITLE_CHARS).join('')
    : stem
}

/** 只校验长度与空值，失败时返回可直接展示的结构化失败。 */
export function validateMaterialTitle(title: string): MaterialImportFailure | null {
  const count = countMaterialChars(title)
  if (count === 0) {
    return materialFailure('invalid_input', 'invalid_title')
  }
  if (count > MATERIAL_MAX_TITLE_CHARS) {
    return materialFailure(
      'invalid_input',
      'title_too_long',
      `标题 ${count} 字，超过 ${MATERIAL_MAX_TITLE_CHARS} 字上限`,
    )
  }
  return null
}

/** 逗号（中英文）、顿号与换行分隔；去空、去重，保留用户输入的全部标签。 */
export function parseMaterialTags(raw: string): string[] {
  const seen = new Set<string>()
  const tags: string[] = []

  for (const piece of raw.split(/[,，、\n]/)) {
    const tag = piece.trim()
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    tags.push(tag)
  }

  return tags
}

/**
 * 落库前的最后一步：校验类型与标题、计算哈希、整理标签。
 * 四种导入方式在拿到规范化纯文本后都走这里，避免各写一套。
 */
export async function finalizeMaterialDraft(
  input: Pick<MaterialImportInput, 'type' | 'title' | 'tags'>,
  prepared: MaterialPreparedText,
): Promise<MaterialDraftResult> {
  if (!isMaterialType(input.type)) {
    return materialFailure('invalid_input', 'invalid_type')
  }

  const title = normalizeMaterialTitle(input.title) || defaultMaterialTitle(prepared.text)
  const titleFailure = validateMaterialTitle(title)
  if (titleFailure) return titleFailure

  const contentHash = await sha256Hex(prepared.text)
  if (!contentHash) {
    return materialFailure('unknown', 'hash_unavailable')
  }

  const draft: MaterialDraft = {
    type: input.type,
    title,
    tags: parseMaterialTags(input.tags),
    content: prepared.text,
    contentHash,
  }

  return { ok: true, draft }
}

/**
 * 粘贴方式的完整准备链路；调用方只按 reason 展示文案。
 */
export async function buildMaterialDraft(
  input: MaterialImportInput,
): Promise<MaterialDraftResult> {
  const prepared = preparePastedText(input.content)
  if (!prepared.ok) return prepared
  return finalizeMaterialDraft(input, prepared)
}
