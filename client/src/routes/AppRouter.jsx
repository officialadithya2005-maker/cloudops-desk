import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { RoleBoundary } from '../components/RoleBoundary'
import { useAuth } from '../hooks/useAuth'
import { AdminPage } from '../pages/AdminPage'
import { LoginPage } from '../pages/LoginPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { OverviewPage } from '../pages/OverviewPage'
import { RegisterPage } from '../pages/RegisterPage'
import { ROLES } from '../utils/roles'
import { LoadingState } from '../components/LoadingState'
import { ErrorState } from '../components/ErrorState'
import { IncidentsPage } from '../pages/IncidentsPage'
import { CreateIncidentPage } from '../pages/CreateIncidentPage'
import { IncidentDetailsPage } from '../pages/IncidentDetailsPage'
import { ServicesPage } from '../pages/ServicesPage'

export function AppRouter() {
  const { loading, error, restoreSession } = useAuth()

  if (loading) return <LoadingState message="Restoring your session..." />
  if (error) {
    return <ErrorState message={error.message} onRetry={restoreSession} />
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route index element={<OverviewPage />} />
            <Route path="/incidents" element={<IncidentsPage />} />
            <Route path="/incidents/new" element={<CreateIncidentPage />} />
            <Route path="/incidents/:incidentId" element={<IncidentDetailsPage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route element={<RoleBoundary allowedRoles={[ROLES.ADMIN]} />}>
              <Route path="/admin" element={<AdminPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
