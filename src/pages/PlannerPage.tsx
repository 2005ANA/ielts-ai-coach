import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Clock3,
  Compass,
  RefreshCw,
  Sparkles,
  Target,
} from 'lucide-react'
import type {
  CurrentLevel,
  CurrentPlan,
  Material,
  PlanBlueprint,
  PlanTask,
  PlanTaskType,
  StudyGoal,
  SubjectId,
} from '../types'
import { useAuth } from '../context/AuthContext'
import { fetchRecentAttempts, type AttemptHistoryItem } from '../data/attempts'
import { fetchPlanningMaterials } from '../data/materials'
import { fetchAiQuota, fetchCurrentPlan, fetchStudyGoal, saveStudyGoal } from '../data/planner'
import { subjectMap, subjects } from '../data/subjects'
import {
  AI_DAILY_LIMIT,
  AI_ERROR_MESSAGES,
  CONFIRM_BUTTON_LABEL,
  confirmPlan,
  fillPlanWeek,
  generateBlueprint,
  PLAN_PENDING_QUOTA_HINT,
  PLAN_PENDING_QUOTA_MESSAGE,
  PLAN_PENDING_WEEKEND_MESSAGE,
  toUserMessage,
  type PlanMaterialUsage,
  WEEK_GENERATE_BUTTON_LABEL,
} from '../lib/api'
import { simulatePlanMaterials } from '../lib/planMaterials'
import {
  formatBand,
  formatDate,
  formatDateWithWeekday,
  formatPercent,
  relativeDay,
} from '../lib/format'
import { cn } from '../lib/cn'
import { PageHeader } from '../components/layout/PageHeader'
import { PlanMaterialPicker } from '../components/planner/PlanMaterialPicker'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'

const MIN_BAND = 4
const MAX_BAND = 9
const MIN_DAILY_MINUTES = 15
const MAX_DAILY_MINUTES = 600
const LIGHT_PLAN_DAYS = 7
const TIGHT_PLAN_DAYS = 13
const FAR_PLAN_DAYS = 365
const MIN_RECOMMENDED_MINUTES = 30
const RECOMMENDED_MINUTES = 45
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

type LevelMode = 'none' | 'mock' | 'self'

const CURRENT_LEVEL_OPTIONS: readonly {
  value: CurrentLevel
  label: string
  desc: string
}[] = [
  { value: 'foundation', label: '基础', desc: '约 Band 4.0–5.0' },
  { value: 'intermediate', label: '中等', desc: '约 Band 5.5–6.0' },
  { value: 'advanced', label: '良好', desc: '约 Band 6.5–7.0' },
  { value: 'expert', label: '优秀', desc: '约 Band 7.5 及以上' },
]

const currentLevelLabel = (level: CurrentLevel) => {
  const option = CURRENT_LEVEL_OPTIONS.find((item) => item.value === level)
  return option ? `${option.label}（${option.desc}）` : level
}

interface FormState {
  examDate: string
  targetBand: string
  dailyMinutes: string
  weakSubjects: SubjectId[]
  levelMode: LevelMode
  mockBand: string
  currentLevel: CurrentLevel | ''
}

type FieldErrors = Partial<
  Record<'examDate' | 'targetBand' | 'dailyMinutes' | 'currentLevel', string>
>

const emptyForm = (): FormState => ({
  examDate: '',
  targetBand: '',
  dailyMinutes: '',
  weakSubjects: [],
  levelMode: 'none',
  mockBand: '',
  currentLevel: '',
})

const formFromGoal = (goal: StudyGoal): FormState => ({
  examDate: goal.examDate,
  targetBand: goal.targetBand.toFixed(1),
  dailyMinutes: String(goal.dailyMinutes),
  weakSubjects: [...goal.weakSubjects],
  levelMode: goal.mockBand !== null ? 'mock' : goal.currentLevel ? 'self' : 'none',
  mockBand: goal.mockBand !== null ? goal.mockBand.toFixed(1) : '',
  currentLevel: goal.currentLevel ?? '',
})

const toLocalISODate = (date: Date) => {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

const parseLocalDate = (iso: string): Date | null => {
  const match = DATE_PATTERN.exec(iso)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }
  return date
}

const daysUntil = (iso: string): number | null => {
  const target = parseLocalDate(iso)
  if (!target) return null
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

const examDateLabel = (iso: string): string => {
  const date = parseLocalDate(iso)
  if (!date) return iso
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date)
}

const TASK_TYPE_LABELS: Record<PlanTaskType, string> = {
  dictation: '单词听写',
  listening: '听力',
  reading: '阅读',
  writing: '写作',
  speaking: '口语',
  review: '复习',
}

const validate = (form: FormState): FieldErrors => {
  const errors: FieldErrors = {}

  if (!form.examDate) {
    errors.examDate = '请选择考试日期'
  } else {
    const days = daysUntil(form.examDate)
    if (days === null) {
      errors.examDate = '请选择有效的考试日期'
    } else if (days < 0) {
      errors.examDate = '考试日期不能早于今天'
    }
  }

  const band = Number(form.targetBand)
  if (!form.targetBand.trim() || !Number.isFinite(band)) {
    errors.targetBand = '请填写目标分数'
  } else if (band < MIN_BAND || band > MAX_BAND) {
    errors.targetBand = `目标分数需在 ${MIN_BAND.toFixed(1)}–${MAX_BAND.toFixed(1)} 之间，且保留一位小数`
  } else if (Math.abs(band * 10 - Math.round(band * 10)) > 1e-9) {
    errors.targetBand = '目标分数需保留一位小数，例如 6.5'
  }

  const dailyMinutes = Number(form.dailyMinutes)
  if (!form.dailyMinutes.trim() || !Number.isFinite(dailyMinutes)) {
    errors.dailyMinutes = '请填写每日可用学习时长'
  } else if (
    !Number.isInteger(dailyMinutes) ||
    dailyMinutes < MIN_DAILY_MINUTES ||
    dailyMinutes > MAX_DAILY_MINUTES
  ) {
    errors.dailyMinutes = `每日时长需在 ${MIN_DAILY_MINUTES}–${MAX_DAILY_MINUTES} 分钟之间`
  }

  if (form.levelMode === 'mock') {
    const mockBand = Number(form.mockBand)
    if (!form.mockBand.trim() || !Number.isFinite(mockBand)) {
      errors.currentLevel = '请填写模考分数，或选择「暂不填写」'
    } else if (mockBand < MIN_BAND || mockBand > MAX_BAND) {
      errors.currentLevel = `模考分数需在 ${MIN_BAND.toFixed(1)}–${MAX_BAND.toFixed(1)} 之间，且保留一位小数`
    } else if (Math.abs(mockBand * 10 - Math.round(mockBand * 10)) > 1e-9) {
      errors.currentLevel = '模考分数需保留一位小数，例如 6.0'
    }
  } else if (form.levelMode === 'self' && !form.currentLevel) {
    errors.currentLevel = '请选择一档当前水平，或选择「暂不填写」'
  }

  return errors
}

const fieldClass = (invalid: boolean) =>
  cn(
    'h-11 w-full rounded-xl border bg-slate-50/70 px-3 text-base text-ink placeholder:text-ink-muted focus:bg-white focus:outline-none',
    invalid ? 'border-rose-300 focus:border-rose-400' : 'border-line focus:border-brand',
  )

export function PlannerPage() {
  const { user } = useAuth()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [goal, setGoal] = useState<StudyGoal | null>(null)
  const [recentAttempt, setRecentAttempt] = useState<AttemptHistoryItem | null>(null)
  const [attemptLoading, setAttemptLoading] = useState(false)
  const [attemptError, setAttemptError] = useState('')
  const [attemptVersion, setAttemptVersion] = useState(0)

  const [form, setForm] = useState<FormState>(emptyForm)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const [remainingToday, setRemainingToday] = useState<number | null>(null)
  const [quotaError, setQuotaError] = useState('')
  const [quotaVersion, setQuotaVersion] = useState(0)
  const [preview, setPreview] = useState<{
    blueprint: PlanBlueprint
    examDate: string
    startMonday: string
  } | null>(null)
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState('')
  const generatingRef = useRef(false)

  const [currentPlan, setCurrentPlan] = useState<CurrentPlan | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [confirmError, setConfirmError] = useState('')
  const confirmingRef = useRef(false)
  const [filling, setFilling] = useState(false)
  const [fillError, setFillError] = useState('')
  const fillingRef = useRef(false)

  const [planMaterials, setPlanMaterials] = useState<Material[]>([])
  const [materialLoading, setMaterialLoading] = useState(true)
  const [materialError, setMaterialError] = useState('')
  const [materialVersion, setMaterialVersion] = useState(0)
  const [selectedMaterialIds, setSelectedMaterialIds] = useState<Set<string>>(() => new Set())
  const [lastMaterialUsage, setLastMaterialUsage] = useState<PlanMaterialUsage | null>(null)

  const todayISO = useMemo(() => toLocalISODate(new Date()), [])
  const formDaysUntil = form.examDate ? daysUntil(form.examDate) : null
  const showLightPlanHint =
    formDaysUntil !== null && formDaysUntil >= 0 && formDaysUntil < LIGHT_PLAN_DAYS
  const showTightPlanHint =
    formDaysUntil !== null && formDaysUntil >= LIGHT_PLAN_DAYS && formDaysUntil <= TIGHT_PLAN_DAYS
  const showFarPlanHint = formDaysUntil !== null && formDaysUntil > FAR_PLAN_DAYS
  const formDailyMinutes = form.dailyMinutes.trim() ? Number(form.dailyMinutes) : null
  const showShortMinutesHint =
    formDailyMinutes !== null && formDailyMinutes > 0 && formDailyMinutes < MIN_RECOMMENDED_MINUTES
  const savedDaysUntil = goal ? daysUntil(goal.examDate) : null
  const goalLocked = currentPlan !== null

  const weekStartLabel = useMemo(() => {
    if (!currentPlan) return ''
    const today = parseLocalDate(todayISO)
    if (!today) return ''
    const weekday = today.getDay()
    const offset = weekday === 0 ? -6 : 1 - weekday
    const thisMonday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset)
    return currentPlan.week.weekStart > toLocalISODate(thisMonday)
      ? '，任务从下周一开始'
      : '，任务从确认日开始'
  }, [currentPlan, todayISO])

  const planDayGroups = useMemo(() => {
    if (!currentPlan) return []
    const sorted = [...currentPlan.week.tasks].sort((a, b) => a.date.localeCompare(b.date))
    const groups: { date: string; tasks: PlanTask[] }[] = []
    for (const task of sorted) {
      const last = groups[groups.length - 1]
      if (last && last.date === task.date) {
        last.tasks.push(task)
      } else {
        groups.push({ date: task.date, tasks: [task] })
      }
    }
    return groups
  }, [currentPlan])

  useEffect(() => {
    if (!user) {
      setLoading(false)
      return
    }

    let active = true
    setLoading(true)
    setError('')

    const load = async () => {
      try {
        const [loadedGoal, loadedPlan] = await Promise.all([
          fetchStudyGoal(user.id),
          fetchCurrentPlan(user.id),
        ])
        if (!active) return

        setGoal(loadedGoal)
        setForm(loadedGoal ? formFromGoal(loadedGoal) : emptyForm())
        setCurrentPlan(loadedPlan)
        setErrors({})
        setSaveError('')
        setSaved(false)
      } catch (cause) {
        console.error('加载备考目标失败：', cause)
        if (!active) return
        setError(toUserMessage(cause, 'loadGoal'))
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()

    return () => {
      active = false
    }
  }, [user, version])

  useEffect(() => {
    if (!user) {
      setRecentAttempt(null)
      setAttemptError('')
      setAttemptLoading(false)
      return
    }

    let active = true
    setAttemptLoading(true)
    setAttemptError('')

    void fetchRecentAttempts(user.id, 1)
      .then((items) => {
        if (active) setRecentAttempt(items[0] ?? null)
      })
      .catch((cause: unknown) => {
        console.error('加载最近练习失败：', cause)
        if (!active) return
        setRecentAttempt(null)
        setAttemptError(toUserMessage(cause, 'recentAttempt'))
      })
      .finally(() => {
        if (active) setAttemptLoading(false)
      })

    return () => {
      active = false
    }
  }, [user, attemptVersion])

  useEffect(() => {
    if (!user) {
      setRemainingToday(null)
      setQuotaError('')
      return
    }

    let active = true
    setQuotaError('')

    void fetchAiQuota(user.id)
      .then((snapshot) => {
        if (active) setRemainingToday(snapshot.remainingToday)
      })
      .catch((cause: unknown) => {
        console.error('加载今日 AI 额度失败：', cause)
        if (!active) return
        setRemainingToday(null)
        setQuotaError(toUserMessage(cause, 'loadQuota'))
      })

    return () => {
      active = false
    }
  }, [user, quotaVersion])

  useEffect(() => {
    if (!user) {
      setPlanMaterials([])
      setSelectedMaterialIds(new Set())
      setMaterialError('')
      setMaterialLoading(false)
      setLastMaterialUsage(null)
      return
    }

    let active = true
    setMaterialLoading(true)
    setMaterialError('')

    void fetchPlanningMaterials(user.id)
      .then((loaded) => {
        if (!active) return
        setPlanMaterials(loaded)
        setSelectedMaterialIds(new Set(loaded.map((material) => material.id)))
        setLastMaterialUsage(null)
      })
      .catch((cause: unknown) => {
        console.error('加载规划资料失败：', cause)
        if (!active) return
        setPlanMaterials([])
        setSelectedMaterialIds(new Set())
        setLastMaterialUsage(null)
        setMaterialError(toUserMessage(cause, 'loadMaterials'))
      })
      .finally(() => {
        if (active) setMaterialLoading(false)
      })

    return () => {
      active = false
    }
  }, [user, materialVersion])

  const materialPreview = useMemo(
    () => simulatePlanMaterials(planMaterials, selectedMaterialIds),
    [planMaterials, selectedMaterialIds],
  )

  const stageRanges = useMemo(() => {
    if (!preview) return []
    let nextStart = 1
    return preview.blueprint.stages.map((stage) => {
      const start = nextStart
      const end = start + stage.weeks - 1
      nextStart = end + 1
      return { stage, start, end }
    })
  }, [preview])

  const refresh = () => setVersion((value) => value + 1)

  const retryMaterials = () => setMaterialVersion((value) => value + 1)

  const toggleMaterial = (id: string) => {
    if (generating || confirming || filling) return
    setSelectedMaterialIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    setLastMaterialUsage(null)
  }

  const retryAttempts = () => setAttemptVersion((value) => value + 1)

  const updateForm = (patch: Partial<FormState>) => {
    if (goalLocked) return
    setForm((prev) => ({ ...prev, ...patch }))
    setSaved(false)
  }

  const toggleSubject = (subject: SubjectId) => {
    if (goalLocked) return
    setForm((prev) => ({
      ...prev,
      weakSubjects: prev.weakSubjects.includes(subject)
        ? prev.weakSubjects.filter((item) => item !== subject)
        : [...prev.weakSubjects, subject],
    }))
    setSaved(false)
  }

  const handleGenerate = async () => {
    if (!goal || generatingRef.current || confirmingRef.current) return

    generatingRef.current = true
    setGenerating(true)
    setGenerateError('')
    setConfirmError('')
    setLastMaterialUsage(null)

    try {
      const result = await generateBlueprint(Array.from(selectedMaterialIds))
      if (result.ok) {
        setPreview({
          blueprint: result.blueprint,
          examDate: result.examDate,
          startMonday: result.startMonday,
        })
        setLastMaterialUsage(result.materialUsage ?? null)
        if (result.remainingToday !== undefined) {
          setRemainingToday(result.remainingToday)
        }
      } else {
        setGenerateError(result.message)
        if (result.remainingToday !== undefined) {
          setRemainingToday(result.remainingToday)
        }
      }
    } finally {
      generatingRef.current = false
      setGenerating(false)
    }
  }

  const handleConfirm = async () => {
    if (!preview || confirmingRef.current) return

    confirmingRef.current = true
    setConfirming(true)
    setConfirmError('')
    setLastMaterialUsage(null)

    try {
      const result = await confirmPlan({
        examDate: preview.examDate,
        startMonday: preview.startMonday,
        blueprint: preview.blueprint,
        materialIds: Array.from(selectedMaterialIds),
      })
      if (result.ok) {
        setCurrentPlan(result.plan)
        setPreview(null)
        setGenerateError('')
        setLastMaterialUsage(result.materialUsage ?? null)
        if (result.remainingToday !== undefined) {
          setRemainingToday(result.remainingToday)
        }
      } else {
        setConfirmError(result.message)
        if (result.expired) {
          setPreview(null)
        }
        if (result.remainingToday !== undefined) {
          setRemainingToday(result.remainingToday)
        }
      }
    } finally {
      confirmingRef.current = false
      setConfirming(false)
    }
  }

  const handleFillWeek = async () => {
    if (fillingRef.current || confirmingRef.current || generatingRef.current) return

    fillingRef.current = true
    setFilling(true)
    setFillError('')
    setLastMaterialUsage(null)

    try {
      const result = await fillPlanWeek(Array.from(selectedMaterialIds))
      if (result.ok) {
        setCurrentPlan(result.plan)
        setLastMaterialUsage(result.materialUsage ?? null)
        if (result.remainingToday !== undefined) {
          setRemainingToday(result.remainingToday)
        }
      } else {
        setFillError(result.message)
        if (result.remainingToday !== undefined) {
          setRemainingToday(result.remainingToday)
        }
        if (result.expired) {
          refresh()
        }
      }
    } finally {
      fillingRef.current = false
      setFilling(false)
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving || goalLocked) return

    const nextErrors = validate(form)
    setErrors(nextErrors)
    setSaveError('')
    setSaved(false)
    if (Object.keys(nextErrors).length > 0) return

    const userId = user?.id
    if (!userId) {
      setSaveError('登录状态已失效，请重新登录后再保存')
      return
    }

    setSaving(true)
    try {
      const savedGoal = await saveStudyGoal({
        userId,
        examDate: form.examDate,
        targetBand: Number(form.targetBand),
        dailyMinutes: Number(form.dailyMinutes),
        weakSubjects: form.weakSubjects,
        currentLevel: form.levelMode === 'self' ? form.currentLevel || null : null,
        mockBand: form.levelMode === 'mock' ? Number(form.mockBand) : null,
      })
      setGoal(savedGoal)
      setForm(formFromGoal(savedGoal))
      setSaved(true)
      setPreview(null)
      setGenerateError('')
    } catch (cause) {
      setSaveError(toUserMessage(cause, 'saveGoal'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Study Planner"
        title="备考军师"
        description="先设定考试日期、目标分数与每天能投入的时间，后面的备考蓝图会据此安排。目标只保存在你的账号下。"
        actions={
          error ? undefined : (
            <Button variant="secondary" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCw size={15} className={cn(loading && 'animate-spin')} />
              重新加载
            </Button>
          )
        }
      />

      {error && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-rose-100 bg-rose-50/60 px-4 py-2.5 text-sm text-ink-soft">
          <AlertCircle size={16} className="shrink-0 text-rose-500" />
          <span className="min-w-0 flex-1">{error}</span>
          <Button variant="secondary" size="sm" onClick={refresh}>
            重试
          </Button>
        </div>
      )}

      {loading ? (
        <Card className="flex min-h-40 flex-col items-center justify-center gap-3 p-8 text-center">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" />
          <p className="text-sm text-ink-muted">正在读取备考目标…</p>
        </Card>
      ) : error ? null : (
        <>
          {!goal && (
            <EmptyState
              className="mb-5 bg-brand-soft/30"
              icon={<Compass size={22} />}
              title="先定一个目标"
              description="填写考试日期、目标分数和每天可投入的时长，保存后随时回来调整。下一步会据此生成备考蓝图。"
              action={
                <Button
                  onClick={() => {
                    const field = document.getElementById('planner-exam-date')
                    field?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    field?.focus({ preventScroll: true })
                  }}
                >
                  设置备考目标
                  <ArrowRight size={16} />
                </Button>
              }
            />
          )}

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              {goal && (
                <Card className="p-5">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                      <Target size={16} className="text-ink-muted" />
                      当前目标
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      上次保存于 {formatDate(goal.updatedAt)}
                    </p>
                  </div>

                  <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                      <dt className="text-[11px] text-ink-muted">考试日期</dt>
                      <dd className="mt-0.5 text-sm font-medium text-ink">
                        {examDateLabel(goal.examDate)}
                        {savedDaysUntil !== null && savedDaysUntil >= 0 && (
                          <span className="ml-1.5 text-xs font-normal text-ink-muted">
                            {savedDaysUntil === 0 ? '今天考试' : `还有 ${savedDaysUntil} 天`}
                          </span>
                        )}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                      <dt className="text-[11px] text-ink-muted">目标分数</dt>
                      <dd className="mt-0.5 text-sm font-medium tabular text-ink">
                        Band {formatBand(goal.targetBand)}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                      <dt className="text-[11px] text-ink-muted">每日可用时长</dt>
                      <dd className="mt-0.5 text-sm font-medium tabular text-ink">
                        {goal.dailyMinutes} 分钟
                      </dd>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                      <dt className="text-[11px] text-ink-muted">薄弱项</dt>
                      <dd className="mt-1 flex flex-wrap gap-1.5">
                        {goal.weakSubjects.length ? (
                          goal.weakSubjects.map((subject) => {
                            const meta = subjectMap[subject]
                            return (
                              <Badge key={subject} tone="amber">
                                {meta.name}
                              </Badge>
                            )
                          })
                        ) : (
                          <span className="text-xs text-ink-muted">暂未选择</span>
                        )}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                      <dt className="text-[11px] text-ink-muted">当前水平</dt>
                      <dd className="mt-0.5 text-sm font-medium text-ink">
                        {goal.mockBand !== null ? (
                          <span className="tabular">模考 Band {formatBand(goal.mockBand)}</span>
                        ) : goal.currentLevel ? (
                          currentLevelLabel(goal.currentLevel)
                        ) : (
                          <span className="text-xs font-normal text-ink-muted">未填写</span>
                        )}
                      </dd>
                    </div>
                  </dl>
                </Card>
              )}

              {goal && (
                <PlanMaterialPicker
                  materials={planMaterials}
                  selectedIds={selectedMaterialIds}
                  onToggle={toggleMaterial}
                  preview={materialPreview}
                  loading={materialLoading}
                  error={materialError}
                  onRetry={retryMaterials}
                  disabled={generating || confirming || filling}
                  usage={lastMaterialUsage}
                />
              )}

              {currentPlan && (
                <Card className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                        <CalendarDays size={16} className="text-ink-muted" />
                        第 1 周
                      </h2>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {formatDateWithWeekday(currentPlan.week.weekStart)} –{' '}
                        {formatDateWithWeekday(currentPlan.week.weekEnd)} · {currentPlan.week.theme}
                        {currentPlan.week.pendingReason === 'quota' ? '' : weekStartLabel}
                      </p>
                    </div>
                    <Badge tone="brand">蓝图 v{currentPlan.version.version}</Badge>
                  </div>

                  {currentPlan.week.status === 'pending' ? (
                    <div className="mt-4 space-y-3">
                      {currentPlan.week.pendingReason === 'weekend' ? (
                        <p className="rounded-xl bg-slate-50 px-3 py-3 text-sm leading-relaxed text-ink-soft">
                          {PLAN_PENDING_WEEKEND_MESSAGE}
                        </p>
                      ) : (
                        <>
                          <p className="rounded-xl bg-slate-50 px-3 py-3 text-sm leading-relaxed text-ink-soft">
                            {PLAN_PENDING_QUOTA_MESSAGE}
                          </p>
                          <p className="text-xs leading-relaxed text-ink-muted">
                            {PLAN_PENDING_QUOTA_HINT}
                          </p>
                          {remainingToday === 0 && (
                            <p className="text-xs text-rose-600">{AI_ERROR_MESSAGES.limit_exceeded}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-3">
                            <Button
                              type="button"
                              onClick={handleFillWeek}
                              disabled={materialLoading || filling || (remainingToday !== null && remainingToday <= 1)}
                            >
                              <Sparkles size={16} className={cn(filling && 'animate-pulse')} />
                              {filling ? '生成中…' : WEEK_GENERATE_BUTTON_LABEL}
                            </Button>
                            {filling && (
                              <span className="text-xs text-ink-muted">
                                正在生成第 1 周，大约需要十几秒…
                              </span>
                            )}
                          </div>
                          {fillError && (
                            <div
                              role="alert"
                              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
                            >
                              <AlertCircle size={16} className="mt-0.5 shrink-0" />
                              <span>{fillError}</span>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="mt-4 rounded-xl bg-brand-soft/40 px-3 py-2.5">
                        <p className="text-xs font-medium text-ink-soft">本周重点</p>
                        <ul className="mt-1.5 space-y-1">
                          {currentPlan.week.focus.map((line, index) => (
                            <li
                              key={`${index}-${line}`}
                              className="flex items-start gap-1.5 text-xs leading-relaxed text-ink-soft"
                            >
                              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand" />
                              <span className="min-w-0">{line}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="mt-4 space-y-3">
                        {planDayGroups.map((group) => (
                          <div key={group.date}>
                            <p className="text-xs font-medium text-ink-muted">
                              {formatDateWithWeekday(group.date)}
                            </p>
                            <ul className="mt-1.5 space-y-1.5">
                              {group.tasks.map((task) => (
                                <li
                                  key={task.id}
                                  className="rounded-xl border border-line bg-slate-50/60 px-3 py-2.5"
                                >
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="min-w-0 flex-1 text-sm text-ink">
                                      {task.title}
                                    </span>
                                    <Badge tone="neutral">{TASK_TYPE_LABELS[task.type]}</Badge>
                                    <span className="text-xs tabular text-ink-muted">
                                      {task.durationMinutes} 分钟
                                    </span>
                                  </div>
                                  {task.setTitle && (
                                    <p className="mt-1 text-xs text-ink-muted">
                                      题集：{task.setTitle}
                                    </p>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>

                      <p className="mt-4 text-[11px] leading-relaxed text-ink-muted">
                        任务为只读预览，练习功能将在后续开放。
                      </p>
                    </>
                  )}
                </Card>
              )}

              {goal && (
                <Card className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                        <Sparkles size={16} className="text-ink-muted" />
                        备考蓝图
                      </h2>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        先生成阶段划分与每周主题的预览，确认后再按周细化。
                      </p>
                    </div>
                    {preview && <Badge tone="brand">预览未保存</Badge>}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <Button
                      type="button"
                      onClick={handleGenerate}
                      disabled={materialLoading || generating || confirming || remainingToday === 0}
                    >
                      <Sparkles size={16} className={cn(generating && 'animate-pulse')} />
                      {generating ? '生成中…' : preview || currentPlan ? '重新生成蓝图' : '生成备考蓝图'}
                    </Button>
                    <span className="text-xs text-ink-muted">
                      今日 AI 剩余 {remainingToday ?? '—'}/{AI_DAILY_LIMIT} 次（计划与批改共用）
                    </span>
                  </div>

                  {remainingToday === 0 && (
                    <p className="mt-2 text-xs text-rose-600">{AI_ERROR_MESSAGES.limit_exceeded}</p>
                  )}

                  {quotaError && (
                    <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-rose-600">
                      <span>{quotaError}</span>
                      <button
                        type="button"
                        className="underline underline-offset-2 hover:text-rose-700"
                        onClick={() => setQuotaVersion((value) => value + 1)}
                      >
                        重试
                      </button>
                    </p>
                  )}

                  {generateError && (
                    <div
                      role="alert"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
                    >
                      <AlertCircle size={16} className="mt-0.5 shrink-0" />
                      <span>{generateError}</span>
                    </div>
                  )}

                  {generating ? (
                    <p className="mt-4 rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-muted">
                      正在生成备考蓝图，大约需要十几秒…
                    </p>
                  ) : preview ? (
                    <div className="mt-4 space-y-4">
                      <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-ink-muted">
                        预览不会保存，刷新后消失；重新生成会再消耗 1 次额度。共{' '}
                        {preview.blueprint.totalWeeks} 周。
                      </p>

                      <div className="grid gap-2 sm:grid-cols-2">
                        {stageRanges.map(({ stage, start, end }) => (
                          <div
                            key={`${start}-${stage.name}`}
                            className="rounded-xl border border-line bg-slate-50/60 px-3 py-2.5"
                          >
                            <p className="text-[11px] text-ink-muted">
                              第 {start}–{end} 周
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-ink">{stage.name}</p>
                            <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                              {stage.goal}
                            </p>
                            <p className="mt-1 text-[11px] text-ink-muted">
                              重点：{stage.focus.join('、')}
                            </p>
                          </div>
                        ))}
                      </div>

                      <div>
                        <p className="text-xs font-medium text-ink-soft">每周主题</p>
                        <ol className="mt-2 space-y-1.5">
                          {preview.blueprint.weeks.map((week) => (
                            <li
                              key={week.week}
                              className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-ink-soft"
                            >
                              <span className="shrink-0 font-medium tabular text-ink">
                                第 {week.week} 周
                              </span>
                              <span className="min-w-0">{week.theme}</span>
                            </li>
                          ))}
                        </ol>
                      </div>

                      <div className="rounded-xl border border-brand/30 bg-brand-soft/30 px-3 py-3">
                        <p className="text-xs leading-relaxed text-ink-soft">
                          确认后蓝图会保存为当前计划，并立即生成第 1 周任务；目标随后转为只读。
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-3">
                          <Button
                            type="button"
                            onClick={handleConfirm}
                            disabled={materialLoading || confirming || generating || remainingToday === 0}
                          >
                            {CONFIRM_BUTTON_LABEL}
                          </Button>
                          {confirming && (
                            <span className="text-xs text-ink-muted">
                              正在生成第 1 周，大约需要十几秒…
                            </span>
                          )}
                        </div>
                        {confirmError && (
                          <div
                            role="alert"
                            className="mt-2.5 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
                          >
                            <AlertCircle size={14} className="mt-0.5 shrink-0" />
                            <span>{confirmError}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="mt-4 rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm leading-relaxed text-ink-muted">
                      {currentPlan
                        ? '已确认蓝图并生成第 1 周。重新生成会得到新的预览，确认后成为新版本，旧版保留 24 小时撤销窗口。'
                        : '还没有蓝图预览。点击上方按钮生成，预览只存在于当前页面，不会保存。'}
                    </p>
                  )}
                </Card>
              )}

              <Card className="p-5 md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                      {goal ? '备考目标' : '设定备考目标'}
                      {goalLocked && <Badge tone="brand">蓝图已确认</Badge>}
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {goalLocked
                        ? '蓝图已确认，目标不可修改；如需调整请重新生成蓝图。'
                        : '保存后仍可随时修改；目标仅当前账号可见。'}
                    </p>
                  </div>
                  {saved && !goalLocked && <Badge tone="emerald">目标已保存</Badge>}
                </div>

                {saveError && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
                  >
                    <AlertCircle size={16} className="mt-0.5 shrink-0" />
                    <span>{saveError}</span>
                  </div>
                )}

                <form className="mt-5 space-y-4" noValidate onSubmit={handleSubmit}>
                  <label className="block" htmlFor="planner-exam-date">
                    <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-ink">
                      <CalendarDays size={15} className="text-ink-muted" />
                      考试日期
                    </span>
                    <input
                      id="planner-exam-date"
                      type="date"
                      min={todayISO}
                      value={form.examDate}
                      onChange={(event) => updateForm({ examDate: event.target.value })}
                      disabled={goalLocked}
                      aria-invalid={Boolean(errors.examDate)}
                      aria-describedby={errors.examDate ? 'planner-exam-date-error' : undefined}
                      className={cn(fieldClass(Boolean(errors.examDate)), goalLocked && 'cursor-not-allowed opacity-70')}
                    />
                    {errors.examDate && (
                      <span
                        id="planner-exam-date-error"
                        className="mt-1.5 block text-xs text-rose-600"
                      >
                        {errors.examDate}
                      </span>
                    )}
                    {showLightPlanHint && (
                      <span className="mt-1.5 block rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs leading-relaxed text-amber-800">
                        距离考试不足 {LIGHT_PLAN_DAYS} 天，建议只安排复习、错题和模考为主的轻量任务。
                      </span>
                    )}
                    {showTightPlanHint && (
                      <span className="mt-1.5 block rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs leading-relaxed text-amber-800">
                        时间较紧，建议以模考和薄弱项为主。
                      </span>
                    )}
                    {showFarPlanHint && (
                      <span className="mt-1.5 block rounded-lg bg-sky-50 px-2.5 py-1.5 text-xs leading-relaxed text-sky-800">
                        考试日期超过 12 个月，建议先排前 3 个月，到期后请重新规划。
                      </span>
                    )}
                  </label>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block" htmlFor="planner-target-band">
                      <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-ink">
                        <Target size={15} className="text-ink-muted" />
                        目标分数
                      </span>
                      <input
                        id="planner-target-band"
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        min={MIN_BAND}
                        max={MAX_BAND}
                        placeholder="例如 6.5"
                        value={form.targetBand}
                        onChange={(event) => updateForm({ targetBand: event.target.value })}
                        disabled={goalLocked}
                        aria-invalid={Boolean(errors.targetBand)}
                        aria-describedby={
                          errors.targetBand ? 'planner-target-band-error' : undefined
                        }
                        className={cn(
                          fieldClass(Boolean(errors.targetBand)),
                          'tabular',
                          goalLocked && 'cursor-not-allowed opacity-70',
                        )}
                      />
                      {errors.targetBand && (
                        <span
                          id="planner-target-band-error"
                          className="mt-1.5 block text-xs text-rose-600"
                        >
                          {errors.targetBand}
                        </span>
                      )}
                    </label>

                    <label className="block" htmlFor="planner-daily-minutes">
                      <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-ink">
                        <Clock3 size={15} className="text-ink-muted" />
                        每日可用时长（分钟）
                      </span>
                      <input
                        id="planner-daily-minutes"
                        type="number"
                        inputMode="numeric"
                        step="1"
                        min={MIN_DAILY_MINUTES}
                        max={MAX_DAILY_MINUTES}
                        placeholder="例如 90"
                        value={form.dailyMinutes}
                        onChange={(event) => updateForm({ dailyMinutes: event.target.value })}
                        disabled={goalLocked}
                        aria-invalid={Boolean(errors.dailyMinutes)}
                        aria-describedby={
                          errors.dailyMinutes ? 'planner-daily-minutes-error' : undefined
                        }
                        className={cn(
                          fieldClass(Boolean(errors.dailyMinutes)),
                          'tabular',
                          goalLocked && 'cursor-not-allowed opacity-70',
                        )}
                      />
                      {errors.dailyMinutes && (
                        <span
                          id="planner-daily-minutes-error"
                          className="mt-1.5 block text-xs text-rose-600"
                        >
                          {errors.dailyMinutes}
                        </span>
                      )}
                      {showShortMinutesHint && (
                        <span className="mt-1.5 block rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs leading-relaxed text-amber-800">
                          每天投入时间偏少，建议每天至少 {RECOMMENDED_MINUTES} 分钟。
                        </span>
                      )}
                    </label>
                  </div>

                  <fieldset>
                    <legend className="mb-1.5 text-sm font-medium text-ink">当前水平（选填）</legend>
                    <p className="mb-2 text-xs leading-relaxed text-ink-muted">
                      填了会让计划更贴合你的起点；不填也会正常生成。模考分与四档自评二选一即可。
                    </p>
                    <div
                      role="radiogroup"
                      aria-label="当前水平填写方式"
                      className="grid grid-cols-3 gap-2 sm:max-w-md"
                    >
                      {(
                        [
                          { mode: 'none', label: '暂不填写' },
                          { mode: 'mock', label: '模考分' },
                          { mode: 'self', label: '四档自评' },
                        ] as const
                      ).map((option) => {
                        const checked = form.levelMode === option.mode
                        return (
                          <button
                            key={option.mode}
                            type="button"
                            role="radio"
                            aria-checked={checked}
                            disabled={goalLocked}
                            onClick={() => updateForm({ levelMode: option.mode })}
                            className={cn(
                              'rounded-xl border px-2 py-2 text-sm transition-colors',
                              goalLocked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer',
                              checked
                                ? 'border-brand bg-brand-soft font-medium text-brand'
                                : 'border-line bg-slate-50/70 text-ink-soft hover:border-slate-300',
                            )}
                          >
                            {option.label}
                          </button>
                        )
                      })}
                    </div>

                    {form.levelMode === 'mock' && (
                      <label className="mt-3 block sm:max-w-xs" htmlFor="planner-mock-band">
                        <span className="mb-1.5 block text-xs font-medium text-ink-soft">
                          最近一次模考总分
                        </span>
                        <input
                          id="planner-mock-band"
                          type="number"
                          inputMode="decimal"
                          step="0.1"
                          min={MIN_BAND}
                          max={MAX_BAND}
                          placeholder="例如 6.0"
                          value={form.mockBand}
                          onChange={(event) => updateForm({ mockBand: event.target.value })}
                          disabled={goalLocked}
                          aria-invalid={Boolean(errors.currentLevel)}
                          className={cn(
                            fieldClass(Boolean(errors.currentLevel)),
                            'tabular',
                            goalLocked && 'cursor-not-allowed opacity-70',
                          )}
                        />
                      </label>
                    )}

                    {form.levelMode === 'self' && (
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {CURRENT_LEVEL_OPTIONS.map((option) => {
                          const checked = form.currentLevel === option.value
                          return (
                            <label
                              key={option.value}
                              className={cn(
                                'flex cursor-pointer flex-col rounded-xl border px-3 py-2.5 text-sm transition-colors',
                                goalLocked && 'cursor-not-allowed opacity-70',
                                checked
                                  ? 'border-brand bg-brand-soft text-brand'
                                  : 'border-line bg-slate-50/70 text-ink-soft hover:border-slate-300',
                              )}
                            >
                              <span className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name="planner-current-level"
                                  checked={checked}
                                  onChange={() => updateForm({ currentLevel: option.value })}
                                  disabled={goalLocked}
                                  className="h-4 w-4 accent-brand"
                                />
                                <span className="font-medium">{option.label}</span>
                              </span>
                              <span className="mt-1 text-[11px] text-ink-muted">{option.desc}</span>
                            </label>
                          )
                        })}
                      </div>
                    )}

                    {errors.currentLevel && (
                      <span className="mt-1.5 block text-xs text-rose-600">
                        {errors.currentLevel}
                      </span>
                    )}
                  </fieldset>

                  <fieldset>
                    <legend className="mb-1.5 text-sm font-medium text-ink">薄弱项</legend>
                    <p className="mb-2 text-xs text-ink-muted">可多选，也可以先不选。</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {subjects.map((subject) => {
                        const checked = form.weakSubjects.includes(subject.id)
                        return (
                          <label
                            key={subject.id}
                            className={cn(
                              'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors',
                              goalLocked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer',
                              checked
                                ? 'border-brand bg-brand-soft text-brand'
                                : 'border-line bg-slate-50/70 text-ink-soft hover:border-slate-300',
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSubject(subject.id)}
                              disabled={goalLocked}
                              className="h-4 w-4 accent-brand"
                            />
                            {subject.name}
                          </label>
                        )
                      })}
                    </div>
                  </fieldset>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Button type="submit" disabled={saving || goalLocked}>
                      {saving ? '保存中…' : goalLocked ? '目标已锁定' : goal ? '保存修改' : '保存目标'}
                      {!saving && !goalLocked && <ArrowRight size={16} />}
                    </Button>
                    <span className="text-xs text-ink-muted">
                      {goalLocked
                        ? '蓝图已确认，目标不可修改。'
                        : '保存后可刷新页面，目标会自动回填。'}
                    </span>
                  </div>
                </form>
              </Card>
            </div>

            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-ink">最近一次练习</h2>
                  <p className="mt-0.5 text-xs text-ink-muted">作为设定目标分数时的参考</p>
                </div>
                {recentAttempt && <Badge tone="brand">正确率参考</Badge>}
              </div>

              {attemptLoading ? (
                <p className="mt-4 rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-muted">
                  正在读取最近练习…
                </p>
              ) : attemptError ? (
                <div
                  role="alert"
                  className="mt-4 rounded-2xl border border-dashed border-rose-200 bg-rose-50/40 px-4 py-6 text-center"
                >
                  <p className="text-sm leading-relaxed text-ink-soft">{attemptError}</p>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-3"
                    onClick={retryAttempts}
                  >
                    <RefreshCw size={14} />
                    重试
                  </Button>
                </div>
              ) : recentAttempt ? (
                <Link
                  to={`/results/${recentAttempt.id}`}
                  className="mt-4 block rounded-2xl border border-line bg-slate-50/60 px-4 py-3 transition-colors hover:border-slate-300 hover:bg-slate-50"
                >
                  <p className="truncate text-sm font-medium text-ink">{recentAttempt.title}</p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {subjectMap[recentAttempt.subject].name} ·{' '}
                    {relativeDay(recentAttempt.finishedAt)}
                  </p>
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <span className="text-2xl font-semibold tabular text-ink">
                      {formatPercent(recentAttempt.accuracy)}
                    </span>
                    <span className="text-xs text-ink-muted">正确率</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    {recentAttempt.score}/{recentAttempt.total} 题 · Band{' '}
                    {formatBand(recentAttempt.band)}
                  </p>
                </Link>
              ) : (
                <p className="mt-4 rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm leading-relaxed text-ink-muted">
                  还没有听力 / 阅读练习记录。完成一套题后，这里会显示最近一次正确率作为参考。
                </p>
              )}

              <p className="mt-4 text-[11px] leading-relaxed text-ink-muted">
                考试日期、目标分数与每日时长只保存在你的账号下，其他账号无法查看或修改。
              </p>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
