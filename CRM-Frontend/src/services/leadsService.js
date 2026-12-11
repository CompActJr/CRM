import { apiDownload, apiRequest } from './apiClient.js'
import { buildLeadFilterQuery } from '../utils/queryParams.js'

export const fetchLeads = (params) => apiRequest(`/leads${buildLeadFilterQuery(params)}`)

export const fetchLeadById = (id) => apiRequest(`/leads/${id}`)

export const createLead = (payload) =>
  apiRequest('/leads', {
    method: 'POST',
    body: JSON.stringify(payload),
  })

export const updateLead = (id, payload) =>
  apiRequest(`/leads/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })

export const mudarEtapaLead = (id, payload) =>
  apiRequest(`/leads/${id}/etapa`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })

export const toggleSemRetornoLead = (id, semRetornoContato) =>
  apiRequest(`/leads/${id}/sem-retorno`, {
    method: 'PATCH',
    body: JSON.stringify(
      semRetornoContato === undefined ? {} : { semRetornoContato }
    ),
  })

export const deleteLead = (id) =>
  apiRequest(`/leads/${id}`, {
    method: 'DELETE',
  })

export const downloadLeadsImportTemplate = () =>
  apiDownload('/leads/import/template', 'modelo-importacao-leads.xlsx')

export const importLeads = (file, rule) => {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('rule', rule)
  return apiRequest('/leads/import', {
    method: 'POST',
    body: formData,
  })
}
