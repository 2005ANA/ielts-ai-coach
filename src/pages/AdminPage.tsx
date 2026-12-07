import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Database,
  Download,
  FileSpreadsheet,
  FileUp,
  Gauge,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Users,
} from 'lucide-react'
import {
  deleteQuestionSet,
  fetchAdminOverview,
  fetchAdminQuestionSets,
  fieldTargets,
  importQuestionSet,
  sampleCsvContent,
  type AdminOverview,
  type AdminQuestionSetItem,
} from '../data/admin'
import {
  autoMapColumns,
  missingRequiredTargets,
  parseCsvFile,
  previewImport,
  type ColumnMapping,
  type ImportResult,
  type ImportTarget,
} from '../data/import'
import { subjectMap } from '../data/subjects'
import { useAuth } from '../context/AuthContext'
import { formatDate } from '../lib/format'
import { toUserMessage } from '../lib/api'
import { difficultyMeta } from '../lib/subjectStyle'
import { cn } from '../lib/cn'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'

const targetLabel = (target: ImportTarget): string =>
  fieldTargets.find((item) => item.value === target)?.label ?? target

const answerText = (answer: string | string[]): string =>
  Array.isArray(answer) ? answer.join(' / ') : answer

const questionTypeLabels = {
  single: '单选',
  multiple: '多选',
  fill: '填空',
} as const

const questionTypeText = (type: string): string =>
  type === 'single' || type === 'multiple' || type === 'fill'
    ? questionTypeLabels[type]
    : type

export function AdminPage() {
  const { user } = useAuth()
  const [fileName, setFileName] = useState('')
  const [dragging, setDragging] = useState(false)
  const [columns, setColumns] = useState<string[]>([])
  const [rows, setRows] = useState<string[][]>([])
  const [mapping, setMapping] = useState<ColumnMapping>([])
  const [parsing, setParsing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [parseError, setParseError] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [questionSets, setQuestionSets] = useState<AdminQuestionSetItem[]>([])
  const [setsLoading, setSetsLoading] = useState(true)
  const [setsError, setSetsError] = useState<string | null>(null)
  const [listVersion, setListVersion] = useState(0)
  const [expandedSetId, setExpandedSetId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [overviewLoading, setOverviewLoading] = useState(true)
  const [overviewError, setOverviewError] = useState<string | null>(null)
  const [overviewVersion, setOverviewVersion] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    setSetsLoading(true)
    setSetsError(null)

    fetchAdminQuestionSets()
      .then((sets) => {
        if (active) setQuestionSets(sets)
      })
      .catch((error: unknown) => {
        if (active) {
          setSetsError(toUserMessage(error, 'adminLoad'))
        }
      })
      .finally(() => {
        if (active) setSetsLoading(false)
      })

    return () => {
      active = false
    }
  }, [listVersion])

  useEffect(() => {
    let active = true
    setOverviewLoading(true)
    setOverviewError(null)

    fetchAdminOverview()
      .then((data) => {
        if (active) setOverview(data)
      })
      .catch((error: unknown) => {
        if (active) setOverviewError(toUserMessage(error, 'adminOverview'))
      })
      .finally(() => {
        if (active) setOverviewLoading(false)
      })

    return () => {
      active = false
    }
  }, [overviewVersion])

  const handleFile = async (file?: File) => {
    if (!file) return

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setParseError('目前只支持 CSV 文件，请先把 Excel 另存为 CSV')
      return
    }

    setFileName(file.name)
    setParsing(true)
    setParseError(null)
    setImportError(null)
    setResult(null)
    setColumns([])
    setRows([])
    setMapping([])

    try {
      const parsed = await parseCsvFile(file)
      setColumns(parsed.columns)
      setRows(parsed.rows)
      setMapping(autoMapColumns(parsed.columns))
    } catch (error) {
      setFileName('')
      setParseError(toUserMessage(error, 'parseCsv'))
    } finally {
      setParsing(false)
    }
  }

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    void handleFile(event.target.files?.[0])
    event.target.value = ''
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    void handleFile(event.dataTransfer.files?.[0])
  }

  const missingFields = useMemo(
    () => (columns.length > 0 ? missingRequiredTargets(mapping) : []),
    [columns.length, mapping],
  )

  const duplicateFields = useMemo(() => {
    const seen = new Set<ImportTarget>()
    const duplicates = new Set<string>()
    for (const target of mapping) {
      if (target === 'ignore' || target === 'options') continue
      if (seen.has(target)) duplicates.add(targetLabel(target))
      seen.add(target)
    }
    return [...duplicates]
  }, [mapping])

  const preview = useMemo(
    () => (rows.length > 0 ? previewImport(rows, mapping) : { rows: [], errors: [] }),
    [rows, mapping],
  )

  const canImport =
    Boolean(user) &&
    columns.length > 0 &&
    !parsing &&
    !importing &&
    parseError === null &&
    missingFields.length === 0 &&
    preview.rows.length > 0

  const downloadSample = () => {
    const blob = new Blob([`\uFEFF${sampleCsvContent}`], {
      type: 'text/csv;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 't06-sample.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const handleImport = async () => {
    if (!user) {
      setImportError('请先以管理员身份登录后再导入')
      return
    }
    if (!window.confirm(`将导入 ${preview.rows.length} 道题并创建一个题集，确认继续？`)) {
      return
    }

    setImporting(true)
    setImportError(null)
    setResult(null)

    try {
      const imported = await importQuestionSet({
        fileName,
        rows,
        mapping,
        userId: user.id,
      })
      setResult(imported)
      setListVersion((value) => value + 1)
    } catch (error) {
      setImportError(toUserMessage(error, 'adminImport'))
    } finally {
      setImporting(false)
    }
  }

  const handleDelete = async (set: AdminQuestionSetItem) => {
    if (
      !window.confirm(
        `确定删除题集「${set.title}」及其 ${set.questions.length} 道题吗？此操作不可恢复。`,
      )
    ) {
      return
    }

    setDeletingId(set.id)
    setSetsError(null)

    try {
      await deleteQuestionSet(set.id)
      setListVersion((value) => value + 1)
      setExpandedSetId((current) => (current === set.id ? null : current))
    } catch (error) {
      setSetsError(toUserMessage(error, 'adminDelete'))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Admin"
        title="题库管理"
        description="上传 CSV、映射字段并预览，确认后批量写入 Supabase 题库。"
        backTo="/"
        backLabel="返回首页"
        actions={<Badge tone="neutral">仅管理员 · 写入数据库</Badge>}
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 md:px-6">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                  <Users size={17} className="text-brand" />
                  用户与用量
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  读取 profiles / attempts / ai_usage；批改次数以本月 AI 调用行数计。
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setOverviewVersion((value) => value + 1)}
                disabled={overviewLoading}
              >
                <RefreshCw size={15} className={cn(overviewLoading && 'animate-spin')} />
                刷新
              </Button>
            </div>

            {overviewLoading && !overview ? (
              <div className="flex items-center justify-center gap-2 px-5 py-10 text-sm text-ink-muted md:px-6">
                <Loader2 size={16} className="animate-spin" />
                正在读取用户与用量…
              </div>
            ) : overviewError ? (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-danger-soft/30 px-5 py-4 md:px-6">
                <div className="flex items-start gap-2">
                  <AlertCircle size={16} className="mt-0.5 shrink-0 text-danger" />
                  <p className="text-sm text-ink-soft">{overviewError}</p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setOverviewVersion((value) => value + 1)}
                >
                  重试
                </Button>
              </div>
            ) : overview ? (
              <div className="space-y-4 px-5 py-4 md:px-6">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl border border-line bg-slate-50/60 p-3">
                    <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <Users size={14} /> 注册用户
                    </p>
                    <p className="mt-1 text-lg font-semibold tabular text-ink">
                      {overview.users.length}
                      <span className="ml-1 text-xs font-normal text-ink-muted">人</span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-slate-50/60 p-3">
                    <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <Gauge size={14} /> 本月 AI 批改
                    </p>
                    <p className="mt-1 text-lg font-semibold tabular text-ink">
                      {overview.month.calls}
                      <span className="ml-1 text-xs font-normal text-ink-muted">次</span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-slate-50/60 p-3">
                    <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <Database size={14} /> 本月 tokens
                    </p>
                    <p className="mt-1 text-lg font-semibold tabular text-ink">
                      {overview.month.tokensIn}
                      <span className="mx-1 text-xs font-normal text-ink-muted">/</span>
                      {overview.month.tokensOut}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-slate-50/60 p-3">
                    <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <Coins size={14} /> 本月估算成本
                    </p>
                    <p className="mt-1 text-lg font-semibold tabular text-ink">
                      ¥{overview.month.costCny.toFixed(4)}
                    </p>
                  </div>
                </div>

                <div>
                  <ProgressBar
                    value={overview.month.costCny}
                    max={100}
                    tone={overview.month.costCny >= 100 ? 'danger' : 'brand'}
                    size="sm"
                    label={`月度预算 ¥100 · 已用 ${Math.min(100, (overview.month.costCny / 100) * 100).toFixed(2)}%`}
                  />
                  <p className="mt-1.5 text-xs text-ink-muted">
                    本月模型：{overview.month.models.join('、') || '暂无调用'}
                  </p>
                </div>

                {overview.users.length === 0 ? (
                  <div className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-ink-muted">
                    还没有注册用户。
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-line">
                    <table className="w-full min-w-[560px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-line bg-slate-50/70 text-xs text-ink-muted">
                          <th className="px-4 py-2.5 font-medium">显示名</th>
                          <th className="px-4 py-2.5 font-medium">角色</th>
                          <th className="px-4 py-2.5 font-medium">注册时间</th>
                          <th className="px-4 py-2.5 font-medium">练习次数</th>
                          <th className="px-4 py-2.5 font-medium">本月批改</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {overview.users.map((item) => (
                          <tr key={item.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-2.5 font-medium text-ink">{item.displayName}</td>
                            <td className="px-4 py-2.5">
                              <Badge tone={item.role === 'admin' ? 'brand' : 'neutral'}>
                                {item.role === 'admin' ? '管理员' : '学员'}
                              </Badge>
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-xs text-ink-muted">
                              {formatDate(item.createdAt)}
                            </td>
                            <td className="px-4 py-2.5 tabular text-ink">{item.attemptCount}</td>
                            <td className="px-4 py-2.5 tabular text-ink">{item.aiCallCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : null}
          </Card>

          <Card className="p-5 md:p-6">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <UploadCloud size={18} />
              </span>
              <div>
                <h2 className="text-base font-semibold text-ink">上传题目文件</h2>
                <p className="text-xs text-ink-muted">支持 CSV，单文件不超过 5 MB；Excel 请先另存为 CSV。</p>
              </div>
            </div>

            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                if (!parsing) inputRef.current?.click()
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click()
              }}
              onDragOver={(event) => {
                event.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={cn(
                'mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors',
                dragging
                  ? 'border-brand bg-brand-soft/50'
                  : 'border-line bg-slate-50/60 hover:border-slate-300 hover:bg-slate-50',
              )}
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-brand shadow-card">
                {parsing ? <Loader2 size={22} className="animate-spin" /> : <FileUp size={22} />}
              </span>
              <p className="mt-3 text-sm font-medium text-ink">
                {parsing
                  ? '正在解析 CSV…'
                  : dragging
                    ? '松开以选择文件'
                    : '拖拽 CSV 到这里，或点击选择'}
              </p>
              <p className="mt-1 text-xs text-ink-muted">支持 .csv · 首行为表头 · 单文件不超过 5 MB</p>
              {fileName && (
                <span className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs text-ink shadow-card">
                  <FileSpreadsheet size={14} className="shrink-0 text-emerald-600" />
                  <span className="truncate">{fileName}</span>
                </span>
              )}
            </div>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={handleInput}
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <Button variant="ghost" size="sm" onClick={downloadSample}>
                <Download size={15} />
                下载示例 CSV
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => inputRef.current?.click()}
                  disabled={parsing}
                >
                  选择文件
                </Button>
              </div>
            </div>

            {parseError && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-100 bg-danger-soft/40 px-3 py-2.5">
                <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" />
                <p className="text-sm text-ink-soft">{parseError}</p>
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 md:px-6">
              <div>
                <h2 className="text-base font-semibold text-ink">字段映射</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  把每一列对应到题库字段；科目、题型、题干、答案为必填。
                </p>
              </div>
              <Badge tone="brand">{columns.length} 列</Badge>
            </div>

            {columns.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-ink-muted md:px-6">
                上传 CSV 后，这里会列出每一列并自动猜测映射。
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-line bg-slate-50/70 text-xs text-ink-muted">
                        <th className="px-5 py-2.5 font-medium md:px-6">CSV 列名</th>
                        <th className="px-5 py-2.5 font-medium md:px-6">映射到字段</th>
                        <th className="px-5 py-2.5 font-medium md:px-6">示例值</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {columns.map((column, index) => (
                        <tr key={`${column}-${index}`}>
                          <td className="px-5 py-2.5 font-medium text-ink md:px-6">{column}</td>
                          <td className="px-5 py-2 md:px-6">
                            <select
                              value={mapping[index] ?? 'ignore'}
                              onChange={(event) => {
                                const next = [...mapping]
                                next[index] = event.target.value as ImportTarget
                                setMapping(next)
                              }}
                              className="h-9 rounded-lg border border-line bg-white px-2.5 text-base text-ink outline-none focus:border-brand focus:ring-4 focus:ring-brand/10"
                            >
                              {fieldTargets.map((target) => (
                                <option key={target.value} value={target.value}>
                                  {target.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="max-w-[220px] truncate px-5 py-2.5 text-xs text-ink-muted md:px-6">
                            {rows[0]?.[index] || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {(missingFields.length > 0 || duplicateFields.length > 0) && (
                  <div className="space-y-1 border-t border-line bg-warn-soft/40 px-5 py-3 text-xs text-ink-soft md:px-6">
                    {missingFields.length > 0 && (
                      <p>必填字段尚未映射：{missingFields.join('、')}。</p>
                    )}
                    {duplicateFields.length > 0 && (
                      <p>以下字段被映射了多列，仅使用第一列：{duplicateFields.join('、')}。</p>
                    )}
                  </div>
                )}
              </>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 md:px-6">
              <div>
                <h2 className="text-base font-semibold text-ink">导入预览</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  展示前 5 行有效数据；校验失败的行会在导入时自动跳过。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="emerald">{preview.rows.length} 条有效</Badge>
                {preview.errors.length > 0 && (
                  <Badge tone="amber">{preview.errors.length} 行跳过</Badge>
                )}
                <Button size="sm" onClick={() => void handleImport()} disabled={!canImport}>
                  {importing ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      导入中…
                    </>
                  ) : (
                    <>
                      导入 {preview.rows.length} 条
                    </>
                  )}
                </Button>
              </div>
            </div>

            {preview.rows.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-ink-muted md:px-6">
                上传 CSV 并完成字段映射后，这里会显示有效行的预览。
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-slate-50/70 text-ink-muted">
                      <th className="whitespace-nowrap px-4 py-2.5 font-medium">行号</th>
                      <th className="whitespace-nowrap px-4 py-2.5 font-medium">科目</th>
                      <th className="whitespace-nowrap px-4 py-2.5 font-medium">题型</th>
                      <th className="whitespace-nowrap px-4 py-2.5 font-medium">题干</th>
                      <th className="whitespace-nowrap px-4 py-2.5 font-medium">选项</th>
                      <th className="whitespace-nowrap px-4 py-2.5 font-medium">答案</th>
                      <th className="whitespace-nowrap px-4 py-2.5 font-medium">难度</th>
                      <th className="whitespace-nowrap px-4 py-2.5 font-medium">时长</th>
                      <th className="whitespace-nowrap px-4 py-2.5 font-medium">音频</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {preview.rows.slice(0, 5).map((row) => (
                      <tr key={row.rowNumber} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5 tabular text-ink-muted">{row.rowNumber}</td>
                        <td className="px-4 py-2.5">
                          <Badge tone={subjectMap[row.subject].color}>
                            {subjectMap[row.subject].name}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-ink-soft">
                          {questionTypeLabels[row.type]}
                        </td>
                        <td className="max-w-[260px] truncate px-4 py-2.5 text-ink">{row.stem}</td>
                        <td className="max-w-[220px] truncate px-4 py-2.5 text-ink-soft">
                          {row.options.length > 0
                            ? row.options.map((option) => `${option.label}. ${option.text}`).join(' / ')
                            : '—'}
                        </td>
                        <td className="max-w-[160px] truncate px-4 py-2.5 font-medium text-ink">
                          {answerText(row.answer)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <Badge tone={difficultyMeta[row.difficulty].tone}>
                            {difficultyMeta[row.difficulty].label}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 tabular text-ink-soft">
                          {row.durationMin} 分钟
                        </td>
                        <td className="max-w-[180px] truncate px-4 py-2.5 text-ink-muted">
                          {row.audioUrl ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {preview.errors.length > 0 && (
              <div className="border-t border-line bg-warn-soft/30 px-5 py-3 md:px-6">
                <p className="text-xs font-medium text-ink">
                  共 {preview.errors.length} 行校验失败，导入时会跳过：
                </p>
                <ul className="mt-1.5 space-y-1 text-xs text-ink-soft">
                  {preview.errors.slice(0, 8).map((error) => (
                    <li key={`${error.rowNumber}-${error.message}`}>
                      第 {error.rowNumber} 行：{error.message}
                    </li>
                  ))}
                  {preview.errors.length > 8 && <li>…其余 {preview.errors.length - 8} 行省略</li>}
                </ul>
              </div>
            )}

            {importError && (
              <div className="flex items-start gap-2 border-t border-line bg-danger-soft/40 px-5 py-3 md:px-6">
                <AlertCircle size={16} className="mt-0.5 shrink-0 text-danger" />
                <p className="text-sm text-ink-soft">{importError}</p>
              </div>
            )}

            {result && (
              <div className="flex items-start gap-2 border-t border-line bg-accent-soft/50 px-5 py-3 md:px-6">
                <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600" />
                <div className="text-sm text-ink-soft">
                  <p>
                    成功导入 {result.imported} 行，失败/跳过 {result.skipped.length} 行。
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    题库列表已刷新；重复导入同一文件会创建新的题集。
                  </p>
                </div>
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 md:px-6">
              <div>
                <h2 className="text-base font-semibold text-ink">题库列表</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  直接读取 Supabase 的 question_sets / questions；删除操作由管理员 RLS 策略保护。
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="neutral">{questionSets.length} 个题集</Badge>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setListVersion((value) => value + 1)}
                  disabled={setsLoading}
                >
                  <RefreshCw size={15} className={cn(setsLoading && 'animate-spin')} />
                  刷新
                </Button>
              </div>
            </div>

            {setsLoading && questionSets.length === 0 ? (
              <div className="flex items-center justify-center gap-2 px-5 py-10 text-sm text-ink-muted md:px-6">
                <Loader2 size={16} className="animate-spin" />
                正在读取题库…
              </div>
            ) : (
              <>
                {setsError && (
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-danger-soft/30 px-5 py-4 md:px-6">
                    <div className="flex items-start gap-2">
                      <AlertCircle size={16} className="mt-0.5 shrink-0 text-danger" />
                      <p className="text-sm text-ink-soft">{setsError}</p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setListVersion((value) => value + 1)}
                    >
                      重试
                    </Button>
                  </div>
                )}
                {questionSets.length === 0 ? (
                  !setsError && (
                    <div className="px-5 py-10 text-center text-sm text-ink-muted md:px-6">
                      题库还没有题集，先通过上方 CSV 导入一套。
                    </div>
                  )
                ) : (
                  <ul className="divide-y divide-line">
                {questionSets.map((set) => {
                  const subject = subjectMap[set.subject]
                  const difficulty = difficultyMeta[set.difficulty]
                  const expanded = expandedSetId === set.id
                  return (
                    <li key={set.id}>
                      <div className="flex flex-wrap items-center gap-3 px-5 py-3.5 md:px-6">
                        <Badge tone={subject.color}>{subject.name}</Badge>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">{set.title}</p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                            <span>{set.typeLabel || '未标注题型'}</span>
                            <span>·</span>
                            <span>{set.questions.length} 道题</span>
                            <span>·</span>
                            <span>{formatDate(set.createdAt)}</span>
                          </p>
                        </div>
                        <Badge tone={difficulty.tone}>{difficulty.label}</Badge>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-expanded={expanded}
                          onClick={() => setExpandedSetId(expanded ? null : set.id)}
                        >
                          {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                          {expanded ? '收起' : '题目'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger hover:bg-danger-soft/60"
                          onClick={() => void handleDelete(set)}
                          disabled={deletingId === set.id}
                        >
                          {deletingId === set.id ? (
                            <Loader2 size={15} className="animate-spin" />
                          ) : (
                            <Trash2 size={15} />
                          )}
                          删除
                        </Button>
                      </div>
                      {expanded && (
                        <div className="border-t border-line bg-slate-50/50 px-5 py-3 md:px-6">
                          {set.questions.length === 0 ? (
                            <p className="text-xs text-ink-muted">这套题还没有题目记录。</p>
                          ) : (
                            <ol className="space-y-2">
                              {set.questions.map((question) => (
                                <li key={question.id} className="flex gap-3 text-xs">
                                  <span className="w-7 shrink-0 tabular text-ink-muted">
                                    {question.index}.
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-ink">{question.stem}</p>
                                    <p className="mt-0.5 text-ink-muted">
                                      {questionTypeText(question.type)} · {question.tag || '未打标签'}
                                    </p>
                                  </div>
                                </li>
                              ))}
                            </ol>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
                  </ul>
                )}
              </>
            )}
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <Card className="p-5">
            <h3 className="text-sm font-semibold text-ink">导入流程</h3>
            <ol className="mt-3 space-y-3">
              {[
                { icon: <FileUp size={15} />, title: '选择 CSV', desc: '拖拽或点击上传，首行作为表头' },
                { icon: <Layers size={15} />, title: '映射字段', desc: '把列对应到题干、答案等字段' },
                { icon: <Database size={15} />, title: '预览并导入', desc: '确认后写入题库并生成题集' },
              ].map((step, index) => (
                <li key={step.title} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                    {step.icon}
                  </span>
                  <span>
                    <span className="block text-sm font-medium text-ink">
                      {index + 1}. {step.title}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">{step.desc}</span>
                  </span>
                </li>
              ))}
            </ol>
          </Card>

          <Card className="p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldCheck size={16} className="text-emerald-600" />
              导入规则
            </h3>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-soft">
              <li>只支持 CSV；Excel 请先另存为 CSV。</li>
              <li>必填字段：科目、题型、题干、答案。</li>
              <li>题型仅支持填空、单选、多选；判断题会跳过。</li>
              <li>校验失败的行自动跳过，并在预览区汇总提示。</li>
              <li>音频链接写入题集 audio.url，练习页暂不播放网络音频。</li>
            </ul>
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-semibold text-ink">当前状态</h3>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-muted">已选文件</dt>
                <dd className="max-w-[170px] truncate font-medium text-ink">{fileName || '未选择'}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-muted">CSV 行数</dt>
                <dd className="font-medium tabular text-ink">{rows.length}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-muted">有效 / 跳过</dt>
                <dd className="font-medium tabular text-ink">
                  {preview.rows.length} / {preview.errors.length}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-muted">导入结果</dt>
                <dd
                  className={cn(
                    'font-medium tabular',
                    result ? 'text-emerald-600' : 'text-ink',
                  )}
                >
                  {importing
                    ? '导入中…'
                    : result
                      ? `成功 ${result.imported} / 失败 ${result.skipped.length}`
                      : '未开始'}
                </dd>
              </div>
            </dl>
          </Card>
        </aside>
      </div>
    </div>
  )
}
