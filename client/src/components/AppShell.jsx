import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { ROLES } from '../utils/roles'

export function AppShell() {
  const { user, logout } = useAuth()
  const [logoutError, setLogoutError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    setLogoutError('')
    setLoggingOut(true)
    try {
      await logout()
    } catch (error) {
      setLogoutError(error.message)
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink className="brand" to="/">CloudOps Desk</NavLink>
        <p className="sidebar-caption">WORKSPACE</p>
        <nav className="sidebar-nav" aria-label="Primary navigation">
          <NavLink to="/" end><span aria-hidden="true">◫</span>Overview</NavLink>
          <NavLink to="/incidents"><span aria-hidden="true">◉</span>Incidents</NavLink>
          <NavLink to="/services"><span aria-hidden="true">◇</span>Services</NavLink>
          {user?.role === ROLES.ADMIN ? (
            <NavLink to="/admin"><span aria-hidden="true">⚙</span>Admin</NavLink>
          ) : null}
        </nav>
        <div className="sidebar-account">
          <div className="avatar" aria-hidden="true">
            {user?.name?.trim()?.[0]?.toUpperCase() || '?'}
          </div>
          <div className="account-details">
            <span className="account-name">{user?.name}</span>
            <span className="role-badge">{user?.role}</span>
          </div>
          <button
            className="logout-button"
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
          >
            {loggingOut ? 'Logging out…' : 'Log out'}
          </button>
        </div>
      </aside>
      <div className="workspace">
        {logoutError ? <div className="logout-error" role="alert">{logoutError}</div> : null}
        <main className="app-main">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
