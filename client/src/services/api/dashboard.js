import { apiClient } from './client'

export async function getDashboardSummary({ signal } = {}) {
  const response = await apiClient.get('/api/dashboard/summary', { signal })
  return response.data
}
