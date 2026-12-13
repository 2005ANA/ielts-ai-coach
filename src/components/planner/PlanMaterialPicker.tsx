import { BookOpen, RefreshCw } from 'lucide-react'
import type { Material } from '../../types'
import type { PlanMaterialPreview, PlanMaterialPreviewStatus } from '../../lib/planMaterials'
import type { PlanMaterialUsage } from '../../lib/api'
import { MATERIAL_TYPE_LABELS } from '../../lib/materialImport'
import { formatDate } from '../../lib/format'
import { cn } from '../../lib/cn'
import { Badge, type BadgeTone } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'

interface PlanMaterialPickerProps {
  materials: readonly Material[]
  selectedIds: ReadonlySet<string>
  onToggle: (id: string) => void
  preview: PlanMaterialPreview
  loading: boolean
  error: string
  onRetry: () => void
  disabled: boolean
  /** 仅真正调用 AI 成功的响应才带；缺失时底部「实际纳入」整行不显示。 */
  usage: PlanMaterialUsage | null
}

const STATUS_LABELS: Record<PlanMaterialPreviewStatus, string> = {
  included: '将纳入',
  truncated: '已截断至 2 万字',
  excluded: '未纳入（超出 2 万字）',
  unselected: '本次不使用',
}

const STATUS_TONES: Record<PlanMaterialPreviewStatus, BadgeTone> = {
  included: 'emerald',
  truncated: 'amber',
  excluded: 'danger',
  unselected: 'neutral',
}

const formatChars = (chars: number) => chars.toLocaleString('zh-CN')

/** 资料选择区：只影响规划内容，不改变计划结构与日期；无可用资料时整块不渲染。 */
export function PlanMaterialPicker({
  materials,
  selectedIds,
  onToggle,
  preview,
  loading,
  error,
  onRetry,
  disabled,
  usage,
}: PlanMaterialPickerProps) {
  if (loading) {
    return (
      <Card className="p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
          <BookOpen size={16} className="text-ink-muted" />
          本次规划资料
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-ink-muted">正在加载可参考资料…</p>
      </Card>
    )
  }

  if (error) {
    return (
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <BookOpen size={16} className="text-ink-muted" />
            本次规划资料
          </h2>
          <Badge tone="danger">加载失败</Badge>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-ink-muted">{error}</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          本次生成仍会继续，将不使用资料；计划结构与日期不受影响。
        </p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          <RefreshCw size={14} />
          重试
        </Button>
      </Card>
    )
  }

  if (materials.length === 0) return null

  const statusById = new Map(preview.entries.map((entry) => [entry.id, entry]))
  const noneSelected = preview.selectedCount === 0
  const showUsage = usage !== null && (usage.includedCount > 0 || preview.selectedCount > 0)
  const usageDrifted = usage !== null && usage.includedCount !== preview.includedCount

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <BookOpen size={16} className="text-ink-muted" />
            本次规划资料
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
            方法攻略与错题笔记会作为参考资料，只影响规划内容，不改变计划结构与日期。
          </p>
        </div>
        <Badge tone="brand">
          {noneSelected
            ? '本次不使用资料'
            : `本次将使用 ${preview.includedCount} 份资料、约 ${formatChars(preview.includedChars)} 字`}
        </Badge>
      </div>

      {preview.hasOverflow && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
          已超出 2 万字，较早的资料未纳入；可逐份取消或更新资料后重试。
        </p>
      )}

      <ul className="mt-3 space-y-2">
        {materials.map((material) => {
          const entry = statusById.get(material.id)
          const status = entry?.status ?? 'unselected'
          const checked = selectedIds.has(material.id)

          return (
            <li key={material.id}>
              <label
                className={cn(
                  'flex items-start gap-3 rounded-xl border border-line bg-slate-50/60 px-3 py-2.5 transition-colors',
                  disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:border-slate-300',
                )}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-brand"
                  checked={checked}
                  onChange={() => onToggle(material.id)}
                  disabled={disabled}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-ink">
                      {material.title}
                    </span>
                    <Badge tone="brand">{MATERIAL_TYPE_LABELS[material.type]}</Badge>
                    <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <span className="tabular">约 {formatChars(material.charCount)} 字</span>
                    <span aria-hidden="true">·</span>
                    <span>更新于 {formatDate(material.updatedAt)}</span>
                    {status === 'truncated' && entry && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700">
                          本次仅纳入约 {formatChars(entry.charCount)} 字
                        </span>
                      </>
                    )}
                  </span>
                </span>
              </label>
            </li>
          )
        })}
      </ul>

      {showUsage && usage && (
        <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-ink-muted">
          本次实际纳入 {usage.includedCount} 份、约 {formatChars(usage.includedChars)} 字
          {usageDrifted ? '（资料有更新，已按最新内容纳入）' : ''}
          {usage.truncatedIds.length > 0 ? `，其中 ${usage.truncatedIds.length} 份已截断` : ''}
        </p>
      )}
    </Card>
  )
}
