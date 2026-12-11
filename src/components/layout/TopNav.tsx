import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { GraduationCap, LogIn, Menu, UserRound, X } from 'lucide-react'
import { cn } from '../../lib/cn'
import { useAuth } from '../../context/AuthContext'
import { Button } from '../ui/Button'

const links = [
  { to: '/', label: '首页', end: true },
  { to: '/planner', label: '备考军师' },
  { to: '/library', label: '资料库' },
  { to: '/bank/listening', label: '听力' },
  { to: '/bank/reading', label: '阅读' },
  { to: '/bank/writing', label: '写作' },
  { to: '/bank/speaking', label: '口语' },
]

export function TopNav() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { user, signOut } = useAuth()
  const displayName = user?.displayName || user?.email?.split('@')[0] || '学员'

  const handleSignOut = async () => {
    try {
      await signOut()
    } finally {
      navigate('/')
    }
  }

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  const navItemClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'flex h-10 items-center rounded-lg px-3 text-sm font-medium transition-colors',
      isActive ? 'bg-brand-soft text-brand' : 'text-ink-soft hover:bg-slate-100 hover:text-ink',
    )

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center gap-3 px-4 md:px-6 lg:px-8">
        <Link to="/" className="flex shrink-0 items-center gap-2.5" aria-label="IELTS Studio 首页">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-indigo-500 text-white shadow-sm shadow-brand/25">
            <GraduationCap size={20} strokeWidth={2} />
          </span>
          <span className="leading-tight">
            <span className="block text-[15px] font-semibold tracking-tight text-ink">IELTS Studio</span>
            <span className="block text-[10px] font-medium tracking-[0.14em] text-ink-muted">PRACTICE · BAND UP</span>
          </span>
        </Link>

        <nav className="ml-4 hidden items-center gap-0.5 lg:flex" aria-label="主导航">
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end} className={navItemClass}>
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {user ? (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                to="/profile"
                className="flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-3 text-sm text-ink-soft hover:border-slate-300"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand">
                  {displayName.slice(0, 1)}
                </span>
                <span className="max-w-24 truncate">{displayName}</span>
              </Link>
              <Button variant="ghost" size="sm" onClick={() => void handleSignOut()} className="hidden md:inline-flex">
                退出
              </Button>
            </div>
          ) : (
            <Link
              to="/login"
              className="hidden h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-ink-soft hover:bg-slate-100 hover:text-ink sm:inline-flex"
            >
              <LogIn size={16} />
              登录
            </Link>
          )}

          <Link
            to={user ? '/profile' : '/login'}
            aria-label="个人中心"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-soft hover:bg-slate-100 sm:hidden"
          >
            <UserRound size={19} />
          </Link>

          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-label={open ? '关闭菜单' : '打开菜单'}
            aria-expanded={open}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-soft hover:bg-slate-100 lg:hidden"
          >
            {open ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-line bg-white px-4 pb-4 pt-2 shadow-card md:px-6 lg:hidden animate-fade-in">
          <nav className="grid grid-cols-2 gap-1 sm:grid-cols-3" aria-label="移动端导航">
            {links.map((link) => (
              <NavLink key={link.to} to={link.to} end={link.end} className={navItemClass}>
                {link.label}
              </NavLink>
            ))}
            <NavLink to="/profile" className={navItemClass}>
              个人中心
            </NavLink>
            <NavLink to="/admin" className={navItemClass}>
              后台管理
            </NavLink>
          </nav>
          <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
            {user ? (
              <>
                <span className="text-sm text-ink-soft">已登录：{displayName}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  className="ml-auto"
                  onClick={() => void handleSignOut()}
                >
                  退出登录
                </Button>
              </>
            ) : (
              <Button size="sm" fullWidth onClick={() => navigate('/login')}>
                登录 / 注册
              </Button>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
