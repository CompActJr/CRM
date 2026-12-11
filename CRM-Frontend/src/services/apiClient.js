import { ApiConfig } from '../config/api.js'
import { clearSessionUser } from '../utils/authSession.js'

const notifyUnauthorizedIfNeeded = (status, path) => {
  if (status === 401 && !String(path || '').startsWith('/auth/login')) {
    clearSessionUser()
    window.dispatchEvent(new Event('crm:unauthorized'))
  }
}

export const apiRequest = async (path, options = {}) => {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData

  const headers = {
    ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...options.headers,
  }

  const response = await fetch(`${ApiConfig.baseUrl}${path}`, {
    credentials: 'include',
    ...options,
    headers,
  })

  if (response.status === 204) {
    return null
  }

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    notifyUnauthorizedIfNeeded(response.status, path)
    const error = new Error(data.message || 'Erro na requisição')
    error.status = response.status
    throw error
  }

  return data
}

const parseFilenameFromDisposition = (disposition = '') => {
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i)
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1])
    } catch {
      return utf8Match[1]
    }
  }
  const simpleMatch = disposition.match(/filename="([^"]+)"/)
  return simpleMatch?.[1] || null
}

const triggerBlobDownload = (blob, filename) => {
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.URL.revokeObjectURL(url)
}

export const fetchAuthenticatedBlob = async (path, defaultFilename, options = {}) => {
  const response = await fetch(`${ApiConfig.baseUrl}${path}`, {
    credentials: 'include',
    ...options,
  })

  if (!response.ok) {
    notifyUnauthorizedIfNeeded(response.status, path)
    const data = await response.json().catch(() => ({}))
    const error = new Error(data.message || 'Erro ao baixar arquivo')
    error.status = response.status
    throw error
  }

  const blob = await response.blob()
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const filename = parseFilenameFromDisposition(disposition) ?? defaultFilename
  return { blob, filename }
}

export const apiDownload = async (path, defaultFilename, options = {}) => {
  const { blob, filename } = await fetchAuthenticatedBlob(path, defaultFilename, options)
  triggerBlobDownload(blob, filename)
}

export const apiPreview = async (path, defaultFilename, options = {}) => {
  const { blob, filename } = await fetchAuthenticatedBlob(path, defaultFilename, options)
  const url = window.URL.createObjectURL(blob)
  const popup = window.open(url, '_blank', 'noopener,noreferrer')
  if (!popup) {
    window.URL.revokeObjectURL(url)
    triggerBlobDownload(blob, filename)
    return
  }
  window.setTimeout(() => window.URL.revokeObjectURL(url), 60_000)
}
