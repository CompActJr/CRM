import { apiDownload, apiRequest } from './apiClient.js'

const buildQueryString = (params) => {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, value)
  })
  const query = search.toString()
  return query ? `?${query}` : ''
}

export const fetchRelatorio = (params) =>
  apiRequest(`/relatorios${buildQueryString(params)}`, { cache: 'no-store' })

export const fetchRelatorioOpcoes = () => apiRequest('/relatorios/opcoes', { cache: 'no-store' })

export const downloadRelatorioPdf = (params) =>
  apiDownload(`/relatorios/export/pdf${buildQueryString(params)}`, 'relatorio-crm.pdf')

export const downloadRelatorioExcel = (params) =>
  apiDownload(`/relatorios/export/excel${buildQueryString(params)}`, 'relatorio-crm.xlsx')
