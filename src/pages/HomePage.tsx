import { useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CalendarCheck2,
  ClipboardCheck,
  Flame,
  Headphones,
  Loader2,
  Sparkles,
  Target,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { fetchRecentAttempts, type AttemptHistoryItem } from '../data/attempts'
import { countSpeakingSubmissions } from '../data/speaking'
import { countWritingSubmissions } from '../data/writing'
import { subjects } from '../data/subjects'
import { writingPrompts } from '../data/writing'
import { toUserMessage } from '../lib/api'
import { formatPercent, relativeDay } from '../lib/format'
import { buttonClass } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'
import { ProgressRing } from '../components/ui/ProgressRing'
import { SubjectCard } from '../components/bank/SubjectCard'
import { Badge } from '../components/ui/Badge'
import { cn } from '../lib/cn'

const GOAL_MINUTES = 30
const TARGET_BAND = 7.5

export function HomePage() {
  const { user } = useAuth()
  const [attempts, setAttempts] = useState<AttemptHistoryItem[]>([])
  const [writingCount, setWritingCount] = useState(0)
  const [speakingCount, setSpeakingCount] = useState(0)
  const [statsLoading, setStatsLoading] = useState(false)
  const [statsError, setStatsError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!user) {
      setAttempts([])
      setWritingCount(0)
      setSpeakingCount(0)
      setStatsLoading(false)
      setStatsError(null)
      return
    }

    let active = true
    setStatsLoading(true)
    setStatsError(null)

    Promise.all([
      fetchRecentAttempts(user.id, 100),
      countWritingSubmissions(user.id),
      countSpeakingSubmissions(user.id),
    ])
      .then(([recent, writing, speaking]) => {
        if (!active) return
        setAttempts(recent)
        setWritingCount(writing)
        setSpeakingCount(speaking)
      })
      .catch((error: unknown) => {
        if (active) setStatsError(toUserMessage(error, 'loadStats'))
      })
      .finally(() => {
        if (active) setStatsLoading(false)
      })

    return () => {
      active = false
    }
  }, [user, reloadKey])

  const todayKey = new Date().toDateString()
  const todaySeconds = attempts
    .filter((attempt) => new Date(attempt.finishedAt).toDateString() === todayKey)
    .reduce((total, attempt) => total + attempt.durationSec, 0)
  const todayMinutes = Math.floor(todaySeconds / 60)
  const goalProgress = Math.min(100, Math.round((todayMinutes / GOAL_MINUTES) * 100))
  const latest = attempts[0]
  const latestSetLink = latest
    ? latest.subject === 'listening'
      ? `/listening/${latest.setId}`
      : `/reading/${latest.setId}`
    : '/bank/listening'

  const averageAccuracy = attempts.length
    ? attempts.reduce((total, attempt) => total + attempt.accuracy, 0) / attempts.length
    : 0

  const writingSummary = user
    ? `已提交 ${writingCount} 篇 · 建议从 Task 2 开始`
    : '登录后查看批改记录与篇数'
  const speakingSummary = user
    ? `已完成 ${speakingCount} 次 · 录音转写后由 AI 反馈`
    : '登录后查看练习次数与反馈'

  return (
    <div className="space-y-8 md:space-y-10">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand via-blue-600 to-indigo-600 p-6 text-white shadow-float md:p-10">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-indigo-300/20 blur-3xl" />
        <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur">
              <Sparkles size={13} />
              云端同步 · AI 批改
            </span>
            <h1 className="mt-4 max-w-xl text-balance text-3xl font-semibold leading-tight tracking-tight md:text-[42px]">
              把每一次练习，<br className="hidden sm:block" />
              变成看得见的进步。
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-blue-50/90 md:text-base">
              听力、阅读、写作、口语四条主线，10 个页面完整覆盖备考流程。登录后练习记录自动保存到云端，交卷即出分。
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to="/bank/listening"
                className={buttonClass('secondary', 'lg', 'border-transparent bg-white text-brand hover:bg-blue-50')}
              >
                开始一次练习
                <ArrowRight size={17} />
              </Link>
              <Link
                to={user ? '/profile' : '/login?next=/profile'}
                className={buttonClass('ghost', 'lg', 'text-white hover:bg-white/15 hover:text-white')}
              >
                查看学习报告
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-blue-100/80">
              <span className="inline-flex items-center gap-1.5">
                <Headphones size={14} /> 电脑 + 平板自适应
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ClipboardCheck size={14} /> 交卷自动判分
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Target size={14} /> AI 批改写作与口语
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-white p-5 text-ink shadow-lg shadow-blue-950/10">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">今日练习</p>
                <p className="mt-1 text-lg font-semibold">保持节奏</p>
              </div>
              <Badge tone="brand">目标 30 分钟</Badge>
            </div>
            <div className="mt-4 flex items-center gap-4">
              <ProgressRing value={goalProgress} size={104} stroke={9} label={`${todayMinutes}m`} sublabel="今日" />
              <div className="min-w-0 flex-1 space-y-3">
                <div>
                  <p className="text-xs text-ink-muted">目标分数</p>
                  <p className="text-xl font-semibold tabular">{TARGET_BAND}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">平均正确率</p>
                  <p className="text-xl font-semibold tabular">{formatPercent(averageAccuracy)}</p>
                </div>
              </div>
            </div>
            <ProgressBar value={goalProgress} className="mt-4" tone="brand" size="sm" />
            <Link
              to={latestSetLink}
              className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-slate-100"
            >
              继续上次练习
              <ArrowUpRight size={15} className="text-ink-muted" />
            </Link>
          </div>
        </div>
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-ink">四科练习</h2>
            <p className="mt-0.5 text-sm text-ink-soft">按科目进入题库，选择套题或话题开始。</p>
          </div>
          <Link to="/profile" className="text-sm font-medium text-brand hover:text-brand-dark">
            学习档案
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {subjects.map((subject) => (
            <SubjectCard key={subject.id} subject={subject} />
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Card className="p-5 md:p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-ink">最近练习</h2>
              <p className="mt-0.5 text-xs text-ink-muted">成绩保存在云端，换设备登录同一账号也能看到。</p>
            </div>
            <Link to="/profile" className="text-sm text-brand hover:text-brand-dark">
              全部
            </Link>
          </div>

          {!user ? (
            <div className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center">
              <p className="text-sm text-ink-soft">登录后即可同步练习记录、批改报告与学习趋势。</p>
              <Link
                to="/login?next=/"
                className={buttonClass('primary', 'sm', 'mt-3')}
              >
                登录 / 注册
              </Link>
            </div>
          ) : statsLoading && attempts.length === 0 ? (
            <div className="mt-4 flex items-center justify-center gap-2 px-4 py-8 text-sm text-ink-muted">
              <Loader2 size={16} className="animate-spin" />
              正在从云端加载练习记录…
            </div>
          ) : statsError ? (
            <div className="mt-4 rounded-xl border border-rose-100 bg-danger-soft/40 px-4 py-4">
              <div className="flex items-start gap-2">
                <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" />
                <p className="text-sm text-ink-soft">{statsError}</p>
              </div>
              <button
                type="button"
                onClick={() => setReloadKey((value) => value + 1)}
                className={buttonClass('secondary', 'sm', 'mt-3')}
              >
                重新加载
              </button>
            </div>
          ) : attempts.length === 0 ? (
            <div className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center">
              <p className="text-sm text-ink-soft">还没有练习记录，先完成一套听力或阅读吧。</p>
              <Link to="/bank/listening" className={buttonClass('primary', 'sm', 'mt-3')}>
                去题库练习
              </Link>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-line">
              {attempts.slice(0, 4).map((attempt) => (
                <li key={attempt.id}>
                  <Link
                    to={`/results/${attempt.id}`}
                    className="group flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <span
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-semibold tabular',
                        attempt.band >= 7
                          ? 'bg-accent-soft text-emerald-600'
                          : attempt.band >= 6
                            ? 'bg-brand-soft text-brand'
                            : 'bg-warn-soft text-amber-600',
                      )}
                    >
                      {attempt.band.toFixed(1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink group-hover:text-brand">
                        {attempt.title}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {attempt.subject === 'listening' ? '听力' : '阅读'} · 对 {attempt.score}/
                        {attempt.total} · {relativeDay(attempt.finishedAt)}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs tabular text-ink-muted">
                      {formatPercent(attempt.accuracy)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <Card className="flex items-center gap-4 p-5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warn-soft text-amber-600">
              <CalendarCheck2 size={21} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">写作批改</p>
              <p className="mt-0.5 text-xs text-ink-soft">{writingSummary}</p>
              <Link
                to={`/writing?prompt=${writingPrompts.find((p) => p.task === 'task2')?.id ?? ''}`}
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-brand hover:text-brand-dark"
              >
                写一篇 <ArrowRight size={12} />
              </Link>
            </div>
          </Card>

          <Card className="flex items-center gap-4 p-5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-soft text-violetline">
              <Flame size={21} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">口语演练</p>
              <p className="mt-0.5 text-xs text-ink-soft">{speakingSummary}</p>
              <Link
                to="/speaking"
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-violetline hover:text-violet-700"
              >
                练一个话题 <ArrowRight size={12} />
              </Link>
            </div>
          </Card>

          <Link
            to="/admin"
            className="flex h-11 items-center justify-between rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink transition-colors hover:border-slate-300 hover:bg-slate-50"
          >
            进入题库后台
            <ArrowUpRight size={15} />
          </Link>
        </div>
      </div>

      <section className="rounded-3xl border border-line bg-white p-6 shadow-card md:p-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-ink">一个完整的学习闭环</h2>
            <p className="mt-1 text-sm text-ink-soft">练习、批改、追踪，登录后全部云端同步。</p>
          </div>
          <Badge tone="neutral">
            <BarChart3 size={12} />
            学习闭环
          </Badge>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {[
            {
              step: '01',
              title: '限时练习',
              text: '听力与阅读按套卷计时，答题卡随时跳转，时间到自动交卷。',
            },
            {
              step: '02',
              title: '即时反馈',
              text: '客观题自动判分；写作与口语由 AI 给出结构化批改。',
            },
            {
              step: '03',
              title: '记录追踪',
              text: '成绩与批改报告保存在云端，个人中心查看正确率、Band 趋势与历史记录。',
            },
          ].map((item) => (
            <div key={item.step} className="rounded-2xl border border-line bg-slate-50/60 p-4">
              <span className="text-xs font-semibold tabular text-brand">{item.step}</span>
              <h3 className="mt-2 text-base font-semibold text-ink">{item.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">{item.text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
