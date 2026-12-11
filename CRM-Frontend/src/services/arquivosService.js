import { apiDownload, apiPreview, apiRequest, fetchAuthenticatedBlob } from './apiClient.js'

export const MAX_ARQUIVO_BYTES = 25 * 1024 * 1024

export const ACCEPTED_ARQUIVO_EXTENSIONS =
  '.png,.jpg,.jpeg,.pdf,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx'

export const formatFileSize = (bytes) => {
  const num = Number(bytes) || 0
  if (num >= 1024 * 1024) {
    return `${(num / (1024 * 1024)).toFixed(1)} MB`
  }
  return `${Math.max(1, Math.round(num / 1024))} KB`
}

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
  for (const key of ['leadId', 'negocioId', 'propostaId', 'interacaoId', 'entidadeTipo']) {
    if (relations[key]) {
      formData.append(key, String(relations[key]))
    }
  }
  return apiRequest('/arquivos', {
    method: 'POST',
    body: formData,
  })
}

export const fetchArquivoPreviewUrl = async (id, nomeOriginal = `arquivo-${id}`) => {
  const { blob, filename } = await fetchAuthenticatedBlob(
    `/arquivos/${id}/download?inline=1`,
    nomeOriginal
  )
  return {
    url: window.URL.createObjectURL(blob),
    mimeType: blob.type || '',
    filename,
  }
}

export const downloadArquivo = (id, nomeOriginal = `arquivo-${id}`) =>
  apiDownload(`/arquivos/${id}/download`, nomeOriginal)

export const viewArquivo = (id, nomeOriginal = `arquivo-${id}`) =>
  apiPreview(`/arquivos/${id}/download?inline=1`, nomeOriginal)

export const deleteArquivo = (id) =>
  apiRequest(`/arquivos/${id}`, {
    method: 'DELETE',
  })

