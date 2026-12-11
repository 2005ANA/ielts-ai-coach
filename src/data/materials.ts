import type {
  Material,
  MaterialDraft,
  MaterialImportErrorCode,
  MaterialImportResult,
} from '../types'
import { USER_ERROR_MESSAGES } from '../lib/api'
import { mapMaterialRow, type MaterialRow } from '../lib/mappers'
import {
  isMaterialType,
  MATERIAL_IMPORT_MESSAGES,
  materialFailure,
} from '../lib/materialImport'
import { supabase } from '../lib/supabase'

const MATERIAL_COLUMNS = 'id, user_id, type, title, tags, char_count, created_at, updated_at'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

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
    if (row.user_id !== userId) continue
    const material = mapMaterialRow(row)
    if (material) materials.push(material)
  }

  return materials
}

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

const toMaterialRow = (value: unknown): MaterialRow | null => {
  if (!isRecord(value)) return null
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
    user_id: value.user_id,
    type: value.type,
    title: value.title,
    tags: Array.isArray(value.tags)
      ? value.tags.filter((tag): tag is string => typeof tag === 'string')
      : null,
    char_count: value.char_count,
    created_at: value.created_at,
    updated_at: value.updated_at,
  }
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
    return materialFailure('network_error', null, '导入失败，请稍后重试')
  }

  const envelope: unknown = data
  if (!isRecord(envelope)) {
    return materialFailure('unknown', null, '导入失败：服务端返回了无法识别的结果')
  }

  if (envelope.ok === false) {
    const code = toErrorCode(envelope.error)
    const reason = typeof envelope.reason === 'string' ? envelope.reason : null
    const serverMessage = typeof envelope.message === 'string' ? envelope.message : undefined
    return materialFailure(
      code,
      reason,
      reason && MATERIAL_IMPORT_MESSAGES[reason] ? undefined : serverMessage,
    )
  }

  if (envelope.ok !== true) {
    return materialFailure('unknown', null, '导入失败：服务端返回了无法识别的结果')
  }

  const row = toMaterialRow(envelope.material)
  const material = row ? mapMaterialRow(row) : null
  if (!material || material.userId !== userId) {
    return materialFailure('unknown', null, '导入失败：服务端返回了无法识别的资料')
  }

  return { ok: true, material, sameTitle: envelope.sameTitle === true }
}
