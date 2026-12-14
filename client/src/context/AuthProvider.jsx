import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthContext } from './AuthContext'
import {
  getCurrentUser,
  login as loginRequest,
  logout as logoutRequest,
  register as registerRequest,
} from '../services/api/auth'

async function loadCurrentSession({ isActive, setUser, setError }) {
  try {
    const currentUser = await getCurrentUser()
    if (isActive()) setUser(currentUser)
  } catch (sessionError) {
    if (!isActive()) return
    if (sessionError.status === 401) {
      setUser(null)
    } else {
      setError(sessionError)
    }
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const restoreSession = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      await loadCurrentSession({ isActive: () => true, setUser, setError })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    loadCurrentSession({
      isActive: () => active,
      setUser,
      setError,
    }).finally(() => {
      if (active) setLoading(false)
    })

    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (email, password) => {
    setError(null)
    const authenticatedUser = await loginRequest(email, password)
    setUser(authenticatedUser)
    return authenticatedUser
  }, [])

  const register = useCallback(async (name, email, password) => {
    setError(null)
    await registerRequest(name, email, password)
    const authenticatedUser = await loginRequest(email, password)
    setUser(authenticatedUser)
    return authenticatedUser
  }, [])

  const logout = useCallback(async () => {
    await logoutRequest()
    setUser(null)
  }, [])

  const value = useMemo(() => ({
    user,
    loading,
    error,
    isAuthenticated: Boolean(user),
    restoreSession,
    login,
    register,
    logout,
  }), [user, loading, error, restoreSession, login, register, logout])

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
