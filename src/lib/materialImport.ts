import type {
  MaterialDraft,
  MaterialDraftResult,
  MaterialImportErrorCode,
  MaterialImportFailure,
  MaterialImportInput,
  MaterialType,
} from '../types'

export const MATERIAL_MAX_CHARS = 50_000
export const MATERIAL_MAX_TITLE_CHARS = 100
export const MATERIAL_MAX_COUNT = 100
export const MATERIAL_MAX_TAGS = 20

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

/** reason 是前端派生行为与展示文案的唯一依据，服务端 message 只在未知 reason 时兜底。 */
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
  hash_unavailable: '当前浏览器无法计算内容校验值，请换用最新版浏览器',
}

export function materialFailure(
  error: MaterialImportErrorCode,
  reason: string | null,
  message?: string,
): MaterialImportFailure {
  const fallback = reason ? MATERIAL_IMPORT_MESSAGES[reason] : undefined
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

/**
 * 粘贴文本的准备步骤。
 * 浏览器拿到的已经是解码后的字符串，这里用“替换字符 U+FFFD”判断乱码；
 * 真正的字节级校验由 decodeUtf8 在读取 txt / md / CSV 文件时生效。
 */
export function preparePastedText(
  raw: string,
): { ok: true; text: string; charCount: number } | MaterialImportFailure {
  if (raw.includes('\uFFFD')) {
    return materialFailure('invalid_input', 'not_utf8')
  }

  const decoded = decodeUtf8(new TextEncoder().encode(raw))
  if (!decoded.ok) return decoded

  const text = normalizeMaterialText(decoded.text)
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

export function validateMaterialTitle(title: string): string | null {
  const count = countMaterialChars(title)
  if (count === 0) return MATERIAL_IMPORT_MESSAGES.invalid_title
  if (count > MATERIAL_MAX_TITLE_CHARS) {
    return `标题 ${count} 字，超过 ${MATERIAL_MAX_TITLE_CHARS} 字上限`
  }
  return null
}

/** 逗号（中英文）、顿号与换行分隔，去空去重，最多 20 个。 */
export function parseMaterialTags(raw: string): string[] {
  const seen = new Set<string>()
  const tags: string[] = []

  for (const piece of raw.split(/[,，、\n]/)) {
    const tag = piece.trim()
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    tags.push(tag)
    if (tags.length >= MATERIAL_MAX_TAGS) break
  }

  return tags
}

/**
 * 四种导入方式共用的落库前准备：校验类型 / 正文 / 标题，规范化文本并计算哈希。
 * 返回结构化失败，调用方只按 reason 展示文案。
 */
export async function buildMaterialDraft(
  input: MaterialImportInput,
): Promise<MaterialDraftResult> {
  if (!isMaterialType(input.type)) {
    return materialFailure('invalid_input', 'invalid_type')
  }

  const prepared = preparePastedText(input.content)
  if (!prepared.ok) return prepared

  const title = normalizeMaterialTitle(input.title) || defaultMaterialTitle(prepared.text)
  const titleError = validateMaterialTitle(title)
  if (titleError) {
    const tooLong = countMaterialChars(title) > MATERIAL_MAX_TITLE_CHARS
    return materialFailure('invalid_input', tooLong ? 'title_too_long' : 'invalid_title', titleError)
  }

  const contentHash = await sha256Hex(prepared.text)
  if (!contentHash) {
    return materialFailure('unknown', 'hash_unavailable')
  }

  const draft: MaterialDraft = {
    type: input.type,
    title,
    tags: parseMaterialTags(input.tags),
    content: prepared.text,
    charCount: prepared.charCount,
    contentHash,
  }

  return { ok: true, draft }
}
