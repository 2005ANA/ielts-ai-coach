import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FileUp,
  Layers,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react'
import type { ImportRow } from '../types'
import { csvColumns, fieldTargets, managedQuestions, previewRows, sampleMapping } from '../data/admin'
import { subjectMap } from '../data/subjects'
import { difficultyMeta } from '../lib/subjectStyle'
import { cn } from '../lib/cn'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'

export function AdminPage() {
  const [fileName, setFileName] = useState('')
  const [dragging, setDragging] = useState(false)
  const [mapping, setMapping] = useState<string[]>(sampleMapping)
  const [importedCount, setImportedCount] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleFile = (file?: File) => {
    if (!file) return
    setFileName(file.name)
    setImportedCount(0)
  }

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    handleFile(event.target.files?.[0])
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    handleFile(event.dataTransfer.files?.[0])
  }

  const runImport = () => {
    if (!fileName) return
    setImportedCount(previewRows.length)
  }

  return (
    <div>
      <PageHeader
        eyebrow="Admin"
        title="题库管理演示"
        description="模拟 CSV 上传、字段映射与导入预览，用于展示后台流程。阶段一不会解析文件，也不会写入任何数据库。"
        backTo="/"
        backLabel="返回首页"
        actions={<Badge tone="neutral">仅界面演示 · 无后端</Badge>}
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <Card className="p-5 md:p-6">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <UploadCloud size={18} />
              </span>
              <div>
                <h2 className="text-base font-semibold text-ink">上传题目文件</h2>
                <p className="text-xs text-ink-muted">支持 CSV / XLSX 的交互演示，实际不会读取文件内容。</p>
              </div>
            </div>

            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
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
                <FileUp size={22} />
              </span>
              <p className="mt-3 text-sm font-medium text-ink">
                {dragging ? '松开以选择文件' : '拖拽文件到这里，或点击选择'}
              </p>
              <p className="mt-1 text-xs text-ink-muted">支持 .csv / .xlsx · 单文件不超过 5 MB（模拟）</p>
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
              accept=".csv,.xlsx,text/csv"
              className="hidden"
              onChange={handleInput}
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFileName('sample-question-bank.csv')
                  setImportedCount(0)
                }}
              >
                使用示例文件
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>
                  选择文件
                </Button>
                <Button size="sm" onClick={runImport} disabled={!fileName}>
                  <ArrowRight size={15} />
                  模拟导入
                </Button>
              </div>
            </div>

            {importedCount > 0 && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-100 bg-accent-soft/50 px-3 py-2.5">
                <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600" />
                <p className="text-sm text-ink-soft">
                  已模拟导入 {importedCount} 条题目。数据未写入任何存储，仅用于展示成功状态。
                </p>
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 md:px-6">
              <div>
                <h2 className="text-base font-semibold text-ink">字段映射</h2>
                <p className="mt-0.5 text-xs text-ink-muted">把 CSV 列对应到题库字段，模拟映射结果。</p>
              </div>
              <Badge tone="brand">{csvColumns.length} 列</Badge>
            </div>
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
                  {csvColumns.map((column, index) => (
                    <tr key={column}>
                      <td className="px-5 py-2.5 font-medium text-ink md:px-6">{column}</td>
                      <td className="px-5 py-2 md:px-6">
                        <select
                          value={mapping[index]}
                          onChange={(event) => {
                            const next = [...mapping]
                            next[index] = event.target.value
                            setMapping(next)
                          }}
                          className="h-9 rounded-lg border border-line bg-white px-2.5 text-sm text-ink outline-none focus:border-brand focus:ring-4 focus:ring-brand/10"
                        >
                          {fieldTargets.map((target) => (
                            <option key={target.value} value={target.value}>
                              {target.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="max-w-[220px] truncate px-5 py-2.5 text-xs text-ink-muted md:px-6">
                        {previewRows[0]?.[index] || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 md:px-6">
              <div>
                <h2 className="text-base font-semibold text-ink">导入预览</h2>
                <p className="mt-0.5 text-xs text-ink-muted">以下为内置示例数据，实际不会读取上传文件。</p>
              </div>
              <Badge tone="emerald">{previewRows.length} 条</Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-xs">
                <thead>
                  <tr className="border-b border-line bg-slate-50/70 text-ink-muted">
                    {csvColumns.map((column) => (
                      <th key={column} className="whitespace-nowrap px-4 py-2.5 font-medium">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {previewRows.map((row, rowIndex) => (
                    <tr key={rowIndex} className="hover:bg-slate-50/60">
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex} className="max-w-[220px] truncate px-4 py-2.5 text-ink-soft">
                          {cell || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 md:px-6">
              <div>
                <h2 className="text-base font-semibold text-ink">已管理题目</h2>
                <p className="mt-0.5 text-xs text-ink-muted">内置题库条目的状态示例。</p>
              </div>
              <Badge tone="neutral">{managedQuestions.length} 条</Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-slate-50/70 text-xs text-ink-muted">
                    <th className="px-5 py-2.5 font-medium md:px-6">科目</th>
                    <th className="px-5 py-2.5 font-medium md:px-6">题型</th>
                    <th className="px-5 py-2.5 font-medium md:px-6">标题</th>
                    <th className="px-5 py-2.5 font-medium md:px-6">难度</th>
                    <th className="px-5 py-2.5 font-medium md:px-6">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {managedQuestions.map((row: ImportRow) => {
                    const difficulty = difficultyMeta[row.difficulty]
                    const subject = subjectMap[row.subject]
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3 md:px-6">
                          <Badge tone={subject.color}>{subject.name}</Badge>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-ink-soft md:px-6">{row.type}</td>
                        <td className="px-5 py-3 font-medium text-ink md:px-6">{row.title}</td>
                        <td className="px-5 py-3 md:px-6">
                          <Badge tone={difficulty.tone}>{difficulty.label}</Badge>
                        </td>
                        <td className="px-5 py-3 md:px-6">
                          <Badge tone={row.status === 'ready' ? 'emerald' : 'amber'}>
                            {row.status === 'ready' ? '已发布' : '草稿'}
                          </Badge>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <Card className="p-5">
            <h3 className="text-sm font-semibold text-ink">导入流程</h3>
            <ol className="mt-3 space-y-3">
              {[
                { icon: <FileUp size={15} />, title: '选择文件', desc: '拖拽或点击上传 CSV / XLSX' },
                { icon: <Layers size={15} />, title: '映射字段', desc: '把列对应到题干、答案等字段' },
                { icon: <Database size={15} />, title: '预览并导入', desc: '确认数据后写入题库' },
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
              演示边界
            </h3>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-soft">
              <li>不会真正解析上传的文件，也不会读取其内容。</li>
              <li>不会向服务器发送任何请求，导入结果仅存在于当前页面。</li>
              <li>刷新页面后，映射与导入状态会恢复默认。</li>
              <li>正式版本需要后端接口与文件存储支持。</li>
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
                <dt className="text-ink-muted">映射列数</dt>
                <dd className="font-medium tabular text-ink">{mapping.length}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-muted">模拟导入</dt>
                <dd className={cn('font-medium tabular', importedCount ? 'text-emerald-600' : 'text-ink')}>
                  {importedCount ? `${importedCount} 条成功` : '未开始'}
                </dd>
              </div>
            </dl>
          </Card>
        </aside>
      </div>
    </div>
  )
}
