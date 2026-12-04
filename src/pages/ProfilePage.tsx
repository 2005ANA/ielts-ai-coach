import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BarChart3,
  BookOpenCheck,
  Headphones,
  LogIn,
  LogOut,
  PenLine,
  RotateCcw,
  Settings2,
  Target,
  Trash2,
  UserRound,
} from 'lucide-react'
import { useAppState } from '../context/AppStateContext'
import { useAuth } from '../context/AuthContext'
import { demoUser } from '../data/records'
import { subjectMap } from '../data/subjects'
import { formatBand, formatDate, formatDay, formatDuration, formatPercent, relativeDay } from '../lib/format'
import { cn } from '../lib/cn'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button, buttonClass } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { Modal } from '../components/ui/Modal'
import { StatCard } from '../components/ui/StatCard'

const barTone = (accuracy: number) =>
  accuracy >= 0.75 ? 'bg-accent' : accuracy >= 0.55 ? 'bg-brand' : 'bg-warn'

export function ProfilePage() {
  const {
    attempts,
    writingSubmissions,
    speakingAttempts,
    resetDemoData,
  } = useAppState()
  const { user, signOut } = useAuth()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [notice, setNotice] = useState('')

  const profile = user
    ? {
        name: user.displayName || user.email?.split('@')[0] || '学员',
        email: user.email ?? '',
        targetBand: demoUser.targetBand,
        joinedAt: user.createdAt,
      }
    : demoUser
  const avgAccuracy = attempts.length
    ? attempts.reduce((sum, item) => sum + item.accuracy, 0) / attempts.length
    : 0
  const avgBand = attempts.length
    ? attempts.reduce((sum, item) => sum + item.band, 0) / attempts.length
    : 0
  const recent = attempts.slice(0, 7).slice().reverse()

  const handleReset = () => {
    resetDemoData()
    setConfirmOpen(false)
    setNotice('已恢复到初始演示数据（保留当前登录状态）。')
  }

  return (
    <div>
      <PageHeader
        eyebrow="Profile"
        title="个人中心"
        description="查看练习记录、正确率趋势与写作 / 口语历史。练习数据保存在本机浏览器，账号信息由 Supabase Auth 管理。"
        actions={
          user ? (
            <Button variant="secondary" size="sm" onClick={() => void signOut()}>
              <LogOut size={15} />
              退出登录
            </Button>
          ) : (
            <Link to="/login" className={buttonClass('primary', 'sm')}>
              <LogIn size={15} />
              去登录
            </Link>
          )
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
              <Badge tone={user ? 'emerald' : 'neutral'}>{user ? '已登录' : '未登录 · 演示身份'}</Badge>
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

      {notice && (
        <div className="mb-5 rounded-xl border border-emerald-100 bg-accent-soft/60 px-4 py-2.5 text-sm text-ink-soft">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <StatCard
          label="练习次数"
          value={attempts.length}
          suffix="次"
          hint={avgBand ? `平均 Band ${avgBand.toFixed(1)}` : '还没有听力 / 阅读记录'}
          icon={<BarChart3 size={15} />}
          tone="brand"
        />
        <StatCard
          label="平均正确率"
          value={formatPercent(avgAccuracy)}
          hint={attempts.length ? `覆盖 ${attempts.length} 套题` : '完成一套题后统计'}
          icon={<Target size={15} />}
          tone="emerald"
        />
        <StatCard
          label="写作批改"
          value={writingSubmissions.length}
          suffix="篇"
          hint={writingSubmissions.length ? `最近 ${formatDay(writingSubmissions[0].submittedAt)}` : '还没有提交作文'}
          icon={<PenLine size={15} />}
          tone="amber"
        />
        <StatCard
          label="口语练习"
          value={speakingAttempts.length}
          suffix="次"
          hint={speakingAttempts.length ? `最近 ${formatDay(speakingAttempts[0].createdAt)}` : '还没有口语记录'}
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
                <p className="mt-0.5 text-xs text-ink-muted">最近 {recent.length} 次听力 / 阅读练习</p>
              </div>
              <Badge tone="brand">平均 {formatPercent(avgAccuracy)}</Badge>
            </div>

            {recent.length ? (
              <div className="mt-5 flex h-40 items-end gap-2 sm:gap-3">
                {recent.map((attempt) => (
                  <div key={attempt.id} className="group flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
                    <span className="text-[10px] tabular text-ink-muted opacity-0 transition-opacity group-hover:opacity-100">
                      {formatPercent(attempt.accuracy)}
                    </span>
                    <div className="flex h-full w-full max-w-12 items-end">
                      <div
                        className={cn('w-full rounded-t-lg transition-all duration-500', barTone(attempt.accuracy))}
                        style={{ height: `${Math.max(8, attempt.accuracy * 100)}%` }}
                        title={`${attempt.title} · ${formatPercent(attempt.accuracy)}`}
                      />
                    </div>
                    <span className="text-[10px] text-ink-muted">{formatDay(attempt.finishedAt)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                className="mt-4"
                icon={<BarChart3 size={22} />}
                title="还没有练习数据"
                description="完成一套听力或阅读后，这里会显示正确率趋势。"
                action={
                  <Link to="/bank/listening" className={buttonClass('primary', 'sm')}>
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
              {attempts.slice(0, 5).map((attempt) => (
                <li key={attempt.id}>
                  <Link
                    to={`/results/${attempt.id}`}
                    className="flex flex-wrap items-center gap-3 py-3 transition-colors hover:bg-slate-50/70"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-ink-soft">
                      {attempt.subject === 'listening' ? <Headphones size={17} /> : <BookOpenCheck size={17} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{attempt.title}</span>
                      <span className="mt-0.5 block text-[11px] text-ink-muted">
                        {subjectMap[attempt.subject].name} · {relativeDay(attempt.finishedAt)} · 用时 {formatDuration(attempt.durationSec)}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-xs tabular text-ink-muted">
                        {attempt.score}/{attempt.total}
                      </span>
                      <Badge tone={attempt.band >= 7 ? 'emerald' : attempt.band >= 6 ? 'brand' : 'amber'}>
                        Band {attempt.band.toFixed(1)}
                      </Badge>
                    </span>
                  </Link>
                </li>
              ))}
              {!attempts.length && (
                <li className="py-8 text-center text-xs text-ink-muted">还没有练习记录。</li>
              )}
            </ul>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink">写作历史</h2>
              <Badge tone="amber">{writingSubmissions.length} 篇</Badge>
            </div>
            <ul className="mt-3 space-y-2">
              {writingSubmissions.slice(0, 4).map((submission) => (
                <li key={submission.id}>
                  <Link
                    to={`/writing?submission=${submission.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 transition-colors hover:bg-slate-50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">{submission.promptTitle}</span>
                      <span className="mt-0.5 block text-[11px] text-ink-muted">
                        {submission.task === 'task1' ? 'Task 1' : 'Task 2'} · {submission.wordCount} 词 · {relativeDay(submission.submittedAt)}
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
              <Badge tone="violet">{speakingAttempts.length} 次</Badge>
            </div>
            <ul className="mt-3 space-y-2">
              {speakingAttempts.slice(0, 4).map((attempt) => (
                <li key={attempt.id}>
                  <Link
                    to={`/speaking?topic=${attempt.topicId}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 transition-colors hover:bg-slate-50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">{attempt.topicTitle}</span>
                      <span className="mt-0.5 block text-[11px] text-ink-muted">
                        Part {attempt.part} · {formatDuration(attempt.durationSec)} · {relativeDay(attempt.createdAt)}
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
            <div className="flex items-center gap-2">
              <Settings2 size={16} className="text-ink-muted" />
              <h2 className="text-base font-semibold text-ink">设置与数据</h2>
            </div>
            <div className="mt-3 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
                <span className="text-ink-soft">目标 Band</span>
                <span className="font-semibold tabular text-ink">{formatBand(profile.targetBand)}</span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
                <span className="text-ink-soft">数据存储</span>
                <span className="text-xs text-ink-muted">本机 localStorage</span>
              </div>
            </div>
            <Button variant="danger" size="sm" className="mt-4 w-full" onClick={() => setConfirmOpen(true)}>
              <Trash2 size={15} />
              清空演示数据
            </Button>
            <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">
              会恢复到内置的初始记录，不影响登录状态。该操作无法撤销。
            </p>
          </Card>
        </div>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="清空演示数据？"
        description="听力、阅读、写作与口语记录都会恢复到初始内置数据。此操作无法撤销。"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              取消
            </Button>
            <Button variant="danger" onClick={handleReset}>
              <RotateCcw size={15} />
              确认重置
            </Button>
          </>
        }
      />
    </div>
  )
}
