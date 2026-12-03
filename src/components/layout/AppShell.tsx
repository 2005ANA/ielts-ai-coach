import { useEffect } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { TopNav } from './TopNav'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname])
  return null
}

export function AppShell() {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-hidden">
      <ScrollToTop />
      <TopNav />
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 md:px-6 md:py-8 lg:px-8">
        <Outlet />
      </main>
      <footer className="border-t border-line bg-white/60">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-2 px-4 py-6 text-xs text-ink-muted md:flex-row md:items-center md:justify-between md:px-6 lg:px-8">
          <p>© 2026 IELTS Studio · 阶段一前端原型，全部数据为本地假数据。</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/profile" className="hover:text-ink">
              个人中心
            </Link>
            <Link to="/admin" className="hover:text-ink">
              后台管理
            </Link>
            <span>不接入 API · 零成本演示</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
