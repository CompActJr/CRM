import { apiRequest } from './apiClient.js'

export const fetchNichos = (onlyActive = false) => {
  const suffix = onlyActive ? '?ativos=true' : ''
  return apiRequest(`/nichos${suffix}`)
}

export const createNicho = (payload) =>
  apiRequest('/nichos', {
    method: 'POST',
    body: JSON.stringify(payload),
  })

export const updateNicho = (id, payload) =>
  apiRequest(`/nichos/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })

export const deleteNicho = (id) =>
  apiRequest(`/nichos/${id}`, {
    method: 'DELETE',
  })

