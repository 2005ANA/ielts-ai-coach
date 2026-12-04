import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

export function AuthLoading() {
  return (
    <div
      className="flex min-h-[60vh] flex-col items-center justify-center gap-3"
      role="status"
      aria-live="polite"
    >
      <span
        className="h-8 w-8 animate-spin rounded-full border-2 border-brand/20 border-t-brand"
        aria-hidden="true"
      />
      <p className="text-sm text-ink-muted">正在加载登录状态…</p>
    </div>
  )
}

export function loginRedirectPath(location: { pathname: string; search: string }) {
  const target = `${location.pathname}${location.search}`
  return `/login?next=${encodeURIComponent(target)}`
}

export function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <AuthLoading />
  if (!user) return <Navigate to={loginRedirectPath(location)} replace />

  return <Outlet />
}
