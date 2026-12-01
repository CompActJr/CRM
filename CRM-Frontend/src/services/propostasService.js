import { apiDownload, apiRequest } from './apiClient.js'

export const fetchPropostasByNegocio = (negocioId) =>
  apiRequest(`/negocios/${negocioId}/propostas`)

export const createProposta = (negocioId, payload) =>
  apiRequest(`/negocios/${negocioId}/propostas`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })

export const updateProposta = (id, payload) =>
  apiRequest(`/propostas/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })

export const deleteProposta = (id) =>
  apiRequest(`/propostas/${id}`, {
    method: 'DELETE',
  })

export const downloadPropostaPdf = (id) =>
  apiDownload(`/propostas/${id}/pdf`, `proposta-${id}.pdf`)
