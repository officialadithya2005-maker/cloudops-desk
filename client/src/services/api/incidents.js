import { apiClient } from './client'

export async function listIncidents(params, { signal } = {}) {
  const response = await apiClient.get('/api/incidents', { params, signal })
  return response.data
}

export async function getIncident(id, { signal } = {}) {
  const response = await apiClient.get(`/api/incidents/${encodeURIComponent(id)}`, { signal })
  return response.data.incident
}

export async function createIncident(incident) {
  const response = await apiClient.post('/api/incidents', incident)
  return response.data.incident
}

export async function updateIncident(id, changes) {
  const response = await apiClient.patch(`/api/incidents/${encodeURIComponent(id)}`, changes)
  return response.data.incident
}

export async function deleteIncident(id) {
  await apiClient.delete(`/api/incidents/${encodeURIComponent(id)}`)
}

export async function listServices({ signal } = {}) {
  const response = await apiClient.get('/api/services', {
    params: { page: 1, limit: 100 },
    signal,
  })
  return response.data.services
}
