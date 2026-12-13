import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardPaste,
  Eye,
  FileText,
  FileType,
  Pencil,
  Plus,
  RefreshCw,
  SearchX,
  Sheet,
  Tag,
  Trash2,
} from 'lucide-react'
import type {
  Material,
  MaterialDraftResult,
  MaterialImportFailure,
  MaterialPreparedText,
  MaterialType,
  VocabEntry,
} from '../types'
import { useAuth } from '../context/AuthContext'
import {
  deleteMaterial,
  fetchMaterials,
  fetchVocabEntries,
  fetchVocabEntryCounts,
  importMaterial,
  importVocabCsv,
  updateMaterialMeta,
} from '../data/materials'
import { toUserMessage } from '../lib/api'
import { cn } from '../lib/cn'
import { formatDate } from '../lib/format'
import {
  buildMaterialDraft,
  countMaterialChars,
  defaultFileTitle,
  finalizeMaterialDraft,
  MATERIAL_MAX_CHARS,
  MATERIAL_MAX_COUNT,
  MATERIAL_MAX_TITLE_CHARS,
  MATERIAL_TYPE_LABELS,
  MATERIAL_TYPES,
  materialFailure,
  materialFileKind,
  MATERIAL_DELETE_MESSAGES,
  MATERIAL_UPDATE_MESSAGES,
  normalizeMaterialText,
  normalizeMaterialTitle,
  parseMaterialTags,
  readMaterialFile,
  validateMaterialTitle,
} from '../lib/materialImport'
import {
  readVocabCsvFile,
  VOCAB_MAX_ROWS,
  type ParsedVocabCsv,
} from '../lib/vocabCsv'
import {
  hasActiveFilters,
  MaterialFilterBar,
  type MaterialTypeFilter,
} from '../components/library/MaterialFilterBar'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { Modal } from '../components/ui/Modal'

interface MaterialFormState {
  type: MaterialType | ''
  title: string
  tags: string
  content: string
}

type FieldErrors = Partial<Record<'type' | 'title' | 'content', string>>

const emptyForm = (): MaterialFormState => ({
  type: '',
  title: '',
  tags: '',
  content: '',
})

type ImportMethod = 'paste' | 'txt' | 'md' | 'csv'

const IMPORT_METHODS = [
  {
    id: 'paste',
    method: 'paste',
    label: '粘贴文本',
    description: '直接粘贴笔记、攻略或范文',
    icon: ClipboardPaste,
  },
  {
    id: 'txt',
    method: 'txt',
    label: 'txt 文件',
    description: '纯文本文件，自动校验 UTF-8',
    icon: FileText,
  },
  {
    id: 'md',
    method: 'md',
    label: 'md 文件',
    description: 'Markdown 笔记，保留原始标记',
    icon: FileType,
  },
  {
    id: 'csv',
    method: 'csv',
    label: '词表 CSV',
    description: '按表头导入词汇，整份校验后原子入库',
    icon: Sheet,
  },
] as const

const METHOD_LABELS: Record<ImportMethod, string> = {
  paste: '粘贴文本',
  txt: 'txt 文件',
  md: 'md 文件',
  csv: '词表 CSV',
}

const FILE_ACCEPTS: Record<Exclude<ImportMethod, 'paste'>, string> = {
  txt: '.txt,text/plain',
  md: '.md,text/markdown',
  csv: '.csv,text/csv',
}

const failureField = (reason: string | null): keyof FieldErrors | null => {
  if (reason === 'invalid_type') return 'type'
  if (reason === 'invalid_title' || reason === 'title_too_long') return 'title'
  if (
    reason === 'empty_content' ||
    reason === 'content_too_long' ||
    reason === 'not_utf8' ||
    reason === 'invalid_file_type' ||
    reason === 'file_read_failed' ||
    reason === 'duplicate_content'
  ) {
    return 'content'
  }
  if (reason?.startsWith('csv_')) return 'content'
  return null
}

const fieldClass = (invalid: boolean) =>
  cn(
    'w-full rounded-xl border bg-slate-50/70 px-3 text-base text-ink placeholder:text-ink-muted focus:bg-white focus:outline-none',
    invalid ? 'border-rose-300 focus:border-rose-400' : 'border-line focus:border-brand',
  )

interface Notice {
  tone: 'success' | 'warn'
  text: string
}

/** CSV 读取成功后保留解析结果，打开词条弹窗与提交都复用它。 */
interface CsvPrepared {
  text: string
  charCount: number
  parsed: ParsedVocabCsv
}

export function LibraryPage() {
  const { user } = useAuth()

  const [materials, setMaterials] = useState<Material[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [version, setVersion] = useState(0)

  const [typeFilter, setTypeFilter] = useState<MaterialTypeFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [method, setMethod] = useState<ImportMethod>('paste')
  const [form, setForm] = useState<MaterialFormState>(emptyForm)
  const [file, setFile] = useState<File | null>(null)
  const [filePrepared, setFilePrepared] = useState<MaterialPreparedText | null>(null)
  const [csvPrepared, setCsvPrepared] = useState<CsvPrepared | null>(null)
  const [fileReading, setFileReading] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const submittingRef = useRef(false)
  const fileReadSeq = useRef(0)
  const autoFileTitleRef = useRef('')

  const [entryCounts, setEntryCounts] = useState<Record<string, number>>({})
  const [entryCountsFailed, setEntryCountsFailed] = useState(false)
  const [viewingMaterial, setViewingMaterial] = useState<Material | null>(null)
  const [entries, setEntries] = useState<VocabEntry[]>([])
  const [entriesLoading, setEntriesLoading] = useState(false)
  const [entriesError, setEntriesError] = useState('')
  const entriesSeq = useRef(0)

  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editTags, setEditTags] = useState('')
  const [editTitleError, setEditTitleError] = useState('')
  const [editSubmitError, setEditSubmitError] = useState('')
  const [editSubmitting, setEditSubmitting] = useState(false)
  const editSubmittingRef = useRef(false)

  const [deletingMaterial, setDeletingMaterial] = useState<Material | null>(null)
  const [deleteSubmitting, setDeleteSubmitting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const deleteSubmittingRef = useRef(false)

  useEffect(() => {
    if (!user) {
      setLoading(false)
      return
    }

    let active = true
    setLoading(true)
    setLoadError('')

    void fetchMaterials(user.id)
      .then((items) => {
        if (active) setMaterials(items)
      })
      .catch((cause: unknown) => {
        console.error('加载资料库失败：', cause)
        if (!active) return
        setLoadError(toUserMessage(cause, 'loadMaterials'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    // 词条数只影响词表卡片上的角标，失败时不阻断资料列表。
    void fetchVocabEntryCounts(user.id)
      .then((counts) => {
        if (!active) return
        setEntryCounts(counts)
        setEntryCountsFailed(false)
      })
      .catch(() => {
        if (active) setEntryCountsFailed(true)
      })

    return () => {
      active = false
    }
  }, [user, version])

  const updateForm = (patch: Partial<MaterialFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }))
    setNotice(null)
  }

  const resetFeedback = () => {
    setErrors({})
    setSubmitError('')
    setNotice(null)
  }

  const resetFilters = () => {
    setTypeFilter('all')
    setSearchQuery('')
  }

  const clearFileSelection = () => {
    fileReadSeq.current += 1
    setFile(null)
    setFilePrepared(null)
    setCsvPrepared(null)
    setFileReading(false)
  }

  const resetFile = () => {
    clearFileSelection()
    autoFileTitleRef.current = ''
  }

  const openForm = (nextMethod: ImportMethod = 'paste') => {
    setMethod(nextMethod)
    setFormOpen(true)
    if (nextMethod === 'csv') {
      setForm((prev) => ({ ...prev, type: 'vocab' }))
    }
    resetFeedback()
  }

  const closeForm = () => {
    if (submitting || fileReading) return
    setFormOpen(false)
    setForm(emptyForm())
    resetFile()
    resetFeedback()
  }

  const switchMethod = (nextMethod: ImportMethod) => {
    if (submitting || fileReading || nextMethod === method) return
    setMethod(nextMethod)
    setForm((prev) => ({
      ...prev,
      title: '',
      content: '',
      type: nextMethod === 'csv' ? 'vocab' : prev.type,
    }))
    resetFile()
    resetFeedback()
  }

  /** 标题只跟随文件默认值时自动更新，用户手动改过就保留。 */
  const applyFileTitle = (fileName: string) => {
    const nextTitle = defaultFileTitle(fileName)
    setForm((prev) => {
      const current = prev.title.trim()
      const followsFile = !current || current === autoFileTitleRef.current
      return { ...prev, title: followsFile ? nextTitle : prev.title }
    })
    autoFileTitleRef.current = nextTitle
  }

  /** 异步读取只接受最后一次结果，快速换文件时旧结果直接丢弃。 */
  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!selected) return

    if (materialFileKind(selected.name) !== method) {
      clearFileSelection()
      applyFailure(materialFailure('invalid_input', 'invalid_file_type'))
      return
    }

    const seq = fileReadSeq.current + 1
    fileReadSeq.current = seq
    setFileReading(true)
    setErrors((prev) => ({ ...prev, content: undefined }))
    setSubmitError('')

    try {
      if (method === 'csv') {
        const prepared = await readVocabCsvFile(selected)
        if (seq !== fileReadSeq.current) return

        if (!prepared.ok) {
          setFile(null)
          setFilePrepared(null)
          setCsvPrepared(null)
          applyFailure(prepared)
          return
        }

        setFile(selected)
        setFilePrepared({ text: prepared.text, charCount: prepared.charCount })
        setCsvPrepared(prepared)
        applyFileTitle(selected.name)
        return
      }

      const prepared = await readMaterialFile(selected)
      if (seq !== fileReadSeq.current) return

      if (!prepared.ok) {
        setFile(null)
        setFilePrepared(null)
        applyFailure(prepared)
        return
      }

      setFile(selected)
      setFilePrepared(prepared)
      applyFileTitle(selected.name)
    } finally {
      if (seq === fileReadSeq.current) setFileReading(false)
    }
  }

  const prepareFileDraft = async (): Promise<MaterialDraftResult> => {
    if (!file || !filePrepared) {
      return materialFailure('invalid_input', 'file_missing')
    }

    const title = form.title.trim() || defaultFileTitle(file.name)
    return finalizeMaterialDraft({ type: form.type, title, tags: form.tags }, filePrepared)
  }

  /** CSV 固定按词表保存，资料类型不需要用户再选。 */
  const prepareCsvDraft = async (): Promise<MaterialDraftResult> => {
    if (!csvPrepared) {
      return materialFailure('invalid_input', 'file_missing')
    }

    const title = form.title.trim() || (file ? defaultFileTitle(file.name) : '')
    return finalizeMaterialDraft({ type: 'vocab', title, tags: form.tags }, csvPrepared)
  }

  const applyFailure = (failure: MaterialImportFailure) => {
    const field = failureField(failure.reason)
    if (field) {
      setErrors({ [field]: failure.message })
    } else {
      setSubmitError(failure.message)
    }
  }

  /** 导入成功后的公共收尾：新资料置顶、清筛选、关表单、清文件与提示。 */
  const applyImportedMaterial = (material: Material) => {
    setMaterials((prev) => {
      const rest = prev.filter((item) => item.id !== material.id)
      return [material, ...rest]
    })
    resetFilters()
    setForm(emptyForm())
    setFormOpen(false)
    resetFile()
    resetFeedback()
  }

  const openEntries = (material: Material) => {
    setViewingMaterial(material)
    setEntries([])
    setEntriesError('')
    setEntriesLoading(true)

    const userId = user?.id
    if (!userId) {
      setEntriesLoading(false)
      setEntriesError('登录状态已失效，请重新登录后再查看词条')
      return
    }

    const seq = entriesSeq.current + 1
    entriesSeq.current = seq

    void fetchVocabEntries(userId, material.id)
      .then((items) => {
        if (seq !== entriesSeq.current) return
        setEntries(items)
      })
      .catch((cause: unknown) => {
        if (seq !== entriesSeq.current) return
        setEntriesError(toUserMessage(cause, 'loadVocabEntries'))
      })
      .finally(() => {
        if (seq === entriesSeq.current) setEntriesLoading(false)
      })
  }

  const closeEntries = () => {
    entriesSeq.current += 1
    setViewingMaterial(null)
    setEntries([])
    setEntriesError('')
    setEntriesLoading(false)
  }

  const resetEditState = () => {
    setEditingMaterial(null)
    setEditTitle('')
    setEditTags('')
    setEditTitleError('')
    setEditSubmitError('')
  }

  /** 编辑入口只填充标题与标签；不重置导入表单状态。 */
  const openEdit = (material: Material) => {
    setEditingMaterial(material)
    setEditTitle(material.title)
    setEditTags(material.tags.join('、'))
    setEditTitleError('')
    setEditSubmitError('')
  }

  const closeEdit = () => {
    if (editSubmittingRef.current) return
    resetEditState()
  }

  const handleEditSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (editSubmittingRef.current) return

    const userId = user?.id
    const target = editingMaterial
    if (!userId || !target) {
      setEditSubmitError(MATERIAL_UPDATE_MESSAGES.unauthorized)
      return
    }

    const title = normalizeMaterialTitle(editTitle)
    const tags = parseMaterialTags(editTags)
    const titleFailure = validateMaterialTitle(title)
    if (titleFailure) {
      setEditTitleError(titleFailure.message)
      return
    }

    setEditTitleError('')
    setEditSubmitError('')
    editSubmittingRef.current = true
    setEditSubmitting(true)

    try {
      const result = await updateMaterialMeta(userId, target.id, title, tags)
      if (!result.ok) {
        // 失败时保留输入与弹窗，列表继续显示修改前的值。
        setEditSubmitError(result.message)
        return
      }

      const updated = result.material
      setMaterials((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
      setViewingMaterial((prev) => (prev && prev.id === updated.id ? updated : prev))
      resetEditState()
      setNotice({ tone: 'success', text: `资料「${updated.title}」已更新` })
    } finally {
      editSubmittingRef.current = false
      setEditSubmitting(false)
    }
  }

  const openDelete = (material: Material) => {
    setDeletingMaterial(material)
    setDeleteError('')
  }

  const closeDelete = () => {
    if (deleteSubmittingRef.current) return
    setDeletingMaterial(null)
    setDeleteError('')
  }

  const handleDelete = async () => {
    if (deleteSubmittingRef.current) return

    const userId = user?.id
    const target = deletingMaterial
    if (!userId || !target) {
      setDeleteError(MATERIAL_DELETE_MESSAGES.unauthorized)
      return
    }

    setDeleteError('')
    deleteSubmittingRef.current = true
    setDeleteSubmitting(true)

    try {
      const result = await deleteMaterial(userId, target.id)
      if (!result.ok) {
        // 失败时列表、计数与筛选保持原状，确认弹窗不关闭。
        setDeleteError(result.message)
        return
      }

      setMaterials((prev) => prev.filter((item) => item.id !== target.id))
      setEntryCounts((prev) => {
        const next = { ...prev }
        delete next[target.id]
        return next
      })
      if (viewingMaterial?.id === target.id) closeEntries()
      if (editingMaterial?.id === target.id) resetEditState()
      setDeletingMaterial(null)
      setDeleteError('')
      setNotice({ tone: 'success', text: `资料「${target.title}」已删除` })
    } finally {
      deleteSubmittingRef.current = false
      setDeleteSubmitting(false)
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submittingRef.current) return

    const userId = user?.id
    if (!userId) {
      setSubmitError('登录状态已失效，请重新登录后再导入')
      return
    }

    resetFeedback()

    submittingRef.current = true
    setSubmitting(true)

    try {
      const prepared =
        method === 'paste'
          ? await buildMaterialDraft(form)
          : method === 'csv'
            ? await prepareCsvDraft()
            : await prepareFileDraft()
      if (!prepared.ok) {
        applyFailure(prepared)
        return
      }

      if (method === 'csv') {
        const result = await importVocabCsv(userId, prepared.draft)
        if (!result.ok) {
          applyFailure(result)
          return
        }

        applyImportedMaterial(result.material)

        const { inserted, updated, total } = result.vocab
        setEntryCounts((prev) => ({ ...prev, [result.material.id]: total }))
        // 后台刷新其他词表资料的数量；失败已经 console.error，不影响本次导入结果。
        void fetchVocabEntryCounts(userId)
          .then((counts) => setEntryCounts(counts))
          .catch(() => undefined)

        const base =
          updated > 0
            ? `已导入 ${total} 个词条：新增 ${inserted} 个，已覆盖 ${updated} 个已有词条`
            : `已导入 ${total} 个词条：新增 ${inserted} 个`

        setNotice({
          tone: result.sameTitle ? 'warn' : 'success',
          text: result.sameTitle
            ? `${base}；已存在同名资料「${result.material.title}」`
            : base,
        })
        return
      }

      const result = await importMaterial(userId, prepared.draft)
      if (!result.ok) {
        applyFailure(result)
        return
      }

      applyImportedMaterial(result.material)
      setNotice({
        tone: result.sameTitle ? 'warn' : 'success',
        text: result.sameTitle
          ? `已存在同名资料「${result.material.title}」，本次已并存保存`
          : `资料「${result.material.title}」已导入`,
      })
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const contentCharCount = countMaterialChars(normalizeMaterialText(form.content))
  const editTitleCharCount = countMaterialChars(normalizeMaterialTitle(editTitle))
  const hasMaterials = materials.length > 0
  const normalizedQuery = searchQuery.trim().toLowerCase()
  const filtersActive = hasActiveFilters(typeFilter, searchQuery)
  const visibleMaterials = materials.filter(
    (material) =>
      (typeFilter === 'all' || material.type === typeFilter) &&
      (normalizedQuery.length === 0 || material.title.toLowerCase().includes(normalizedQuery)),
  )
  const queryText = searchQuery.trim()
  const emptyDescription =
    queryText.length > 0
      ? typeFilter === 'all'
        ? `没有标题包含「${queryText}」的资料，换个关键词再试。`
        : `「${MATERIAL_TYPE_LABELS[typeFilter]}」类型下没有标题包含「${queryText}」的资料。`
      : typeFilter === 'all'
        ? '没有找到匹配的资料，换个关键词再试。'
        : `「${MATERIAL_TYPE_LABELS[typeFilter]}」类型下还没有资料，切回「全部」看看。`

  return (
    <div>
      <PageHeader
        eyebrow="Study Library"
        title="资料库"
        description="四种导入方式共用同一条导入管线，支持粘贴文本、txt / md 文件与词表 CSV；词表 CSV 会整份校验后原子入库。"
        actions={
          hasMaterials && !formOpen ? (
            <Button size="sm" onClick={() => openForm()}>
              <Plus size={15} />
              导入新资料
            </Button>
          ) : undefined
        }
      />

      {loadError && (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-rose-100 bg-rose-50/60 px-4 py-2.5 text-sm text-ink-soft"
        >
          <AlertCircle size={16} className="shrink-0 text-rose-500" />
          <span className="min-w-0 flex-1">{loadError}</span>
          <Button variant="secondary" size="sm" onClick={() => setVersion((value) => value + 1)}>
            <RefreshCw size={14} />
            重试
          </Button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={cn(
            'mb-5 flex items-start gap-2 rounded-xl border px-4 py-2.5 text-sm',
            notice.tone === 'success'
              ? 'border-emerald-100 bg-emerald-50/60 text-emerald-700'
              : 'border-amber-100 bg-amber-50/60 text-amber-800',
          )}
        >
          <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {loading ? (
        <Card className="flex min-h-40 flex-col items-center justify-center gap-3 p-8 text-center">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" />
          <p className="text-sm text-ink-muted">正在读取资料库…</p>
        </Card>
      ) : loadError ? null : (
        <>
          {!hasMaterials && !formOpen && (
            <>
              <EmptyState
                icon={<BookOpen size={22} />}
                title="资料库还是空的"
                description="导入第一份资料，后续生成备考计划时会优先参考你的方法攻略与错题笔记。"
                action={
                  <Button onClick={() => openForm()}>
                    <ClipboardPaste size={16} />
                    粘贴文本
                  </Button>
                }
              />
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {IMPORT_METHODS.map((item) => {
                  const Icon = item.icon
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openForm(item.method)}
                      className="rounded-2xl border border-line bg-white/70 px-3 py-3 text-left transition-colors hover:border-brand hover:bg-brand-soft/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
                          <Icon size={15} className="text-ink-muted" />
                          {item.label}
                        </span>
                        <Badge tone="brand">本期开放</Badge>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                        {item.description}
                      </p>
                    </button>
                  )
                })}
              </div>
            </>
          )}

          {formOpen && (
            <Card className="p-5 md:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                    {method === 'paste' ? (
                      <ClipboardPaste size={16} className="text-ink-muted" />
                    ) : method === 'txt' ? (
                      <FileText size={16} className="text-ink-muted" />
                    ) : method === 'md' ? (
                      <FileType size={16} className="text-ink-muted" />
                    ) : (
                      <Sheet size={16} className="text-ink-muted" />
                    )}
                    {method === 'csv' ? '导入词表' : `${METHOD_LABELS[method]}导入`}
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {method === 'paste'
                      ? '内容会先规范化再保存：去掉开头 BOM、统一换行、去掉首尾空白。'
                      : method === 'csv'
                        ? 'CSV 首行必须是表头，至少包含 term 列；整份校验通过后才会写入资料与词条。'
                        : '文件会先做字节级 UTF-8 校验；Markdown 标记原样保存，不渲染、不剥离。'}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={closeForm}
                  disabled={submitting || fileReading}
                >
                  取消
                </Button>
              </div>

              <div role="group" aria-label="导入方式" className="mt-4 flex flex-wrap gap-2">
                {(['paste', 'txt', 'md', 'csv'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={method === item}
                    disabled={submitting || fileReading}
                    onClick={() => switchMethod(item)}
                    className={cn(
                      'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                      method === item
                        ? 'border-brand bg-brand-soft text-brand'
                        : 'border-line bg-white text-ink-soft hover:border-slate-300',
                      (submitting || fileReading) && 'cursor-not-allowed opacity-70',
                    )}
                  >
                    {METHOD_LABELS[item]}
                  </button>
                ))}
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
                >
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <form className="mt-5 space-y-4" noValidate onSubmit={handleSubmit}>
                {method === 'paste' ? (
                  <label className="block" htmlFor="library-content">
                    <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-ink">
                      正文
                      <span className="text-xs font-normal text-ink-muted">
                        必填，单份不超过 {MATERIAL_MAX_CHARS} 字
                      </span>
                    </span>
                    <textarea
                      id="library-content"
                      rows={10}
                      value={form.content}
                      onChange={(event) => {
                        updateForm({ content: event.target.value })
                        setErrors((prev) => ({ ...prev, content: undefined }))
                      }}
                      disabled={submitting}
                      placeholder="粘贴你的笔记、攻略、范文或话题素材…"
                      aria-invalid={Boolean(errors.content)}
                      aria-describedby={errors.content ? 'library-content-error' : undefined}
                      className={cn(
                        fieldClass(Boolean(errors.content)),
                        'min-h-48 py-2.5 leading-relaxed',
                      )}
                    />
                    <span className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                      <span>支持 UTF-8 文本，带 BOM 也可以导入。</span>
                      <span
                        className={cn(
                          'tabular',
                          contentCharCount > MATERIAL_MAX_CHARS && 'text-rose-600',
                        )}
                      >
                        当前 {contentCharCount} / {MATERIAL_MAX_CHARS} 字
                      </span>
                    </span>
                    {errors.content && (
                      <span
                        id="library-content-error"
                        className="mt-1.5 block text-xs text-rose-600"
                      >
                        {errors.content}
                      </span>
                    )}
                  </label>
                ) : (
                  <div>
                    <label
                      className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-ink"
                      htmlFor="library-file"
                    >
                      文件
                      <span className="text-xs font-normal text-ink-muted">
                        {method === 'csv'
                          ? `必填，单份不超过 ${VOCAB_MAX_ROWS} 行`
                          : `必填，单份不超过 ${MATERIAL_MAX_CHARS} 字`}
                      </span>
                    </label>
                    <input
                      id="library-file"
                      type="file"
                      accept={FILE_ACCEPTS[method]}
                      onChange={handleFileChange}
                      disabled={submitting || fileReading}
                      className="block w-full cursor-pointer rounded-xl border border-dashed border-line bg-slate-50/70 px-3 py-2.5 text-sm text-ink-soft file:mr-3 file:rounded-lg file:border-0 file:bg-brand-soft file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand disabled:cursor-not-allowed disabled:opacity-70"
                    />
                    <span className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                      <span>
                        仅支持 UTF-8；
                        {method === 'csv'
                          ? '不保留原文件，词条与资料一起入库。'
                          : '不保留原文件，正文按纯文本保存。'}
                      </span>
                      <span className="tabular">
                        {method === 'csv'
                          ? `上限 ${VOCAB_MAX_ROWS} 行`
                          : filePrepared
                            ? `${filePrepared.charCount} / ${MATERIAL_MAX_CHARS} 字`
                            : `上限 ${MATERIAL_MAX_CHARS} 字`}
                      </span>
                    </span>
                    {method === 'csv' && (
                      <p className="mt-1.5 text-xs text-ink-muted">
                        首行表头需包含 term，可选 translation / example / tag。
                      </p>
                    )}
                    {fileReading && (
                      <p className="mt-1.5 text-xs text-ink-muted">正在读取并校验文件…</p>
                    )}
                    {file && filePrepared && csvPrepared && !fileReading && method === 'csv' && (
                      <p className="mt-1.5 text-xs text-ink-muted">
                        已选择 {file.name} · 有效数据 {csvPrepared.parsed.rowCount} 行 · 去重后{' '}
                        {csvPrepared.parsed.uniqueCount} 个词条
                      </p>
                    )}
                    {file && filePrepared && !fileReading && method !== 'csv' && (
                      <p className="mt-1.5 text-xs text-ink-muted">
                        已选择 {file.name} · {filePrepared.charCount} 字
                      </p>
                    )}
                    {errors.content && (
                      <span className="mt-1.5 block text-xs text-rose-600">{errors.content}</span>
                    )}
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block" htmlFor="library-title">
                    <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-ink">
                      标题
                      <span className="text-xs font-normal text-ink-muted">
                        选填，最多 {MATERIAL_MAX_TITLE_CHARS} 字
                      </span>
                    </span>
                    <input
                      id="library-title"
                      type="text"
                      value={form.title}
                      onChange={(event) => {
                        updateForm({ title: event.target.value })
                        setErrors((prev) => ({ ...prev, title: undefined }))
                      }}
                      disabled={submitting}
                      placeholder={
                        method === 'paste' ? '留空时取正文首个非空行' : '默认取文件名，可修改'
                      }
                      aria-invalid={Boolean(errors.title)}
                      aria-describedby={errors.title ? 'library-title-error' : undefined}
                      className={cn(fieldClass(Boolean(errors.title)), 'h-11')}
                    />
                    {errors.title && (
                      <span id="library-title-error" className="mt-1.5 block text-xs text-rose-600">
                        {errors.title}
                      </span>
                    )}
                  </label>

                  <label className="block" htmlFor="library-tags">
                    <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-ink">
                      <Tag size={15} className="text-ink-muted" />
                      标签
                      <span className="text-xs font-normal text-ink-muted">选填</span>
                    </span>
                    <input
                      id="library-tags"
                      type="text"
                      value={form.tags}
                      onChange={(event) => updateForm({ tags: event.target.value })}
                      disabled={submitting}
                      placeholder="用逗号分隔，例如：听力、同义替换"
                      className={cn(fieldClass(false), 'h-11')}
                    />
                    <span className="mt-1.5 block text-xs text-ink-muted">
                      逗号、顿号或换行分隔，可添加多个。
                    </span>
                  </label>
                </div>

                {method === 'csv' ? (
                  <div className="rounded-xl border border-line bg-slate-50/70 px-3 py-2.5">
                    <p className="text-sm font-medium text-ink">
                      资料类型：词表{' '}
                      <span className="text-xs font-normal text-ink-muted">CSV 固定</span>
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                      CSV 导入固定保存为词表资料，导入后可在资料卡片上查看词条。
                    </p>
                  </div>
                ) : (
                <fieldset>
                  <legend className="mb-1.5 text-sm font-medium text-ink">
                    资料类型 <span className="text-xs font-normal text-ink-muted">必选</span>
                  </legend>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {MATERIAL_TYPES.map((type) => {
                      const checked = form.type === type.id
                      return (
                        <label
                          key={type.id}
                          className={cn(
                            'flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors',
                            checked
                              ? 'border-brand bg-brand-soft text-brand'
                              : 'border-line bg-slate-50/70 text-ink-soft hover:border-slate-300',
                            (submitting || fileReading) && 'cursor-not-allowed opacity-70',
                          )}
                        >
                          <input
                            type="radio"
                            name="material-type"
                            value={type.id}
                            checked={checked}
                            onChange={() => {
                              updateForm({ type: type.id })
                              setErrors((prev) => ({ ...prev, type: undefined }))
                            }}
                            disabled={submitting || fileReading}
                            className="mt-1 h-4 w-4 accent-brand"
                          />
                          <span className="min-w-0">
                            <span className="block font-medium">{type.label}</span>
                            <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
                              {type.hint}
                            </span>
                          </span>
                        </label>
                      )
                    })}
                  </div>
                  {errors.type && (
                    <span className="mt-1.5 block text-xs text-rose-600">{errors.type}</span>
                  )}
                </fieldset>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button
                    type="submit"
                    disabled={
                      submitting || fileReading || (method !== 'paste' && !filePrepared)
                    }
                  >
                    {fileReading ? '读取中…' : submitting ? '导入中…' : method === 'csv' ? '导入词条' : '导入资料'}
                  </Button>
                  <span className="text-xs text-ink-muted">
                    {fileReading
                      ? '正在读取并校验文件…'
                      : submitting
                        ? '正在校验并写入，请稍候…'
                        : '失败时已填写的内容会保留，修正后可直接重试。'}
                  </span>
                </div>
              </form>
            </Card>
          )}

          {hasMaterials && (
            <div className={cn('space-y-3', formOpen && 'mt-5')}>
              <MaterialFilterBar
                typeFilter={typeFilter}
                query={searchQuery}
                onTypeChange={setTypeFilter}
                onQueryChange={setSearchQuery}
                onReset={resetFilters}
              />

              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink">
                  {filtersActive ? '筛选结果' : '全部资料'}{' '}
                  <span className="text-sm font-normal text-ink-muted">
                    共 {visibleMaterials.length} 份
                  </span>
                </h2>
                <span className="tabular text-xs text-ink-muted">
                  已用 {materials.length}/{MATERIAL_MAX_COUNT} 份
                </span>
              </div>

              {visibleMaterials.length > 0 ? (
                <ul className="space-y-2.5">
                  {visibleMaterials.map((material) => (
                    <li key={material.id}>
                      <Card className="px-4 py-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge tone="brand">{MATERIAL_TYPE_LABELS[material.type]}</Badge>
                              <p className="min-w-0 truncate text-sm font-medium text-ink">
                                {material.title}
                              </p>
                            </div>
                            {material.tags.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {material.tags.map((tag) => (
                                  <Badge key={tag} tone="neutral">
                                    {tag}
                                  </Badge>
                                ))}
                              </div>
                            )}
                            {material.type === 'vocab' && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                                <span className="tabular">
                                  {entryCountsFailed
                                    ? '词条数暂不可用'
                                    : `${entryCounts[material.id] ?? 0} 个词条`}
                                </span>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => openEntries(material)}
                                >
                                  <Eye size={14} />
                                  查看词条
                                </Button>
                              </div>
                            )}
                          </div>
                          <div className="shrink-0 text-right text-xs text-ink-muted">
                            <p className="tabular">{material.charCount} 字</p>
                            <p className="mt-0.5">更新于 {formatDate(material.updatedAt)}</p>
                            <Button
                              variant="secondary"
                              size="sm"
                              className="mt-2"
                              onClick={() => openEdit(material)}
                            >
                              <Pencil size={14} />
                              编辑
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="mt-1 text-danger hover:bg-danger-soft/60"
                              onClick={() => openDelete(material)}
                            >
                              <Trash2 size={14} />
                              删除
                            </Button>
                          </div>
                        </div>
                      </Card>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  icon={<SearchX size={22} />}
                  title="没有找到匹配的资料"
                  description={emptyDescription}
                  action={
                    <Button variant="secondary" size="sm" onClick={resetFilters}>
                      清空筛选
                    </Button>
                  }
                />
              )}

              <p className="text-[11px] leading-relaxed text-ink-muted">
                资料只保存在你的账号下，其他账号无法查看或修改。
              </p>
            </div>
          )}
        </>
      )}

      <Modal
        open={viewingMaterial !== null}
        onClose={closeEntries}
        title={viewingMaterial ? `词条 · ${viewingMaterial.title}` : '词条'}
        description={
          viewingMaterial
            ? `来源：${viewingMaterial.title}${entriesLoading ? '' : ` · ${entries.length} 个词条`}`
            : undefined
        }
        className="max-w-2xl"
        footer={
          <Button variant="secondary" onClick={closeEntries}>
            关闭
          </Button>
        }
      >
        {entriesLoading ? (
          <p className="py-6 text-center text-sm text-ink-muted">正在读取词条…</p>
        ) : entriesError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
          >
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{entriesError}</span>
          </div>
        ) : entries.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-muted">这份资料下还没有词条。</p>
        ) : (
          <ul className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="rounded-xl border border-line bg-slate-50/60 px-3 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-ink">{entry.term}</span>
                  {entry.tag && <Badge tone="neutral">{entry.tag}</Badge>}
                </div>
                {entry.translation && (
                  <p className="mt-1 text-sm text-ink-soft">{entry.translation}</p>
                )}
                {entry.example && (
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">{entry.example}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Modal>

      <Modal
        open={editingMaterial !== null}
        onClose={closeEdit}
        title="编辑资料"
        description="只更新标题与标签；正文、类型与词条内容保持不变。"
        footer={
          <>
            <Button variant="secondary" onClick={closeEdit} disabled={editSubmitting}>
              取消
            </Button>
            <Button type="submit" form="library-edit-form" disabled={editSubmitting}>
              {editSubmitting ? '保存中…' : '保存'}
            </Button>
          </>
        }
      >
        <form
          id="library-edit-form"
          className="space-y-4"
          noValidate
          onSubmit={handleEditSubmit}
        >
          {editSubmitError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
            >
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>{editSubmitError}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="library-edit-title"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              标题
            </label>
            <input
              id="library-edit-title"
              type="text"
              value={editTitle}
              onChange={(event) => {
                setEditTitle(event.target.value)
                if (editTitleError) setEditTitleError('')
              }}
              disabled={editSubmitting}
              placeholder="给这份资料起个标题"
              aria-invalid={Boolean(editTitleError)}
              aria-describedby={editTitleError ? 'library-edit-title-error' : undefined}
              className={cn(fieldClass(Boolean(editTitleError)), 'h-11')}
            />
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-ink-muted">
                {editingMaterial?.type === 'vocab'
                  ? '标题同时作为词表资料的来源标签。'
                  : '标题用于资料列表、搜索与筛选。'}
              </span>
              <span
                className={cn(
                  'tabular',
                  editTitleCharCount > MATERIAL_MAX_TITLE_CHARS
                    ? 'text-rose-600'
                    : 'text-ink-muted',
                )}
              >
                当前 {editTitleCharCount} / {MATERIAL_MAX_TITLE_CHARS} 字
              </span>
            </div>
            {editTitleError && (
              <span id="library-edit-title-error" className="mt-1 block text-xs text-rose-600">
                {editTitleError}
              </span>
            )}
          </div>

          <div>
            <label
              htmlFor="library-edit-tags"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              标签
            </label>
            <input
              id="library-edit-tags"
              type="text"
              value={editTags}
              onChange={(event) => setEditTags(event.target.value)}
              disabled={editSubmitting}
              placeholder="用逗号分隔，例如：听力、同义替换"
              className={cn(fieldClass(false), 'h-11')}
            />
            <span className="mt-1.5 block text-xs text-ink-muted">
              逗号、顿号或换行分隔，可添加多个。
            </span>
          </div>
        </form>
      </Modal>

      <Modal
        open={deletingMaterial !== null}
        onClose={closeDelete}
        title="删除资料？"
        description="删除后不可恢复。"
        footer={
          <>
            <Button variant="secondary" onClick={closeDelete} disabled={deleteSubmitting}>
              取消
            </Button>
            <Button variant="danger" onClick={() => void handleDelete()} disabled={deleteSubmitting}>
              {deleteSubmitting ? '删除中…' : '删除'}
            </Button>
          </>
        }
      >
        {deletingMaterial && (
          <div className="space-y-3 text-sm text-ink-soft">
            <p>
              确定删除资料「
              <span className="font-medium text-ink">{deletingMaterial.title}</span>
              」吗？
            </p>
            {deletingMaterial.type === 'vocab' && (
              <p>
                {typeof entryCounts[deletingMaterial.id] === 'number'
                  ? `该来源下的 ${entryCounts[deletingMaterial.id]} 个词条会一并删除，其他资料与词条不受影响。`
                  : '该来源下的词条会一并删除，其他资料与词条不受影响。'}
              </p>
            )}
            {deleteError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
              >
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <span>{deleteError}</span>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
