export const ApiConfig = {
  baseUrl: import.meta.env.VITE_API_URL || 'http://localhost:3333',
}

export const resolveMediaUrl = (url) => {
  if (!url || typeof url !== 'string') return null
  if (/^(https?:)?\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) {
    return url
  }

  const normalizedPath = url.startsWith('/') ? url : `/${url}`
  if (/^https?:\/\//i.test(ApiConfig.baseUrl)) {
    return `${ApiConfig.baseUrl.replace(/\/+$/, '')}${normalizedPath}`
  }

  return normalizedPath
}
