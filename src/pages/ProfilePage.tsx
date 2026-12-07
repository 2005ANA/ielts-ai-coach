import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertCircle,
  BarChart3,
  BookOpenCheck,
  CalendarRange,
  Headphones,
  LogOut,
  ListChecks,
  PenLine,
  RefreshCw,
  Target,
  UserRound,
} from 'lucide-react'
import type { SpeakingAttempt, WritingSubmission } from '../types'
import { useAuth } from '../context/AuthContext'
import {
  countUserAttempts,
  fetchQuestionTagsBySetIds,
  fetchRecentAttempts,
  type AttemptHistoryItem,
} from '../data/attempts'
import { countWritingSubmissions, fetchRecentWritingSubmissions } from '../data/writing'
import { countSpeakingSubmissions, fetchRecentSpeakingSubmissions } from '../data/speaking'
import {
  buildAccuracyTrend,
  buildPracticeFrequency,
  rankWeakQuestionTypes,
  summarizeAttempts,
} from '../lib/score'
import { toUserMessage } from '../lib/api'
import { formatBand, formatDate, formatDay, formatDuration, formatPercent, relativeDay } from '../lib/format'
import { cn } from '../lib/cn'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button, buttonClass } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { ProgressBar } from '../components/ui/ProgressBar'
import { StatCard } from '../components/ui/StatCard'

const TREND_DAYS = 14
const TARGET_BAND = 7.5

const barTone = (accuracy: number) =>
  accuracy >= 0.75 ? 'bg-accent' : accuracy >= 0.55 ? 'bg-brand' : 'bg-warn'

const weakTone = (accuracy: number) =>
  accuracy >= 0.75 ? 'emerald' : accuracy >= 0.55 ? 'brand' : 'amber'

const showDayLabel = (index: number, total: number) =>
  index % 2 === 0 || index === total - 1

const formatDayStamp = (timestamp: number) => formatDay(new Date(timestamp).toISOString())

export function ProfilePage() {
  const { user, signOut } = useAuth()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [attempts, setAttempts] = useState<AttemptHistoryItem[]>([])
  const [writingSubmissions, setWritingSubmissions] = useState<WritingSubmission[]>([])
  const [speakingAttempts, setSpeakingAttempts] = useState<SpeakingAttempt[]>([])
  const [attemptCount, setAttemptCount] = useState(0)
  const [writingCount, setWritingCount] = useState(0)
  const [speakingCount, setSpeakingCount] = useState(0)
  const [tagById, setTagById] = useState<Record<string, string>>({})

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
        const attemptItems = await fetchRecentAttempts(user.id, 100)
        const setIds = attemptItems.map((attempt) => attempt.setId)

        const [writingItems, speakingItems, attemptsTotal, writingTotal, speakingTotal, tags] =
          await Promise.all([
            fetchRecentWritingSubmissions(user.id, 100),
            fetchRecentSpeakingSubmissions(user.id, 100),
            countUserAttempts(user.id),
            countWritingSubmissions(user.id),
            countSpeakingSubmissions(user.id),
            fetchQuestionTagsBySetIds(setIds),
          ])

        if (!active) return

        setAttempts(attemptItems)
        setWritingSubmissions(writingItems)
        setSpeakingAttempts(speakingItems)
        setAttemptCount(attemptsTotal)
        setWritingCount(writingTotal)
        setSpeakingCount(speakingTotal)
        setTagById(tags)
      } catch (cause) {
        console.error('加载学习统计失败：', cause)
        if (!active) return
        setError(toUserMessage(cause, 'loadStats'))
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()

    return () => {
      active = false
    }
  }, [user, version])

  const summary = useMemo(() => summarizeAttempts(attempts), [attempts])
  const trend = useMemo(() => buildAccuracyTrend(attempts, TREND_DAYS), [attempts])
  const activities = useMemo(
    () => [
      ...attempts.map((attempt) => ({ kind: 'practice' as const, at: attempt.finishedAt })),
      ...writingSubmissions.map((submission) => ({
        kind: 'writing' as const,
        at: submission.submittedAt,
      })),
      ...speakingAttempts.map((attempt) => ({
        kind: 'speaking' as const,
        at: attempt.createdAt,
      })),
    ],
    [attempts, writingSubmissions, speakingAttempts],
  )
  const frequency = useMemo(
    () => buildPracticeFrequency(activities, TREND_DAYS),
    [activities],
  )
  const weakTypes = useMemo(
    () => rankWeakQuestionTypes(attempts, tagById),
    [attempts, tagById],
  )
  const activityTotal = frequency.reduce((sum, day) => sum + day.total, 0)
  const maxFrequency = Math.max(1, ...frequency.map((day) => day.total))
  const recent = attempts.slice(0, 5)

  const profile = {
    name: user?.displayName || user?.email?.split('@')[0] || '学员',
    email: user?.email ?? '',
    targetBand: TARGET_BAND,
    joinedAt: user?.createdAt ?? new Date().toISOString(),
  }

  const refresh = () => setVersion((value) => value + 1)

  return (
    <div>
      <PageHeader
        eyebrow="Profile"
        title="个人中心"
        description="练习与批改记录保存在 Supabase 云端，仅当前账号可见。做题后回到这里，统计会读取最新记录。"
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCw size={15} className={cn(loading && 'animate-spin')} />
              刷新统计
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void signOut()}>
              <LogOut size={15} />
              退出登录
            </Button>
          </>
        }
      />

      <Card className="mb-5 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <UserRound size={22} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold text-ink">{profile.name}</h2>
              <Badge tone="emerald">已登录</Badge>
            </div>
            <p className="mt-0.5 truncate text-xs text-ink-muted">{profile.email}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <Badge tone="amber">
            <Target size={12} />
            目标 {formatBand(profile.targetBand)}
          </Badge>
          <span>加入于 {formatDate(profile.joinedAt)}</span>
        </div>
      </Card>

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
          <p className="text-sm text-ink-muted">正在汇总你的学习记录…</p>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
            <StatCard
              label="练习次数"
              value={attemptCount}
              suffix="次"
              hint={summary.avgBand ? `平均 Band ${summary.avgBand.toFixed(1)}` : '还没有听力 / 阅读记录'}
              icon={<BarChart3 size={15} />}
              tone="brand"
            />
            <StatCard
              label="平均正确率"
              value={formatPercent(summary.avgAccuracy)}
              hint={
                summary.questions
                  ? `${summary.questions} 题中答对 ${summary.correct} 题`
                  : '完成一套题后统计'
              }
              icon={<Target size={15} />}
              tone="emerald"
            />
            <StatCard
              label="写作批改"
              value={writingCount}
              suffix="篇"
              hint={
                writingSubmissions.length
                  ? `最近 ${formatDay(writingSubmissions[0].submittedAt)}`
                  : '还没有提交作文'
              }
              icon={<PenLine size={15} />}
              tone="amber"
            />
            <StatCard
              label="口语练习"
              value={speakingCount}
              suffix="次"
              hint={
                speakingAttempts.length
                  ? `最近 ${formatDay(speakingAttempts[0].createdAt)}`
                  : '还没有口语记录'
              }
              icon={<Headphones size={15} />}
              tone="violet"
            />
          </div>

          <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              <Card className="p-5 md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-ink">正确率趋势</h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      近 14 天听力 / 阅读，按当天题目数加权
                    </p>
                  </div>
                  <Badge tone="brand">平均 {formatPercent(summary.avgAccuracy)}</Badge>
                </div>

                {attempts.length ? (
                  <div className="mt-5 flex h-40 items-end gap-1 sm:gap-2">
                    {trend.map((point, index) => (
                      <div
                        key={point.date}
                        className="group flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
                      >
                        <span className="text-[10px] tabular text-ink-muted opacity-0 transition-opacity group-hover:opacity-100">
                          {point.accuracy === null ? '—' : formatPercent(point.accuracy)}
                        </span>
                        <div className="flex h-full w-full max-w-10 items-end">
                          <div
                            className={cn(
                              'w-full rounded-t-lg transition-all duration-500',
                              point.accuracy === null ? 'bg-slate-100' : barTone(point.accuracy),
                            )}
                            style={{
                              height:
                                point.accuracy === null
                                  ? '6%'
                                  : `${Math.max(8, point.accuracy * 100)}%`,
                            }}
                            title={
                              point.accuracy === null
                                ? `${formatDayStamp(point.timestamp)} · 没有练习`
                                : `${formatDayStamp(point.timestamp)} · ${formatPercent(point.accuracy)} · ${point.attempts} 次`
                            }
                          />
                        </div>
                        <span className="text-[10px] text-ink-muted">
                          {showDayLabel(index, trend.length)
                            ? formatDayStamp(point.timestamp)
                            : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    className="mt-4"
                    icon={<BarChart3 size={22} />}
                    title="还没有练习数据"
                    description="完成一套听力或阅读后，这里会显示近 14 天的正确率趋势。"
                    action={
                      <Link to="/bank/listening" className={buttonClass('primary', 'sm')}>
                        去练一套
                      </Link>
                    }
                  />
                )}
              </Card>

              <Card className="p-5 md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                      <Activity size={16} className="text-ink-muted" />
                      练习频次
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">近 14 天每天完成的练习量</p>
                  </div>
                  <Badge tone="neutral">共 {activityTotal} 次</Badge>
                </div>

                {activityTotal ? (
                  <>
                    <div className="mt-5 flex h-32 items-end gap-1 sm:gap-2">
                      {frequency.map((day, index) => {
                        const height = day.total ? Math.max(8, (day.total / maxFrequency) * 100) : 0
                        return (
                          <div
                            key={day.date}
                            className="group flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
                          >
                            <span className="text-[10px] tabular text-ink-muted opacity-0 transition-opacity group-hover:opacity-100">
                              {day.total || '—'}
                            </span>
                            <div className="flex h-full w-full max-w-10 items-end">
                              {day.total ? (
                                <div
                                  className="flex w-full flex-col-reverse overflow-hidden rounded-t-lg"
                                  style={{ height: `${height}%` }}
                                  title={`${formatDayStamp(day.timestamp)} · 听力阅读 ${day.practice} · 写作 ${day.writing} · 口语 ${day.speaking}`}
                                >
                                  {day.practice > 0 && (
                                    <div className="w-full bg-brand" style={{ flexGrow: day.practice }} />
                                  )}
                                  {day.writing > 0 && (
                                    <div className="w-full bg-warn" style={{ flexGrow: day.writing }} />
                                  )}
                                  {day.speaking > 0 && (
                                    <div
                                      className="w-full bg-violetline"
                                      style={{ flexGrow: day.speaking }}
                                    />
                                  )}
                                </div>
                              ) : (
                                <div className="h-1 w-full rounded-full bg-slate-100" />
                              )}
                            </div>
                            <span className="text-[10px] text-ink-muted">
                              {showDayLabel(index, frequency.length)
                                ? formatDayStamp(day.timestamp)
                                : ''}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-ink-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-brand" />
                        听力 / 阅读
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-warn" />
                        写作
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-violetline" />
                        口语
                      </span>
                    </div>
                  </>
                ) : (
                  <EmptyState
                    className="mt-4"
                    icon={<CalendarRange size={22} />}
                    title="近 14 天还没有练习"
                    description="做一套听力、写一篇作文或练一次口语，频次图就会亮起来。"
                    action={
                      <Link to="/bank/reading" className={buttonClass('primary', 'sm')}>
                        去题库看看
                      </Link>
                    }
                  />
                )}
              </Card>

              <Card className="p-5 md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                      <ListChecks size={16} className="text-ink-muted" />
                      薄弱题型
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      按历史正确率从低到高排序，样本量为做过的题目数
                    </p>
                  </div>
                  <Badge tone="amber">{weakTypes.length} 类</Badge>
                </div>

                {weakTypes.length ? (
                  <ul className="mt-4 space-y-3.5">
                    {weakTypes.slice(0, 8).map((item) => (
                      <li key={item.tag}>
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="truncate font-medium text-ink">{item.tag}</span>
                          <span className="shrink-0 text-xs tabular text-ink-muted">
                            {formatPercent(item.accuracy)} · {item.correct}/{item.total} 题
                          </span>
                        </div>
                        <ProgressBar
                          className="mt-1.5"
                          value={item.accuracy * 100}
                          tone={weakTone(item.accuracy)}
                          size="sm"
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    className="mt-4"
                    icon={<ListChecks size={22} />}
                    title="还没有题型数据"
                    description="完成一套听力或阅读后，会按题目标签统计你的薄弱题型。"
                    action={
                      <Link to="/bank/reading" className={buttonClass('primary', 'sm')}>
                        去练一套
                      </Link>
                    }
                  />
                )}
              </Card>

              <Card className="p-5 md:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-ink">最近练习</h2>
                  <Link to="/bank/listening" className="text-xs font-medium text-brand hover:underline">
                    继续练习
                  </Link>
                </div>
                <ul className="mt-3 divide-y divide-line">
                  {recent.map((attempt) => (
                    <li key={attempt.id}>
                      <Link
                        to={`/results/${attempt.id}`}
                        className="flex flex-wrap items-center gap-3 py-3 transition-colors hover:bg-slate-50/70"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-ink-soft">
                          {attempt.subject === 'listening' ? (
                            <Headphones size={17} />
                          ) : (
                            <BookOpenCheck size={17} />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink">
                            {attempt.title}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-ink-muted">
                            {attempt.subject === 'listening' ? '听力' : '阅读'} ·{' '}
                            {relativeDay(attempt.finishedAt)} · 用时{' '}
                            {formatDuration(attempt.durationSec)}
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="text-xs tabular text-ink-muted">
                            {attempt.score}/{attempt.total}
                          </span>
                          <Badge
                            tone={
                              attempt.band >= 7 ? 'emerald' : attempt.band >= 6 ? 'brand' : 'amber'
                            }
                          >
                            Band {attempt.band.toFixed(1)}
                          </Badge>
                        </span>
                      </Link>
                    </li>
                  ))}
                  {!recent.length && (
                    <li className="py-8 text-center text-xs text-ink-muted">还没有练习记录。</li>
                  )}
                </ul>
              </Card>
            </div>

            <div className="space-y-5">
              <Card className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-ink">写作历史</h2>
                  <Badge tone="amber">{writingCount} 篇</Badge>
                </div>
                <ul className="mt-3 space-y-2">
                  {writingSubmissions.slice(0, 4).map((submission) => (
                    <li key={submission.id}>
                      <Link
                        to={`/writing?submission=${submission.id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 transition-colors hover:bg-slate-50"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-ink">
                            {submission.promptTitle}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-ink-muted">
                            {submission.task === 'task1' ? 'Task 1' : 'Task 2'} ·{' '}
                            {submission.wordCount} 词 · {relativeDay(submission.submittedAt)}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-lg bg-warn-soft px-2 py-1 text-xs font-semibold tabular text-amber-700">
                          {submission.report.overall.toFixed(1)}
                        </span>
                      </Link>
                    </li>
                  ))}
                  {!writingSubmissions.length && (
                    <li className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-ink-muted">
                      还没有写作记录。
                    </li>
                  )}
                </ul>
                <Link to="/writing" className={cn(buttonClass('ghost', 'sm'), 'mt-2 w-full')}>
                  <PenLine size={14} />
                  去写一篇
                </Link>
              </Card>

              <Card className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-ink">口语历史</h2>
                  <Badge tone="violet">{speakingCount} 次</Badge>
                </div>
                <ul className="mt-3 space-y-2">
                  {speakingAttempts.slice(0, 4).map((attempt) => (
                    <li key={attempt.id}>
                      <Link
                        to={`/speaking?submission=${attempt.id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 transition-colors hover:bg-slate-50"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-ink">
                            {attempt.topicTitle}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-ink-muted">
                            Part {attempt.part} · {formatDuration(attempt.durationSec)} ·{' '}
                            {relativeDay(attempt.createdAt)}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-lg bg-violet-soft px-2 py-1 text-xs font-semibold tabular text-violetline">
                          {attempt.feedback.overall.toFixed(1)}
                        </span>
                      </Link>
                    </li>
                  ))}
                  {!speakingAttempts.length && (
                    <li className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-ink-muted">
                      还没有口语记录。
                    </li>
                  )}
                </ul>
                <Link to="/speaking" className={cn(buttonClass('ghost', 'sm'), 'mt-2 w-full')}>
                  <Headphones size={14} />
                  去练口语
                </Link>
              </Card>

              <Card className="p-5">
                <h2 className="text-base font-semibold text-ink">账号与数据</h2>
                <div className="mt-3 space-y-3 text-sm">
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
                    <span className="text-ink-soft">目标 Band</span>
                    <span className="font-semibold tabular text-ink">{formatBand(profile.targetBand)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
                    <span className="text-ink-soft">数据存储</span>
                    <span className="text-xs text-ink-muted">Supabase 云端</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
                    <span className="text-ink-soft">可见范围</span>
                    <span className="text-xs text-ink-muted">仅当前账号（RLS）</span>
                  </div>
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-ink-muted">
                  换设备登录同一账号也能看到相同记录；统计会随新的做题与批改记录更新。
                </p>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
