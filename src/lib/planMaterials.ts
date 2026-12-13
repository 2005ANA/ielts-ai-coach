import type { Material, MaterialType } from '../types'

/**
 * 与服务端 supabase/functions/ai-plan/materials.ts 保持一致：
 * 只把方法攻略与错题笔记作为规划参考资料，合计上限 2 万字，按更新时间从新到旧累计。
 */
export const PLAN_MATERIAL_TOTAL_LIMIT = 20_000

export const PLAN_MATERIAL_TYPES = ['guide', 'mistake'] as const
export type PlanMaterialType = (typeof PLAN_MATERIAL_TYPES)[number]

export const isPlanMaterialType = (type: MaterialType): type is PlanMaterialType =>
  PLAN_MATERIAL_TYPES.some((planType) => planType === type)

export type PlanMaterialPreviewStatus = 'included' | 'truncated' | 'excluded' | 'unselected'

export interface PlanMaterialPreviewEntry {
  id: string
  status: PlanMaterialPreviewStatus
  /** 实际纳入本次提示词的字数；未选中或被排除时为 0。 */
  charCount: number
  truncated: boolean
}

export interface PlanMaterialPreview {
  /** 与传入的 materials 同序，便于逐份标注状态。 */
  entries: PlanMaterialPreviewEntry[]
  selectedCount: number
  includedCount: number
  includedChars: number
  /** 有已选资料因合计超限未纳入。 */
  hasOverflow: boolean
}

/**
 * 前端预演服务端的排序与裁剪，结果只用于提示；真正纳入什么以服务端 materialUsage 为准。
 * 排序：updated_at desc，同一时间按 id asc；合计将超 2 万字时该份及更早的整份不纳入；
 * 单份自身超 2 万字时截断到 2 万字。
 */
export function simulatePlanMaterials(
  materials: readonly Material[],
  selectedIds: ReadonlySet<string>,
): PlanMaterialPreview {
  const planMaterials = materials.filter((material) => isPlanMaterialType(material.type))
  const selected = planMaterials.filter((material) => selectedIds.has(material.id))

  const ordered = [...selected].sort((a, b) => {
    if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1
    if (a.id === b.id) return 0
    return a.id < b.id ? -1 : 1
  })

  const statusById = new Map<string, PlanMaterialPreviewEntry>()
  let used = 0
  let overflow = false

  for (const material of ordered) {
    const chars = Number.isFinite(material.charCount)
      ? Math.max(0, Math.floor(material.charCount))
      : 0
    if (chars === 0) continue

    const truncated = chars > PLAN_MATERIAL_TOTAL_LIMIT
    const take = Math.min(chars, PLAN_MATERIAL_TOTAL_LIMIT)

    // 合计将超 2 万字：该份及更早的整份都不纳入，不再截取剩余额度。
    if (overflow || used + take > PLAN_MATERIAL_TOTAL_LIMIT) {
      overflow = true
      statusById.set(material.id, {
        id: material.id,
        status: 'excluded',
        charCount: 0,
        truncated: false,
      })
      continue
    }

    statusById.set(material.id, {
      id: material.id,
      status: truncated ? 'truncated' : 'included',
      charCount: take,
      truncated,
    })
    used += take
  }

  const entries = planMaterials.map<PlanMaterialPreviewEntry>((material) =>
    selectedIds.has(material.id)
      ? (statusById.get(material.id) ?? {
          id: material.id,
          status: 'excluded',
          charCount: 0,
          truncated: false,
        })
      : { id: material.id, status: 'unselected', charCount: 0, truncated: false },
  )

  const included = entries.filter(
    (entry) => entry.status === 'included' || entry.status === 'truncated',
  )

  return {
    entries,
    selectedCount: selected.length,
    includedCount: included.length,
    includedChars: used,
    hasOverflow: overflow,
  }
}
