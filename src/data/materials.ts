import type {
  Material,
  MaterialDeleteResult,
  MaterialDraft,
  MaterialImportErrorCode,
  MaterialImportResult,
  MaterialUpdateResult,
  VocabEntry,
  VocabImportResult,
  VocabImportStats,
} from '../types'
import { USER_ERROR_MESSAGES } from '../lib/api'
import {
  mapMaterialRow,
  mapVocabEntryRow,
  type MaterialRow,
  type VocabEntryRow,
} from '../lib/mappers'
import {
  hasMaterialDeleteReason,
  hasMaterialReason,
  hasMaterialUpdateReason,
  materialFailure,
  MATERIAL_DELETE_MESSAGES,
  MATERIAL_UPDATE_MESSAGES,
} from '../lib/materialImport'
import { supabase } from '../lib/supabase'
import { PLAN_MATERIAL_TYPES } from '../lib/planMaterials'

const MATERIAL_COLUMNS = 'id, user_id, type, title, tags, char_count, created_at, updated_at'

const VOCAB_ENTRY_COLUMNS =
  'id, user_id, source_material_id, term, normalized_term, translation, example, tag, created_at, updated_at'

const UNREADABLE_RESULT = '导入失败：服务端返回了无法识别的结果'

const IMPORT_ERROR_CODES: readonly MaterialImportErrorCode[] = [
  'unauthorized',
  'invalid_input',
  'duplicate',
  'limit_exceeded',
  'network_error',
  'unknown',
]

const toErrorCode = (value: unknown): MaterialImportErrorCode =>
  IMPORT_ERROR_CODES.some((code) => code === value) ? (value as MaterialImportErrorCode) : 'unknown'

/** 读取本人资料；RLS 已限制本人可见，这里再校验一次 user_id。 */
export async function fetchMaterials(userId: string): Promise<Material[]> {
  return readMaterialRows(
    supabase
      .from('materials')
      .select(MATERIAL_COLUMNS)
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .returns<MaterialRow[]>(),
    userId,
    '加载资料库失败',
  )
}

/**
 * 规划页只读方法攻略与错题笔记，按更新时间从新到旧，供生成前选择参考资料。
 * 正文不读到前端：请求只回传 ID，服务端按登录用户重新读取并裁剪。
 */
export async function fetchPlanningMaterials(userId: string): Promise<Material[]> {
  return readMaterialRows(
    supabase
      .from('materials')
      .select(MATERIAL_COLUMNS)
      .eq('user_id', userId)
      .in('type', PLAN_MATERIAL_TYPES)
      .order('updated_at', { ascending: false })
      .order('id', { ascending: true })
      .returns<MaterialRow[]>(),
    userId,
    '加载规划资料失败',
  )
}

async function readMaterialRows(
  rowsPromise: PromiseLike<{ data: MaterialRow[] | null; error: { message: string } | null }>,
  userId: string,
  logLabel: string,
): Promise<Material[]> {
  const { data, error } = await rowsPromise

  if (error) {
    console.error(`${logLabel}：`, error.message)
    throw new Error(USER_ERROR_MESSAGES.loadMaterials)
  }

  const materials: Material[] = []
  for (const row of data ?? []) {
    const material = mapMaterialRow(row)
    if (material && material.userId === userId) materials.push(material)
  }

  return materials
}

/**
 * 写入统一走 import_material RPC：服务端在同一事务内加锁、校验、查重、限额并落库。
 * 前端只按返回的 reason 派生文案，不比对 message 内容。
 */
export async function importMaterial(
  userId: string,
  draft: MaterialDraft,
): Promise<MaterialImportResult> {
  const { data, error } = await supabase.rpc('import_material', {
    p_user_id: userId,
    p_type: draft.type,
    p_title: draft.title,
    p_tags: draft.tags,
    p_content: draft.content,
    p_content_hash: draft.contentHash,
  })

  if (error) {
    console.error('导入资料失败：', error.message)
    // 并发导入时唯一键兜底，语义仍是「这份资料已存在」。
    if (error.code === '23505') {
      return materialFailure('duplicate', 'duplicate_content')
    }
    return materialFailure('network_error', null, '导入失败，请稍后重试')
  }

  const envelope: unknown = data
  if (typeof envelope !== 'object' || envelope === null) {
    return materialFailure('unknown', null, UNREADABLE_RESULT)
  }

  const result = envelope as Record<string, unknown>

  if (result.ok === false) {
    const code = toErrorCode(result.error)
    const reason = typeof result.reason === 'string' ? result.reason : null
    const serverMessage = typeof result.message === 'string' ? result.message : undefined
    const knownReason = reason !== null && hasMaterialReason(reason)
    return materialFailure(code, reason, knownReason ? undefined : serverMessage)
  }

  if (result.ok !== true) {
    return materialFailure('unknown', null, UNREADABLE_RESULT)
  }

  const material = mapMaterialRow(result.material)
  if (!material || material.userId !== userId) {
    return materialFailure('unknown', null, '导入失败：服务端返回了无法识别的资料')
  }

  return { ok: true, material, sameTitle: result.sameTitle === true }
}

/**
 * 编辑资料只走 update_material_meta RPC：服务端校验登录与归属后
 * 只更新 title / tags，正文、类型与 content_hash 保持不变。
 */
export async function updateMaterialMeta(
  userId: string,
  materialId: string,
  title: string,
  tags: string[],
): Promise<MaterialUpdateResult> {
  const { data, error } = await supabase.rpc('update_material_meta', {
    p_user_id: userId,
    p_material_id: materialId,
    p_title: title,
    p_tags: tags,
  })

  if (error) {
    console.error('更新资料失败：', error.message)
    return materialFailure('network_error', null, '保存失败，请稍后重试')
  }

  const envelope: unknown = data
  if (typeof envelope !== 'object' || envelope === null) {
    return materialFailure('unknown', null, '保存失败：服务端返回了无法识别的结果')
  }

  const result = envelope as Record<string, unknown>

  if (result.ok === false) {
    const code = toErrorCode(result.error)
    const reason = typeof result.reason === 'string' ? result.reason : null
    const serverMessage = typeof result.message === 'string' ? result.message : undefined
    const knownReason = reason !== null && hasMaterialUpdateReason(reason)
    return materialFailure(
      code,
      reason,
      knownReason ? MATERIAL_UPDATE_MESSAGES[reason] : (serverMessage ?? '保存失败，请稍后重试'),
    )
  }

  if (result.ok !== true) {
    return materialFailure('unknown', null, '保存失败：服务端返回了无法识别的结果')
  }

  const material = mapMaterialRow(result.material)
  if (!material || material.userId !== userId) {
    return materialFailure('unknown', null, '保存失败：服务端返回了无法识别的资料')
  }

  return { ok: true, material }
}

/**
 * 删除资料只走 delete_material RPC：服务端校验登录与归属后删除 materials 行，
 * 词条由 0008 的外键级联删除；不存在与非本人返回同一结果。
 */
export async function deleteMaterial(
  userId: string,
  materialId: string,
): Promise<MaterialDeleteResult> {
  const { data, error } = await supabase.rpc('delete_material', {
    p_user_id: userId,
    p_material_id: materialId,
  })

  if (error) {
    console.error('删除资料失败：', error.message)
    return materialFailure('network_error', null, '删除失败，请稍后重试')
  }

  const envelope: unknown = data
  if (typeof envelope !== 'object' || envelope === null) {
    return materialFailure('unknown', null, '删除失败：服务端返回了无法识别的结果')
  }

  const result = envelope as Record<string, unknown>

  if (result.ok === false) {
    const code = toErrorCode(result.error)
    const reason = typeof result.reason === 'string' ? result.reason : null
    const serverMessage = typeof result.message === 'string' ? result.message : undefined
    const knownReason = reason !== null && hasMaterialDeleteReason(reason)
    return materialFailure(
      code,
      reason,
      knownReason ? MATERIAL_DELETE_MESSAGES[reason] : (serverMessage ?? '删除失败，请稍后重试'),
    )
  }

  if (result.ok !== true) {
    return materialFailure('unknown', null, '删除失败：服务端返回了无法识别的结果')
  }

  return { ok: true }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

/**
 * 列表页一次拿全部 vocab 类型资料的词条数。
 * RPC 是 security definer，内部再校验 auth.uid() 与 p_user_id 一致。
 */
export async function fetchVocabEntryCounts(userId: string): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc('list_vocab_entry_counts', {
    p_user_id: userId,
  })

  if (error) {
    console.error('加载词条数失败：', error.message)
    throw new Error(USER_ERROR_MESSAGES.loadMaterials)
  }

  if (!Array.isArray(data)) {
    console.error('加载词条数失败：服务端返回了无法识别的结果')
    throw new Error(USER_ERROR_MESSAGES.loadMaterials)
  }

  const counts: Record<string, number> = {}
  for (const row of data as unknown[]) {
    if (!isRecord(row) || typeof row.material_id !== 'string') continue

    const raw = row.entry_count
    const count =
      typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : Number.NaN

    if (!Number.isInteger(count) || count < 0) continue
    counts[row.material_id] = count
  }

  return counts
}

const VOCAB_ENTRY_PAGE_SIZE = 1000
const VOCAB_ENTRY_MAX_PAGES = 10

/**
 * 按来源查看词条；RLS 已限制本人可见，这里再校验 user_id 与来源归属。
 * PostgREST 单次返回行数有上限，这里分页取全量，保证弹窗计数与 RPC 统计一致。
 */
export async function fetchVocabEntries(
  userId: string,
  materialId: string,
): Promise<VocabEntry[]> {
  const entries: VocabEntry[] = []

  for (let page = 0; page < VOCAB_ENTRY_MAX_PAGES; page += 1) {
    const from = page * VOCAB_ENTRY_PAGE_SIZE
    const { data, error } = await supabase
      .from('vocab_entries')
      .select(VOCAB_ENTRY_COLUMNS)
      .eq('user_id', userId)
      .eq('source_material_id', materialId)
      .order('term', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + VOCAB_ENTRY_PAGE_SIZE - 1)
      .returns<VocabEntryRow[]>()

    if (error) {
      console.error('加载词条失败：', error.message)
      throw new Error(USER_ERROR_MESSAGES.loadVocabEntries)
    }

    const rows = data ?? []
    for (const row of rows) {
      const entry = mapVocabEntryRow(row)
      if (entry && entry.userId === userId && entry.sourceMaterialId === materialId) {
        entries.push(entry)
      }
    }

    if (rows.length < VOCAB_ENTRY_PAGE_SIZE) return entries
  }

  return entries
}

const readVocabStats = (value: unknown): VocabImportStats | null => {
  if (!isRecord(value) || !isCount(value.inserted) || !isCount(value.updated)) return null

  const total = isCount(value.total) ? value.total : value.inserted + value.updated
  return { inserted: value.inserted, updated: value.updated, total }
}

/**
 * 词表 CSV 写入走 import_vocab_csv RPC：服务端在同一事务内解析、校验、查重、
 * 限额并写入资料与词条；任意一行非法时整份回滚。
 * 服务端返回的动态 message（带行号）必须透传，不能被静态 reason 文案覆盖。
 */
export async function importVocabCsv(
  userId: string,
  draft: MaterialDraft,
): Promise<VocabImportResult> {
  if (draft.type !== 'vocab') {
    return materialFailure('invalid_input', 'invalid_type')
  }

  const { data, error } = await supabase.rpc('import_vocab_csv', {
    p_user_id: userId,
    p_title: draft.title,
    p_tags: draft.tags,
    p_content: draft.content,
    p_content_hash: draft.contentHash,
  })

  if (error) {
    console.error('导入词表失败：', error.message)
    if (error.code === '23505') {
      return materialFailure('duplicate', 'duplicate_content')
    }
    return materialFailure('network_error', null, '导入失败，请稍后重试')
  }

  const envelope: unknown = data
  if (!isRecord(envelope)) {
    return materialFailure('unknown', null, UNREADABLE_RESULT)
  }

  if (envelope.ok === false) {
    const code = toErrorCode(envelope.error)
    const reason = typeof envelope.reason === 'string' ? envelope.reason : null
    const serverMessage =
      typeof envelope.message === 'string' && envelope.message ? envelope.message : undefined
    return materialFailure(code, reason, serverMessage)
  }

  if (envelope.ok !== true) {
    return materialFailure('unknown', null, UNREADABLE_RESULT)
  }

  const material = mapMaterialRow(envelope.material)
  if (!material || material.userId !== userId) {
    return materialFailure('unknown', null, '导入失败：服务端返回了无法识别的资料')
  }

  const vocab = readVocabStats(envelope.vocab)
  if (!vocab) {
    return materialFailure('unknown', null, '导入失败：服务端返回了无法识别的词条统计')
  }

  return {
    ok: true,
    material,
    sameTitle: envelope.sameTitle === true,
    vocab,
  }
}
