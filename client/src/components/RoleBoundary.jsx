import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { hasRole } from '../utils/roles'

export function RoleBoundary({ allowedRoles }) {
  const { user, isAuthenticated } = useAuth()

  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (!hasRole(user, allowedRoles)) return <Navigate to="/" replace />
  return <Outlet />
}
