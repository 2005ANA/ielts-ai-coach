import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { AuthLoading, loginRedirectPath } from './RequireAuth'

export function RequireAdmin() {
  const { user, role, loading } = useAuth()
  const location = useLocation()

  if (loading) return <AuthLoading />
  if (!user) return <Navigate to={loginRedirectPath(location)} replace />
  if (role !== 'admin') return <Navigate to="/" replace />

  return <Outlet />
}
