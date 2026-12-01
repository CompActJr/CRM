import { apiDownload, apiPreview, apiRequest } from './apiClient.js'

const buildQuery = (params = {}) => {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  })
  const query = search.toString()
  return query ? `?${query}` : ''
}

export const fetchArquivos = (params) => apiRequest(`/arquivos${buildQuery(params)}`)

export const uploadArquivo = (file, relations = {}) => {
  const formData = new FormData()
  formData.append('file', file)
  for (const key of ['leadId', 'negocioId', 'propostaId', 'interacaoId']) {
    if (relations[key]) {
      formData.append(key, String(relations[key]))
    }
  }
  return apiRequest('/arquivos', {
    method: 'POST',
    body: formData,
  })
}

export const downloadArquivo = (id, nomeOriginal = `arquivo-${id}`) =>
  apiDownload(`/arquivos/${id}/download`, nomeOriginal)

export const viewArquivo = (id, nomeOriginal = `arquivo-${id}`) =>
  apiPreview(`/arquivos/${id}/download?inline=1`, nomeOriginal)

export const deleteArquivo = (id) =>
  apiRequest(`/arquivos/${id}`, {
    method: 'DELETE',
  })

