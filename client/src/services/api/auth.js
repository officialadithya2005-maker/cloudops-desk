import { apiClient } from './client'

export async function getCurrentUser() {
  const response = await apiClient.get('/api/auth/me')
  return response.data.user
}

export async function login(email, password) {
  const response = await apiClient.post('/api/auth/login', { email, password })
  return response.data.user
}

export async function register(name, email, password) {
  const response = await apiClient.post('/api/auth/register', { name, email, password })
  return response.data.user
}

export async function logout() {
  await apiClient.post('/api/auth/logout')
}
