import fs from 'fs'
import { ErrorMessages } from '../config/constants.js'

const dataset = JSON.parse(
  fs.readFileSync(new URL('../data/municipiosBr.json', import.meta.url), 'utf8')
)

const normalizeLocationText = (value = '') =>
  String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const ESTADOS = dataset.estados
const UF_SET = new Set(ESTADOS.map((item) => item.uf))
const MUNICIPIOS = dataset.municipios.map((item) => ({
  cidade: item.n,
  estado: item.u,
  lat: item.lat,
  lng: item.lng,
  normCidade: normalizeLocationText(item.n),
}))

const MUNICIPIOS_BY_KEY = new Map(
  MUNICIPIOS.map((item) => [`${item.normCidade}|${item.estado}`, item])
)

const MUNICIPIOS_BY_NORM_CITY = new Map()
for (const item of MUNICIPIOS) {
  const list = MUNICIPIOS_BY_NORM_CITY.get(item.normCidade) ?? []
  list.push(item)
  MUNICIPIOS_BY_NORM_CITY.set(item.normCidade, list)
}

const SHORT_MAPS_HOSTS = new Set(['maps.app.goo.gl', 'goo.gl', 'g.co'])

const isGoogleMapsHost = (hostname = '') => {
  const host = hostname.toLowerCase().replace(/^www\./, '')
  return (
    SHORT_MAPS_HOSTS.has(host) ||
    host === 'maps.google.com' ||
    host === 'maps.google.com.br' ||
    ((host === 'google.com' || host === 'google.com.br') && true)
  )
}

export const isValidGoogleMapsUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return false
  try {
    const parsed = new URL(rawUrl.trim())
    if (!['http:', 'https:'].includes(parsed.protocol)) return false
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
    if (SHORT_MAPS_HOSTS.has(host) || host.startsWith('maps.google.')) return true
    if (host === 'google.com' || host === 'google.com.br') {
      return parsed.pathname.includes('/maps') || parsed.searchParams.has('q')
    }
    return isGoogleMapsHost(host) && parsed.pathname.includes('/maps')
  } catch {
    return false
  }
}

export const listLocalidades = () => ({
  estados: ESTADOS,
  municipios: MUNICIPIOS.map(({ cidade, estado }) => ({ cidade, estado })),
})

export const resolveCidadeEstado = (cidadeInput, estadoInput) => {
  let rawCidade = String(cidadeInput ?? '').trim()
  let rawEstado = String(estadoInput ?? '').trim().toUpperCase()

  if (!rawEstado && rawCidade) {
    const match = rawCidade.match(/^(.*?)\s*[-/,]\s*([A-Za-z]{2})$/)
    if (match && UF_SET.has(match[2].toUpperCase())) {
      rawCidade = match[1].trim()
      rawEstado = match[2].toUpperCase()
    }
  }

  if (!rawCidade || !rawEstado) {
    const error = new Error(ErrorMessages.cidadeEstadoRequired)
    error.statusCode = 400
    throw error
  }

  if (!UF_SET.has(rawEstado)) {
    const error = new Error(ErrorMessages.cidadeEstadoInvalid)
    error.statusCode = 400
    throw error
  }

  const found = MUNICIPIOS_BY_KEY.get(`${normalizeLocationText(rawCidade)}|${rawEstado}`)
  if (!found) {
    const error = new Error(ErrorMessages.cidadeEstadoInvalid)
    error.statusCode = 400
    throw error
  }

  return { cidade: found.cidade, estado: found.estado }
}

const resolveShortMapsRedirect = async (rawUrl) => {
  let currentUrl = rawUrl.trim()
  try {
    const parsed = new URL(currentUrl)
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
    if (!SHORT_MAPS_HOSTS.has(host)) return currentUrl

    for (let hop = 0; hop < 4; hop += 1) {
      const response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(3000),
      })
      const location = response.headers.get('location')
      if (!location) break
      currentUrl = new URL(location, currentUrl).toString()
      const nextHost = new URL(currentUrl).hostname.toLowerCase().replace(/^www\./, '')
      if (!SHORT_MAPS_HOSTS.has(nextHost)) break
    }
  } catch {
    return currentUrl
  }
  return currentUrl
}

const haversineKm = (lat1, lon1, lat2, lon2) => {
  const toRad = (deg) => (deg * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

const findNearestMunicipio = (lat, lng) => {
  if (lat < -34 || lat > 6 || lng < -75 || lng > -28) return null
  let best = null
  let bestDist = Infinity
  for (const item of MUNICIPIOS) {
    const dLat = Math.abs(item.lat - lat)
    const dLng = Math.abs(item.lng - lng)
    if (dLat > 0.8 || dLng > 0.8) continue
    const dist = haversineKm(lat, lng, item.lat, item.lng)
    if (dist < bestDist) {
      bestDist = dist
      best = item
    }
  }
  return bestDist <= 65 ? best : null
}

const extractCidadeEstadoFromText = (text = '') => {
  const cleaned = String(text).replace(/\+/g, ' ').trim()
  if (!cleaned) return null

  const matches = [...cleaned.matchAll(/([A-Za-zÀ-ÿ0-9\s.'-]{2,60})\s*[-/,]\s*([A-Z]{2})\b/g)]
  for (const match of matches.reverse()) {
    const uf = match[2].toUpperCase()
    if (!UF_SET.has(uf)) continue
    const segment = match[1].split(',').pop().trim()
    const exact = MUNICIPIOS_BY_KEY.get(`${normalizeLocationText(segment)}|${uf}`)
    if (exact) return { cidade: exact.cidade, estado: exact.estado }
  }

  const parts = cleaned
    .split(/[-–—,|/]/)
    .map((part) => normalizeLocationText(part))
    .filter((part) => part.length >= 3)

  for (const part of parts.reverse()) {
    const candidates = MUNICIPIOS_BY_NORM_CITY.get(part)
    if (candidates && candidates.length === 1) {
      return { cidade: candidates[0].cidade, estado: candidates[0].estado }
    }
  }

  return null
}

export const parseGoogleMapsAndNome = async ({ url = '', nomeEmpresa = '' } = {}) => {
  const trimmedUrl = String(url ?? '').trim()
  const resolvedUrl = trimmedUrl ? await resolveShortMapsRedirect(trimmedUrl) : ''

  let detectedName = null
  let detectedLocation = null
  let fonte = null

  if (resolvedUrl) {
    try {
      const parsed = new URL(resolvedUrl)
      const decodedPath = decodeURIComponent(parsed.pathname || '')
      const placeMatch = decodedPath.match(/\/maps\/place\/([^/]+)/)
      const qParam = parsed.searchParams.get('q') || parsed.searchParams.get('query') || ''
      const placeText = (placeMatch?.[1] || qParam).replace(/\+/g, ' ').trim()

      if (placeText) {
        const firstPart = placeText.split(/\s+-\s+|\s*,\s*/)[0]?.trim()
        if (firstPart && !/^-?\d+\.\d+/.test(firstPart)) {
          detectedName = firstPart
        }
        const fromPlace = extractCidadeEstadoFromText(placeText)
        if (fromPlace) {
          detectedLocation = fromPlace
          fonte = 'url'
        }
      }

      if (!detectedLocation) {
        const coordMatch =
          resolvedUrl.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) ||
          resolvedUrl.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)
        if (coordMatch) {
          const nearest = findNearestMunicipio(Number(coordMatch[1]), Number(coordMatch[2]))
          if (nearest) {
            detectedLocation = { cidade: nearest.cidade, estado: nearest.estado }
            fonte = 'coordenadas'
          }
        }
      }
    } catch {
      // Ignora URL malformada durante digitação
    }
  }

  if (!detectedLocation && nomeEmpresa) {
    const fromNome = extractCidadeEstadoFromText(nomeEmpresa)
    if (fromNome) {
      detectedLocation = fromNome
      fonte = 'nome'
    }
  }

  return {
    resolvedUrl: resolvedUrl || null,
    nomeEmpresa: detectedName,
    cidade: detectedLocation?.cidade ?? null,
    estado: detectedLocation?.estado ?? null,
    fonte,
  }
}

