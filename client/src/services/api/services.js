import { apiClient } from './client'

export async function listServices(params, { signal } = {}) {
  const response = await apiClient.get('/api/services', { params, signal })
  return response.data
}

export async function createService(service) {
  const response = await apiClient.post('/api/services', service)
  return response.data.service
}

export async function updateService(id, changes) {
  const response = await apiClient.patch(`/api/services/${encodeURIComponent(id)}`, changes)
  return response.data.service
}

export async function deleteService(id) {
  await apiClient.delete(`/api/services/${encodeURIComponent(id)}`)
}
