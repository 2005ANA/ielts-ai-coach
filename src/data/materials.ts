import type {
  Material,
  MaterialDraft,
  MaterialImportErrorCode,
  MaterialImportResult,
} from '../types'
import { USER_ERROR_MESSAGES } from '../lib/api'
import { mapMaterialRow, type MaterialRow } from '../lib/mappers'
import { MATERIAL_IMPORT_MESSAGES, materialFailure } from '../lib/materialImport'
import { supabase } from '../lib/supabase'

const MATERIAL_COLUMNS = 'id, user_id, type, title, tags, char_count, created_at, updated_at'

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
  const { data, error } = await supabase
    .from('materials')
    .select(MATERIAL_COLUMNS)
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .returns<MaterialRow[]>()

  if (error) {
    console.error('加载资料库失败：', error.message)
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
    const knownReason = reason !== null && reason in MATERIAL_IMPORT_MESSAGES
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
