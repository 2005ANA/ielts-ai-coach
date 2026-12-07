import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, GraduationCap, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { toUserMessage } from '../lib/api'
import { Tabs } from '../components/ui/Tabs'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'

type Mode = 'login' | 'register'

export function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { signUp, signInWithPassword } = useAuth()
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const next = searchParams.get('next')
  const redirectTo = next && next.startsWith('/') && !next.startsWith('//') ? next : '/profile'

  const switchMode = (value: Mode) => {
    setMode(value)
    setError('')
    setNotice('')
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return

    setError('')
    setNotice('')
    setSubmitting(true)

    try {
      if (mode === 'login') {
        await signInWithPassword(email.trim(), password)
        navigate(redirectTo, { replace: true })
      } else {
        const result = await signUp(email.trim(), password, name)
        if (result.needsEmailConfirmation) {
          setNotice('注册成功，请查收验证邮件后再登录。')
          setMode('login')
          setPassword('')
        } else {
          navigate(redirectTo, { replace: true })
        }
      }
    } catch (err) {
      setError(toUserMessage(err, 'auth'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl py-2 md:py-6">
      <div className="grid overflow-hidden rounded-3xl border border-line bg-white shadow-card lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="relative hidden overflow-hidden bg-gradient-to-br from-brand via-blue-600 to-indigo-600 p-8 text-white lg:flex lg:flex-col">
          <div className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-white/10 blur-2xl" />
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15">
            <GraduationCap size={23} />
          </span>
          <h1 className="mt-6 text-2xl font-semibold leading-tight">
            IELTS Studio
            <span className="mt-1 block text-sm font-normal text-blue-100">阶段二 · Supabase Auth</span>
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-blue-50/85">
            使用邮箱与密码登录，账号由 Supabase Auth 管理。
          </p>
          <ul className="mt-8 space-y-3 text-sm text-blue-50/90">
            {[
              '听力 / 阅读限时练习与即时判分',
              '写作四项评分与逐句升级建议',
              '口语话题计时与模拟反馈',
              '学习记录本地持久化',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-300" />
                {item}
              </li>
            ))}
          </ul>
          <p className="mt-auto pt-8 text-xs text-blue-100/60">Supabase Auth · 仅支持邮箱登录</p>
        </div>

        <div className="p-6 md:p-8">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">Welcome back</p>
              <h2 className="mt-1 text-xl font-semibold text-ink md:text-2xl">
                {mode === 'login' ? '登录学习账号' : '创建学习账号'}
              </h2>
            </div>
            <Badge tone="brand">Supabase</Badge>
          </div>

          <Tabs
            className="mt-5"
            fullWidth
            value={mode}
            onChange={switchMode}
            items={[
              { value: 'login', label: '登录' },
              { value: 'register', label: '注册' },
            ]}
          />

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-700"
            >
              {notice}
            </div>
          )}

          <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
            {mode === 'register' && (
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-ink">昵称</span>
                <span className="relative block">
                  <UserRound size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="例如：备考中的小林"
                    className="h-11 w-full rounded-xl border border-line bg-slate-50/70 pl-9 pr-3 text-base text-ink placeholder:text-ink-muted focus:border-brand focus:bg-white focus:outline-none"
                  />
                </span>
              </label>
            )}

            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-ink">邮箱</span>
              <span className="relative block">
                <Mail size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="h-11 w-full rounded-xl border border-line bg-slate-50/70 pl-9 pr-3 text-base text-ink placeholder:text-ink-muted focus:border-brand focus:bg-white focus:outline-none"
                />
              </span>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-ink">密码</span>
              <span className="relative block">
                <LockKeyhole size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="至少 6 位字符"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="h-11 w-full rounded-xl border border-line bg-slate-50/70 pl-9 pr-3 text-base text-ink placeholder:text-ink-muted focus:border-brand focus:bg-white focus:outline-none"
                />
              </span>
            </label>

            <Button type="submit" size="lg" fullWidth disabled={submitting}>
              {submitting
                ? '处理中…'
                : mode === 'login'
                  ? '登录并进入个人中心'
                  : '注册并进入'}
              <ArrowRight size={16} />
            </Button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
            <span className="h-px flex-1 bg-line" />
            或
            <span className="h-px flex-1 bg-line" />
          </div>

          <Button variant="secondary" size="lg" fullWidth onClick={() => navigate('/bank/listening')}>
            先浏览题库
          </Button>

          <p className="mt-4 text-center text-xs leading-relaxed text-ink-muted">
            账号由 Supabase Auth 管理，密码不会以明文保存。练习记录仍保存在本机浏览器。
          </p>
        </div>
      </div>
    </div>
  )
}
